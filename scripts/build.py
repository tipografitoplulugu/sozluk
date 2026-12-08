#!/usr/bin/env python3
"""Parse sozluk.md into data/sozluk.json and optionally bundle static assets to dist/."""

from __future__ import annotations

import argparse
import html
import json
import re
import shutil
import sys
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parent.parent
SOURCE_MD = ROOT_DIR / "sozluk.md"
DATA_JSON = ROOT_DIR / "data" / "sozluk.json"

TURKISH_ALPHABET_BASE = [
    "A", "B", "C", "Ç", "D", "E", "F", "G", "H", "I", "İ",
    "J", "K", "L", "M", "N", "O", "Ö", "P", "R", "S", "Ş",
    "T", "U", "Ü", "V", "Y", "Z",
]

TR_LOWER_MAP = str.maketrans({"İ": "i", "I": "ı"})
TR_UPPER_MAP = str.maketrans({"i": "İ", "ı": "I", "ç": "Ç", "ğ": "Ğ", "ö": "Ö", "ş": "Ş", "ü": "Ü"})
TR_SLUG_MAP = str.maketrans({
    "ç": "c",
    "ğ": "g",
    "ı": "i",
    "ö": "o",
    "ş": "s",
    "ü": "u",
    "â": "a",
    "î": "i",
    "û": "u",
})


def tr_lower(text: str) -> str:
    """Lowercase text according to Turkish locale rules."""
    return text.translate(TR_LOWER_MAP).lower().replace("\u0307", "")


def tr_upper_initial(char: str) -> str:
    """Uppercase a single initial letter according to Turkish locale rules."""
    return char.translate(TR_UPPER_MAP).upper()


def slugify_tr(text: str) -> str:
    """Generate a deterministic ASCII URL slug from a Turkish term."""
    lowered = tr_lower(text).translate(TR_SLUG_MAP)
    slug = re.sub(r"[^a-z0-9]+", "-", lowered).strip("-")
    if not slug:
        raise ValueError(f"Empty slug generated for term: {text!r}")
    return slug


def strip_markdown_inline(text: str) -> str:
    """Convert inline markdown to clean plain text while preserving exact wording."""
    out = re.sub(r"\[([^\]]+)\]\(([^)]+)\)", r"\1", text)
    out = re.sub(r"`([^`]+)`", r"\1", out)
    out = re.sub(r"\*\*([^*]+)\*\*", r"\1", out)
    out = re.sub(r"\*([^*]+)\*", r"\1", out)
    return out.strip()


def inline_md_to_html(text: str) -> str:
    """Convert inline markdown safely to HTML without altering prose."""
    code_tokens: list[str] = []

    def _hold_code(match: re.Match[str]) -> str:
        idx = len(code_tokens)
        code_tokens.append(f"<code>{html.escape(match.group(1), quote=False)}</code>")
        return f"\x00CODE{idx}\x00"

    protected = re.sub(r"`([^`]+)`", _hold_code, text)

    link_tokens: list[str] = []

    def _hold_link(match: re.Match[str]) -> str:
        idx = len(link_tokens)
        label = html.escape(match.group(1), quote=False)
        href = html.escape(match.group(2).strip(), quote=True)
        link_tokens.append(
            f'<a href="{href}" target="_blank" rel="noopener noreferrer">{label}</a>'
        )
        return f"\x00LINK{idx}\x00"

    protected = re.sub(r"\[([^\]]+)\]\(([^)]+)\)", _hold_link, protected)
    escaped = html.escape(protected, quote=False)

    escaped = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", escaped)
    escaped = re.sub(r"\*(.+?)\*", r"<em>\1</em>", escaped)

    for idx, token_html in enumerate(link_tokens):
        escaped = escaped.replace(f"\x00LINK{idx}\x00", token_html)
    for idx, token_html in enumerate(code_tokens):
        escaped = escaped.replace(f"\x00CODE{idx}\x00", token_html)

    return escaped


def split_english_equivalents(raw: str) -> list[str]:
    """Split comma-separated English equivalents without breaking em-dash phrases."""
    return [item.strip() for item in raw.split(",") if item.strip()]


def parse_header_section(header_text: str) -> dict[str, Any]:
    """Parse title, lead, description, and declared term count from the header."""
    lines = [line.strip() for line in header_text.splitlines() if line.strip()]
    title = ""
    lead = ""
    description_parts: list[str] = []
    declared_count: int | None = None

    for line in lines:
        if line.startswith("# "):
            title = line[2:].strip()
        elif line.startswith("*") and line.endswith("*") and not line.startswith("**") and not lead:
            lead = line[1:-1].strip()
        elif line.startswith("**Sözlükte yer alan terim sayısı:**"):
            m = re.search(r"(\d+)", line)
            if m:
                declared_count = int(m.group(1))
        else:
            description_parts.append(line)

    return {
        "title": title,
        "lead": lead,
        "description": " ".join(description_parts).strip(),
        "declaredCount": declared_count,
    }


def parse_footer_section(footer_text: str) -> str:
    """Extract last updated date string from footer markdown."""
    cleaned = strip_markdown_inline(footer_text)
    m = re.search(r"Son\s+Güncelleme:\s*(.+)$", cleaned, re.IGNORECASE)
    return m.group(1).strip() if m else cleaned


def parse_term_block(block: str) -> dict[str, Any]:
    """Parse a single ### term block into structured verbatim fields."""
    lines = block.splitlines()
    if not lines or not lines[0].startswith("### "):
        raise ValueError(f"Invalid term block header: {block[:60]!r}")

    term = lines[0][4:].strip()
    slug = slugify_tr(term)
    letter = tr_upper_initial(term[0])

    paragraphs: list[dict[str, str]] = []
    senses: list[dict[str, Any]] = []
    examples: list[dict[str, str]] = []
    notes: list[dict[str, Any]] = []
    english_raw_parts: list[str] = []
    english_list: list[str] = []

    body_lines = lines[1:]
    idx = 0
    current_sense: dict[str, Any] | None = None

    while idx < len(body_lines):
        raw_line = body_lines[idx]
        stripped = raw_line.strip()

        if not stripped:
            idx += 1
            continue

        # Blockquote note (> ☞ ...)
        if stripped.startswith(">"):
            quote_lines: list[str] = []
            while idx < len(body_lines) and body_lines[idx].strip().startswith(">"):
                q_line = re.sub(r"^>\s?", "", body_lines[idx].strip())
                quote_lines.append(q_line)
                idx += 1
            quote_md = " ".join(quote_lines).strip()
            has_pointer = quote_md.startswith("☞")
            if has_pointer:
                quote_md = quote_md[1:].strip()
            notes.append({
                "hasPointer": has_pointer,
                "html": inline_md_to_html(quote_md),
                "text": strip_markdown_inline(quote_md),
            })
            current_sense = None
            continue

        # Top-level English equivalents (**İng.** *...*)
        ing_match = re.match(r"^\*\*İng\.\*\*\s*\*([^*]+)\*\s*$", stripped)
        if ing_match and not raw_line.startswith(" "):
            raw_eng = ing_match.group(1).strip()
            english_raw_parts.append(raw_eng)
            english_list.extend(split_english_equivalents(raw_eng))
            idx += 1
            current_sense = None
            continue

        # Numbered sense (1. ..., 2. ...)
        sense_match = re.match(r"^(\d+)\.\s+(.+)$", stripped)
        if sense_match and not raw_line.startswith(" "):
            num = int(sense_match.group(1))
            content_md = sense_match.group(2).strip()
            current_sense = {
                "number": num,
                "html": inline_md_to_html(content_md),
                "text": strip_markdown_inline(content_md),
                "examples": [],
                "english": [],
                "englishRaw": "",
            }
            senses.append(current_sense)
            idx += 1
            continue

        # Nested bullet inside a numbered sense (e.g. Yazıtipi (Font))
        nested_bullet = re.match(r"^\s+\*\s+(.+)$", raw_line)
        if nested_bullet and current_sense is not None:
            bullet_md = nested_bullet.group(1).strip()
            nested_ing = re.match(r"^\*\*İng\.\*\*\s*\*([^*]+)\*\s*$", bullet_md)
            if nested_ing:
                raw_eng = nested_ing.group(1).strip()
                current_sense["englishRaw"] = raw_eng
                current_sense["english"].extend(split_english_equivalents(raw_eng))
            else:
                ex_md = re.sub(r"^\*\*Örnek:\*\*\s*", "", bullet_md)
                current_sense["examples"].append({
                    "html": inline_md_to_html(ex_md),
                    "text": strip_markdown_inline(ex_md),
                })
            idx += 1
            continue

        # Top-level bullet example (* **Örnek:** ...)
        top_bullet = re.match(r"^\*\s+(.+)$", stripped)
        if top_bullet and not raw_line.startswith(" "):
            bullet_md = top_bullet.group(1).strip()
            ex_md = re.sub(r"^\*\*Örnek:\*\*\s*", "", bullet_md)
            examples.append({
                "html": inline_md_to_html(ex_md),
                "text": strip_markdown_inline(ex_md),
            })
            idx += 1
            current_sense = None
            continue

        # Plain definition paragraph
        para_lines = [stripped]
        idx += 1
        while idx < len(body_lines):
            nxt = body_lines[idx]
            nxt_stripped = nxt.strip()
            if (
                not nxt_stripped
                or nxt_stripped.startswith(">")
                or nxt_stripped.startswith("**İng.**")
                or re.match(r"^\d+\.\s+", nxt_stripped)
                or re.match(r"^\*\s+", nxt_stripped)
            ):
                break
            para_lines.append(nxt_stripped)
            idx += 1
        para_md = " ".join(para_lines).strip()
        paragraphs.append({
            "html": inline_md_to_html(para_md),
            "text": strip_markdown_inline(para_md),
        })
        current_sense = None

    # Aggregate sense-level English equivalents if top-level is absent
    if not english_list and senses:
        sense_raws: list[str] = []
        for s in senses:
            if s["englishRaw"]:
                sense_raws.append(s["englishRaw"])
                english_list.extend(s["english"])
        english_raw = " / ".join(sense_raws)
    else:
        english_raw = ", ".join(english_raw_parts)

    summary_text = ""
    if paragraphs:
        summary_text = paragraphs[0]["text"]
    elif senses:
        summary_text = senses[0]["text"]

    has_examples = bool(examples) or any(bool(s["examples"]) for s in senses)

    return {
        "term": term,
        "slug": slug,
        "letter": letter,
        "summaryText": summary_text,
        "paragraphs": paragraphs,
        "senses": senses,
        "examples": examples,
        "notes": notes,
        "englishRaw": english_raw,
        "englishList": english_list,
        "hasNote": len(notes) > 0,
        "hasMultipleSenses": len(senses) > 1,
        "hasExamples": has_examples,
        "related": [],
    }


def link_cross_references(terms: list[dict[str, Any]]) -> int:
    """Link explicit 'bkz.' references to target term slugs without altering prose."""
    lookup: dict[str, dict[str, str]] = {}
    for entry in terms:
        info = {"slug": entry["slug"], "term": entry["term"]}
        lookup[tr_lower(entry["term"])] = info
        base_name = re.sub(r"\s*\([^)]*\)$", "", entry["term"]).strip()
        if base_name:
            lookup.setdefault(tr_lower(base_name), info)

    # Sort keys longest-first so multi-word terms like 'büyük harf yüksekliği' match before shorter ones
    sorted_keys = sorted(lookup.keys(), key=len, reverse=True)
    total_links = 0

    bkz_pattern = re.compile(
        r"(bkz\.\s*)(<strong>([^<]+)</strong>|([A-Za-zÇĞİÖŞÜçğıöşüÂÎÛâîû\- ]+?))(?=[).,;:]|\s*\(|$)",
        re.IGNORECASE,
    )

    def _link_html_fragment(fragment: str, self_slug: str, found: list[dict[str, str]]) -> str:
        nonlocal total_links

        def _repl(match: re.Match[str]) -> str:
            nonlocal total_links
            prefix = match.group(1)
            strong_inner = match.group(3)
            plain_target = match.group(4)

            if strong_inner is not None:
                key = tr_lower(strong_inner.strip())
                target = lookup.get(key)
                if not target or target["slug"] == self_slug:
                    return match.group(0)
                total_links += 1
                if not any(item["slug"] == target["slug"] for item in found):
                    found.append(target)
                return (
                    f'{prefix}<a class="inline-term-link" href="#terim={target["slug"]}" '
                    f'data-term-slug="{target["slug"]}"><strong>{strong_inner}</strong></a>'
                )

            raw_candidate = plain_target or ""
            candidate_lower = tr_lower(raw_candidate.strip())
            matched_key = None
            for k in sorted_keys:
                if candidate_lower == k or candidate_lower.startswith(k + " "):
                    matched_key = k
                    break

            if not matched_key:
                return match.group(0)

            target = lookup[matched_key]
            if target["slug"] == self_slug:
                return match.group(0)

            leading_ws_len = len(raw_candidate) - len(raw_candidate.lstrip())
            leading_ws = raw_candidate[:leading_ws_len]
            matched_text = raw_candidate[leading_ws_len : leading_ws_len + len(matched_key)]
            trailing = raw_candidate[leading_ws_len + len(matched_key) :]

            total_links += 1
            if not any(item["slug"] == target["slug"] for item in found):
                found.append(target)

            return (
                f'{prefix}{leading_ws}<a class="inline-term-link" href="#terim={target["slug"]}" '
                f'data-term-slug="{target["slug"]}">{matched_text}</a>{trailing}'
            )

        return bkz_pattern.sub(_repl, fragment)

    for entry in terms:
        related: list[dict[str, str]] = []
        for p in entry["paragraphs"]:
            p["html"] = _link_html_fragment(p["html"], entry["slug"], related)
        for s in entry["senses"]:
            s["html"] = _link_html_fragment(s["html"], entry["slug"], related)
            for ex in s["examples"]:
                ex["html"] = _link_html_fragment(ex["html"], entry["slug"], related)
        for ex in entry["examples"]:
            ex["html"] = _link_html_fragment(ex["html"], entry["slug"], related)
        for n in entry["notes"]:
            n["html"] = _link_html_fragment(n["html"], entry["slug"], related)
        entry["related"] = related

        # Verify every bkz. occurrence in this entry resolved at least one link
        raw_blob = " ".join(
            [p["text"] for p in entry["paragraphs"]]
            + [s["text"] for s in entry["senses"]]
            + [n["text"] for n in entry["notes"]]
        )
        bkz_count_in_entry = len(re.findall(r"\bbkz\.", raw_blob, re.IGNORECASE))
        if bkz_count_in_entry > 0 and not related:
            raise ValueError(f"Unresolved bkz. reference in term: {entry['term']}")

    return total_links


def build_alphabet(terms: list[dict[str, Any]]) -> tuple[list[str], dict[str, int]]:
    """Build Turkish alphabet list (including X if present) and letter counts."""
    counts: dict[str, int] = {}
    for entry in terms:
        letter = entry["letter"]
        counts[letter] = counts.get(letter, 0) + 1

    alphabet = list(TURKISH_ALPHABET_BASE)
    if "X" in counts and "X" not in alphabet:
        v_idx = alphabet.index("V")
        alphabet.insert(v_idx + 1, "X")

    full_counts = {letter: counts.get(letter, 0) for letter in alphabet}
    return alphabet, full_counts


def parse_sozluk(md_path: Path) -> tuple[dict[str, Any], dict[str, int]]:
    """Parse sozluk.md and validate all terms and cross-references."""
    raw = md_path.read_text(encoding="utf-8")
    sections = re.split(r"^---\s*$", raw, flags=re.M)
    if len(sections) < 2:
        raise ValueError("sozluk.md must contain --- separators around term entries.")

    header_meta = parse_header_section(sections[0])
    terms_body = sections[1].strip()
    footer_updated = parse_footer_section(sections[2]) if len(sections) > 2 else ""

    raw_blocks = re.split(r"(?=^###\s+)", terms_body, flags=re.M)
    blocks = [b.strip() for b in raw_blocks if b.strip()]

    terms: list[dict[str, Any]] = []
    seen_slugs: set[str] = set()

    for block in blocks:
        entry = parse_term_block(block)
        if entry["slug"] in seen_slugs:
            raise ValueError(f"Duplicate slug generated: {entry['slug']}")
        seen_slugs.add(entry["slug"])

        if not entry["paragraphs"] and not entry["senses"]:
            raise ValueError(f"Term missing definition: {entry['term']}")
        if not entry["englishList"]:
            raise ValueError(f"Term missing English equivalent: {entry['term']}")

        terms.append(entry)

    declared = header_meta.get("declaredCount")
    if declared is not None and len(terms) != declared:
        raise ValueError(f"Term count mismatch: parsed {len(terms)}, declared {declared}")

    bkz_links = link_cross_references(terms)
    alphabet, letter_counts = build_alphabet(terms)

    payload = {
        "meta": {
            "title": header_meta["title"],
            "lead": header_meta["lead"],
            "description": header_meta["description"],
            "termCount": len(terms),
            "lastUpdated": footer_updated,
            "noteCount": sum(1 for t in terms if t["hasNote"]),
            "multiSenseCount": sum(1 for t in terms if t["hasMultipleSenses"]),
            "exampleCount": sum(1 for t in terms if t["hasExamples"]),
            "alphabet": alphabet,
            "letterCounts": letter_counts,
        },
        "terms": terms,
    }
    stats = {
        "terms": len(terms),
        "notes": payload["meta"]["noteCount"],
        "multiSense": payload["meta"]["multiSenseCount"],
        "examples": payload["meta"]["exampleCount"],
        "bkzLinks": bkz_links,
    }
    return payload, stats


def write_dist_bundle(dist_dir: Path, data_json_path: Path) -> None:
    """Create a self-contained static bundle in dist/ for GitHub Pages."""
    if dist_dir.exists():
        shutil.rmtree(dist_dir)
    dist_dir.mkdir(parents=True, exist_ok=True)

    for filename in ("index.html", "style.css", "app.js", ".nojekyll"):
        src = ROOT_DIR / filename
        if not src.exists():
            raise FileNotFoundError(f"Required static asset missing: {src}")
        shutil.copy2(src, dist_dir / filename)

    assets_src = ROOT_DIR / "assets"
    if assets_src.exists():
        shutil.copytree(assets_src, dist_dir / "assets")

    dist_data_dir = dist_dir / "data"
    dist_data_dir.mkdir(parents=True, exist_ok=True)
    shutil.copy2(data_json_path, dist_data_dir / "sozluk.json")


def main() -> int:
    parser = argparse.ArgumentParser(description="Build Türkçe Tipografi Sözlüğü data and static site.")
    parser.add_argument("--out", type=Path, help="Optional output directory for static bundle (e.g. dist)")
    parser.add_argument("--check", action="store_true", help="Validate sozluk.md and verify data/sozluk.json is up to date")
    args = parser.parse_args()

    payload, stats = parse_sozluk(SOURCE_MD)
    rendered_json = json.dumps(payload, ensure_ascii=False, indent=2) + "\n"

    if args.check:
        if not DATA_JSON.exists():
            print(f"ERROR: {DATA_JSON} does not exist. Run python3 scripts/build.py", file=sys.stderr)
            return 1
        current_json = DATA_JSON.read_text(encoding="utf-8")
        if current_json != rendered_json:
            print("ERROR: data/sozluk.json is out of date with sozluk.md. Run python3 scripts/build.py", file=sys.stderr)
            return 1
        print(
            f"CHECK OK: {stats['terms']} terms, {stats['notes']} notes, "
            f"{stats['multiSense']} multi-sense, {stats['examples']} examples, "
            f"{stats['bkzLinks']} bkz. links."
        )
        return 0

    DATA_JSON.parent.mkdir(parents=True, exist_ok=True)
    DATA_JSON.write_text(rendered_json, encoding="utf-8")
    print(
        f"BUILT data/sozluk.json: {stats['terms']} terms, {stats['notes']} notes, "
        f"{stats['multiSense']} multi-sense, {stats['examples']} examples, "
        f"{stats['bkzLinks']} bkz. links."
    )

    if args.out:
        out_dir = args.out if args.out.is_absolute() else (ROOT_DIR / args.out)
        write_dist_bundle(out_dir, DATA_JSON)
        print(f"BUNDLED static site to {out_dir}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
