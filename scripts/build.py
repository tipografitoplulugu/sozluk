#!/usr/bin/env python3
"""Parse sozluk.md into data/sozluk.json, generate static term pages, and optionally bundle to dist/."""

from __future__ import annotations

import argparse
import hashlib
import html
import json
import re
import shutil
import struct
import sys
import urllib.parse
from datetime import date
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parent.parent
SOURCE_MD = ROOT_DIR / "sozluk.md"
DATA_JSON = ROOT_DIR / "data" / "sozluk.json"
TERIM_DIR = ROOT_DIR / "terim"
DIAGRAMS_DIR = ROOT_DIR / "assets" / "gorseller"
CANONICAL_BASE = "https://tipografitoplulugu.github.io/sozluk"
SITE_BASE_PATH = urllib.parse.urlparse(CANONICAL_BASE).path.rstrip("/")
LICENSE_URL = "https://creativecommons.org/licenses/by-nc-sa/4.0/"
LICENSE_DEED_URL = "https://creativecommons.org/licenses/by-nc-sa/4.0/deed.tr"

TERM_SLUG_REDIRECTS = {
    "stres": "vurgu",
    "ters-stres": "ters-vurgu",
    "zemin-taban-hatti": "taban-hatti-zemin",
}

# Links shown in the related section independently of the article text.
EDITORIAL_RELATED_TERMS = {
    "agirlik": ["koyuluk", "genislik"],
    "ayak": ["govde", "taban-hatti-zemin"],
    "bacak": ["kuyruk", "kol"],
    "bag": ["diyakritik"],
    "buyuk-harf": ["kucuk-harf", "kisa-buyuk-harfler"],
    "cift-katli-yapi": ["tek-katli-yapi", "boyun", "ilmik", "kulak"],
    "damla-terminal": ["terminal", "top-terminal"],
    "degisken-yazitipi": ["eksen", "optik-boyut"],
    "diken": ["eklem"],
    "dirsek": ["serif", "govde"],
    "diyakritik": ["tac", "bag"],
    "egik": ["roman", "sahte-egik", "ters-egik"],
    "eklem": ["govde", "diken", "kirpma"],
    "eksen": ["degisken-yazitipi", "optik-boyut"],
    "eski-bicem-rakamlar": ["x-yuksekligi"],
    "gaga": ["terminal"],
    "genislik": ["agirlik", "koyuluk"],
    "glif": ["bag", "diyakritik"],
    "govde": ["ayak", "dirsek", "eklem"],
    "harf-dosemesi": ["sozcuk-dosemesi"],
    "incelme": ["genisleme"],
    "inis": ["kuyruk"],
    "kanca": ["terminal"],
    "karakter": ["glif", "karakter-seti", "bag"],
    "kemer": ["yay"],
    "kirpma": ["eklem"],
    "kisa-buyuk-harfler": ["buyuk-harf", "kucuk-harf"],
    "kol": ["bacak", "kopru"],
    "kopru": ["kol"],
    "kulak": ["cift-katli-yapi"],
    "kuyruk": ["bacak", "inis"],
    "kucuk-harf": ["buyuk-harf", "kisa-buyuk-harfler"],
    "levha-serif": ["serif"],
    "oda": ["aciklik", "goz", "kase"],
    "omuz": ["yay"],
    "optik-boyut": ["degisken-yazitipi", "eksen"],
    "orta-tire": ["tire", "uzun-tire"],
    "punto": ["satirlama", "taban-hatti-zemin"],
    "roman": ["egik", "sahte-egik", "ters-egik"],
    "sahte-egik": ["roman", "egik", "ters-egik"],
    "sans-serif": ["serif"],
    "satirlama": ["doseme", "taban-hatti-zemin", "punto"],
    "serif": ["dirsek", "levha-serif", "sans-serif"],
    "sozcuk-dosemesi": ["doseme"],
    "taban-hatti-zemin": ["ana-hat", "cati", "inis-hatti", "cikis-hatti", "satirlama", "punto", "ayak"],
    "tek-katli-yapi": ["cift-katli-yapi"],
    "terminal": ["damla-terminal", "top-terminal", "bitis", "gaga", "kanca"],
    "ters-egik": ["egik", "roman", "sahte-egik"],
    "tipografi": ["vernakuler-tipografi"],
    "tire": ["orta-tire", "uzun-tire"],
    "top-terminal": ["terminal", "damla-terminal"],
    "uyumlama": ["doseme"],
    "uzun-tire": ["tire", "orta-tire"],
    "vernakuler-tipografi": ["tipografi"],
    "x-yuksekligi": ["buyuk-harf-yuksekligi", "eski-bicem-rakamlar"],
    "yazi-numunesi": ["yaziyuzu", "yazievi"],
    "yazi-tasarimi": ["yazi-tasarimcisi"],
    "yazi-tasarimcisi": ["yazi-tasarimi"],
    "yazievi": ["yazi-numunesi", "yaziyuzu"],
    "yazitipi-font": ["yaziyuzu", "yuz"],
    "yaziyuzu": ["yazitipi-font", "yuz", "yazievi", "yazi-numunesi"],
    "yuz": ["yaziyuzu", "yazitipi-font"],
}

# Explicit equivalents already given in the dictionary text.
EDITORIAL_ALIASES = {
    "bag": ["Ligatür"],
    "buyuk-harf": ["Majüskül"],
    "cati": ["Büyük harf hattı"],
    "diyakritik": ["Aksan işareti", "Ayırıcı im"],
    "inis-hatti": ["Sakal çizgisi"],
    "kucuk-harf": ["Minüskül"],
    "sans-serif": ["Serifsiz"],
    "satirlama": ["Satır döşemesi"],
    "taban-hatti-zemin": ["Zemin"],
    "yaziyuzu": ["Yazı ailesi"],
}

SEARCH_ALIASES = {
    "asma": ["optik taşma"],
    "cati": ["büyük harf çizgisi"],
    "diyakritik": ["diakritik"],
    "doseme": ["boşluklandırma"],
    "egik": ["İtalik"],
    "genislik": ["ilerleme genişliği"],
    "harf-dosemesi": ["harf aralığı"],
    "kirpma": ["mürekkep tuzağı"],
    "satirlama": ["satır aralığı", "satırarası"],
    "serif": ["tırnak"],
    "sozcuk-dosemesi": ["kelime aralığı"],
    "taban-hatti-zemin": ["taban çizgisi"],
    "tasinabilir-yazi": ["hareketli harf"],
    "ters-egik": ["ters italik"],
    "ters-vurgu": ["ters stres"],
    "uyumlama": ["kernleme", "kerning ayarı"],
    "uzun-tire": ["konuşma çizgisi"],
    "vurgu": ["stres"],
    "yazi-numunesi": ["font numunesi"],
    "yazievi": ["font dökümhanesi"],
    "yazitipi-font": ["font dosyası"],
    "yaziyuzu": ["font ailesi"],
}

ENGLISH_SEARCH_ALIASES = {
    "agirlik": ["font weight"],
    "asma": ["optical overshoot"],
    "bag": ["ligatura"],
    "buyuk-harf": ["majuscule"],
    "cift-katli-yapi": ["double-storey", "double story"],
    "degisken-yazitipi": ["variable fonts"],
    "egik": ["italics"],
    "eski-bicem-rakamlar": ["old-style figures", "text figures"],
    "genislik": ["advance width"],
    "harf-dosemesi": ["letter-spacing"],
    "kisa-buyuk-harfler": ["small capitals"],
    "kucuk-harf": ["minuscule"],
    "optik-boyut": ["opsz"],
    "orta-tire": ["en dash"],
    "sahte-egik": ["synthetic italic"],
    "sozcuk-dosemesi": ["word-spacing"],
    "tasinabilir-yazi": ["moveable type"],
    "tek-katli-yapi": ["single-storey", "single story"],
    "tire": ["hyphenation"],
    "uzun-tire": ["em dash"],
    "yazi-numunesi": ["font specimen"],
    "yazievi": ["font foundry"],
    "yaziyuzu": ["font family"],
}

SYMBOL_ALIASES = {
    "tire": ["-", "‐"],
    "orta-tire": ["–"],
    "uzun-tire": ["—"],
    "tac": ["˘"],
}

# Standalone descriptions for entries that need more context or a shorter summary.
META_DESCRIPTIONS = {
    "ana-hat": "Ana hat, taban hattına paralel uzanan ve küçük harflerin ana gövdelerinin üst sınırını gösteren yatay kılavuzdur.",
    "asma": "Aşma, yuvarlak harflerin düz kenarlı harflerle aynı hizada görünmesi için referans çizgisini hafifçe geçmesidir.",
    "bag": "Bağ (ligature), yan yana gelen karakterlerin etkileşimini düzenlemek veya görsel zenginlik katmak için tasarlanan birleşik gliftir.",
    "eski-bicem-rakamlar": "Eski biçem rakamlar, küçük harflerle uyum için farklı yüksekliklerde tasarlanan rakamlardır. Bazıları taban hattının altına iner.",
    "ilmik": "Çift katlı küçük g harfinin alt bölümünü veya el yazısında çizginin kendi üzerine dönerek oluşturduğu halkayı tanımlayan tipografi terimi.",
    "kisa-buyuk-harfler": "Kısa-büyük harfler (small caps), metinde kullanılmak üzere daha kısa boyda tasarlanmış büyük harflerdir.",
    "koyuluk": "Koyuluk (grade), karakter genişliğini ve satır akışını koruyarak metnin algılanan koyuluğunu ayarlayan yazıtipi özelliğidir.",
    "sahte-egik": "Sahte eğik, dik (roman) karakterlerin optik düzeltme yapılmadan mekanik biçimde yana yatırılmasıyla oluşturulan yapay eğik biçimdir.",
    "tasinabilir-yazi": "Taşınabilir yazı, tek tek hazırlanmış harf, rakam ve işaretlerin dizilip baskıdan sonra sökülerek yeniden kullanılabildiği basım sistemidir.",
    "uzun-tire": "Uzun tire (em dash), cümle içinde bir duraklama veya düşünce kırılması belirtmek için kullanılan yatay çizgidir.",
    "vernakuler-tipografi": "Vernaküler tipografi, bir topluluğun gündelik yaşamında gelişen, yerel üretim geleneklerini ve görsel kültürünü yansıtan yazı biçimleri ve düzenlemeleridir.",
    "yay": "Yay (arch), harfin üst bölümündeki kavisli çizgidir. Küçük o, h, n ve çift katlı a harflerinde görülebilir.",
    "yazi": "Yazı, taşınabilir baskıda kullanılan fiziksel parçayı ve basılı sayfada ya da ekranda görülen harf, rakam ve işaret biçimlerini ifade eder.",
    "yazi-numunesi": "Yazı numunesi (type specimen), bir yazıyüzünün, onu oluşturan yazıtiplerinin ve karakterlerin özelliklerini sergileyen yayındır.",
    "yazitipi-font": "Yazıtipi (font), geleneksel baskıda bir karakter grubunu, dijital tipografide ise bu grubu içeren yazılımı ifade eder.",
}

TURKISH_ALPHABET_BASE = [
    "A", "B", "C", "Ç", "D", "E", "F", "G", "H", "I", "İ",
    "J", "K", "L", "M", "N", "O", "Ö", "P", "R", "S", "Ş",
    "T", "U", "Ü", "V", "Y", "Z",
]

TR_COLLATE_ORDER = " abcçdefgğhıijklmnoöpqrsştuüvwxyz"
TR_COLLATE_RANK = {ch: idx + 1 for idx, ch in enumerate(TR_COLLATE_ORDER)}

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
TR_FOLD_ACCENTS = str.maketrans({"â": "a", "î": "i", "û": "u"})


def tr_lower(text: str) -> str:
    """Lowercase text according to Turkish locale rules."""
    return text.translate(TR_LOWER_MAP).lower().replace("\u0307", "")


def tr_upper_initial(char: str) -> str:
    """Uppercase a single initial letter according to Turkish locale rules."""
    return char.translate(TR_UPPER_MAP).upper()


def tr_upper(text: str) -> str:
    """Uppercase text according to Turkish locale rules."""
    return text.translate(TR_UPPER_MAP).upper()


def tr_sort_key(text: str) -> tuple[list[int], str]:
    """Generate a Turkish collation sort key matching Intl.Collator('tr-TR', { sensitivity: 'base' })."""
    folded = tr_lower(text).translate(TR_FOLD_ACCENTS)
    ranks: list[int] = []
    for ch in folded:
        if ch in TR_COLLATE_RANK:
            ranks.append(TR_COLLATE_RANK[ch])
        elif ch.isdigit():
            ranks.append(100 + int(ch))
        elif ch in ("-", "–", "—"):
            ranks.append(TR_COLLATE_RANK[" "])
    return (ranks, folded)


def slugify_tr(text: str) -> str:
    """Generate a deterministic ASCII URL slug from a Turkish term."""
    lowered = tr_lower(text).translate(TR_SLUG_MAP)
    slug = re.sub(r"[^a-z0-9]+", "-", lowered).strip("-")
    if not slug:
        raise ValueError(f"Empty slug generated for term: {text!r}")
    return slug


def strip_markdown_inline(text: str) -> str:
    """Convert inline markdown to clean plain text while preserving exact wording."""
    out = re.sub(r"\[\^([^\]]+)\]", "", text)
    out = re.sub(r"\[([^\]]+)\]\(([^)]+)\)", r"\1", out)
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
        raw_label = html.escape(match.group(1), quote=False)
        label_html = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", raw_label)
        label_html = re.sub(r"\*(.+?)\*", r"<em>\1</em>", label_html)
        raw_href = match.group(2).strip()
        href = html.escape(raw_href, quote=True)
        if raw_href.lower().startswith(("http://", "https://", "mailto:")):
            link_tokens.append(
                f'<a href="{href}" target="_blank" rel="noopener noreferrer">{label_html}</a>'
            )
        else:
            link_tokens.append(f'<a class="inline-term-link" href="{href}">{label_html}</a>')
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


def read_png_dimensions(path: Path) -> tuple[int | None, int | None]:
    """Read width and height from a PNG IHDR chunk without external dependencies."""
    try:
        header = path.read_bytes()[:24]
        if len(header) >= 24 and header[:8] == b"\x89PNG\r\n\x1a\n":
            width, height = struct.unpack(">II", header[16:24])
            return int(width), int(height)
    except OSError:
        pass
    return None, None


def enrich_image_entry(src: str, alt: str, caption_md: str = "") -> dict[str, Any]:
    """Build normalized image metadata and validate local files."""
    is_remote = src.startswith("http://") or src.startswith("https://")
    width: int | None = None
    height: int | None = None

    if not is_remote:
        rel_path = src.lstrip("./")
        local_path = ROOT_DIR / rel_path
        if not local_path.exists():
            raise FileNotFoundError(f"Referenced local image does not exist: {local_path}")
        if local_path.suffix.lower() == ".png":
            width, height = read_png_dimensions(local_path)
        src = rel_path

    return {
        "src": src,
        "alt": alt,
        "captionHtml": inline_md_to_html(caption_md) if caption_md else "",
        "captionText": strip_markdown_inline(caption_md) if caption_md else "",
        "width": width,
        "height": height,
    }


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


TR_MONTHS = {
    "ocak": "01",
    "şubat": "02",
    "mart": "03",
    "nisan": "04",
    "mayıs": "05",
    "haziran": "06",
    "temmuz": "07",
    "ağustos": "08",
    "eylül": "09",
    "ekim": "10",
    "kasım": "11",
    "aralık": "12",
}


def format_access_date(day: date) -> str:
    """Format the fallback access date in Turkish."""
    month = next(name for name, number in TR_MONTHS.items() if number == f"{day.month:02d}")
    return f"{day.day} {month.capitalize()} {day.year}"


def format_iso_date(last_updated: str) -> str:
    """Convert a Turkish date like '10 Aralık 2026' into ISO 8601 '2026-12-10'."""
    cleaned = (last_updated or "").strip()
    m = re.match(r"^(\d{1,2})\s+(\S+)\s+(\d{4})$", cleaned)
    if m:
        day = int(m.group(1))
        month_num = TR_MONTHS.get(tr_lower(m.group(2)))
        year = m.group(3)
        if month_num:
            return f"{year}-{month_num}-{day:02d}"
    return ""


def file_short_hash(path: Path) -> str:
    """Return an 8-character SHA-256 hex digest for cache busting."""
    return hashlib.sha256(path.read_bytes()).hexdigest()[:8]


def json_ld_script(data: dict[str, Any], indent: int | None = None) -> str:
    """Serialize a JSON-LD object safely for embedding inside <script>."""
    serialized = json.dumps(data, ensure_ascii=False, indent=indent).replace("</", "<\\/")
    return f'<script type="application/ld+json">{serialized}</script>'


def term_alternate_names(entry: dict[str, Any]) -> list[str]:
    return entry["englishList"] + EDITORIAL_ALIASES.get(entry["slug"], [])


def build_term_set_json_ld(payload: dict[str, Any]) -> dict[str, Any]:
    """Build schema.org DefinedTermSet structured data for the dictionary homepage."""
    meta = payload.get("meta", {})
    sorted_terms = sorted(payload.get("terms", []), key=lambda t: tr_sort_key(t["term"]))
    has_defined_term = []
    for entry in sorted_terms:
        item: dict[str, Any] = {
            "@type": "DefinedTerm",
            "name": entry["term"],
            "description": entry["summaryText"],
            "url": f"{CANONICAL_BASE}/terim/{entry['slug']}/",
        }
        alternate_names = term_alternate_names(entry)
        if alternate_names:
            item["alternateName"] = alternate_names
        has_defined_term.append(item)

    term_set: dict[str, Any] = {
        "@context": "https://schema.org",
        "@type": "DefinedTermSet",
        "name": "Tipografi Sözlüğü",
        "description": meta.get("lead") or meta.get("description") or "",
        "url": f"{CANONICAL_BASE}/",
        "inLanguage": "tr",
        "license": LICENSE_URL,
        "publisher": {
            "@type": "Organization",
            "name": "Türkçe Tipografi Topluluğu",
            "url": "https://tipografi.substack.com/",
        },
        "hasDefinedTerm": has_defined_term,
    }
    iso_date = format_iso_date(meta.get("lastUpdated", ""))
    if iso_date:
        term_set["dateModified"] = iso_date
    return term_set


READING_HEADINGS = {"**Okuma önerisi:**", "**Okuma önerileri:**"}
READING_ITEM = re.compile(r"-\s+\[([^\]]*)\]\((\S+)\)(?:\s*\|\s*(.+))?")


def extract_reading_recommendations(
    lines: list[str], term: str
) -> tuple[list[str], list[dict[str, str]]]:
    """Extract reading metadata before parsing the term's editorial content."""
    body: list[str] = []
    recommendations: list[dict[str, str]] = []
    index = 0

    while index < len(lines):
        line = lines[index].strip()
        if line not in READING_HEADINGS:
            misplaced_heading = re.search(r"\*\*Okuma öneri(?:si|leri)\b", line)
            orphan_link = re.match(r"^(?:>\s*)*-\s*\[", line)
            if misplaced_heading or orphan_link:
                raise ValueError(f"{term}: okuma önerisi başlığı veya bağlantısı blok dışında.")
            body.append(lines[index])
            index += 1
            continue

        body.append("")
        index += 1
        count = len(recommendations)
        while index < len(lines):
            if not lines[index].strip():
                while index < len(lines) and not lines[index].strip():
                    index += 1
                if index == len(lines) or not lines[index].lstrip().startswith("-"):
                    break

            line = lines[index].strip()
            match = READING_ITEM.fullmatch(line)
            if not match or not match[1].strip():
                raise ValueError(f"{term}: geçersiz okuma önerisi satırı: {line!r}")
            title, url, source = match.groups()
            try:
                address = urllib.parse.urlsplit(url)
                # Accessing .port also rejects malformed and out-of-range ports.
                port = address.port
            except ValueError as exc:
                raise ValueError(f"{term}: geçersiz okuma önerisi URL'si: {url!r}") from exc
            if (
                not url.startswith("https://")
                or not address.hostname
                or port == 0
                or re.search(r'[\s\\<>"\x00-\x1f\x7f]|%(?![0-9a-fA-F]{2})', url)
            ):
                raise ValueError(f"{term}: geçersiz okuma önerisi URL'si: {url!r}")

            recommendation = {"title": title.strip(), "url": url}
            if source:
                recommendation["source"] = source.strip()
            recommendations.append(recommendation)
            index += 1

        if len(recommendations) == count:
            raise ValueError(f"{term}: okuma önerisi başlığının altında bağlantı yok.")

    return body, recommendations


def parse_term_block(block: str) -> dict[str, Any]:
    """Parse a single ### term block into structured verbatim fields and images."""
    lines = block.splitlines()
    if not lines or not lines[0].startswith("### "):
        raise ValueError(f"Invalid term block header: {block[:60]!r}")

    term = lines[0][4:].strip()
    slug = slugify_tr(term)
    letter = tr_upper_initial(term[0])

    images: list[dict[str, Any]] = []
    paragraphs: list[dict[str, str]] = []
    senses: list[dict[str, Any]] = []
    examples: list[dict[str, str]] = []
    notes: list[dict[str, Any]] = []
    footnotes: list[dict[str, str]] = []
    english_raw_parts: list[str] = []
    english_list: list[str] = []

    body_lines, reading_recommendations = extract_reading_recommendations(lines[1:], term)
    idx = 0
    current_sense: dict[str, Any] | None = None

    while idx < len(body_lines):
        raw_line = body_lines[idx]
        stripped = raw_line.strip()

        if not stripped:
            idx += 1
            continue

        # Markdown image (![alt](src)) optionally followed by italic caption (*...*)
        img_match = re.match(r"^!\[([^\]]*)\]\(([^)]+)\)\s*$", stripped)
        if img_match:
            alt = img_match.group(1).strip()
            src = img_match.group(2).strip()
            caption_md = ""
            lookahead = idx + 1
            while lookahead < len(body_lines) and not body_lines[lookahead].strip():
                lookahead += 1
            if lookahead < len(body_lines):
                next_line = body_lines[lookahead].strip()
                cap_match = re.match(r"^\*(?!\*)(.+)\*\s*$", next_line)
                if cap_match and not next_line.startswith("**"):
                    caption_md = cap_match.group(1).strip()
                    idx = lookahead + 1
                else:
                    idx += 1
            else:
                idx += 1
            images.append(enrich_image_entry(src, alt, caption_md))
            current_sense = None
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

        # Footnote definition ([^1]: ...)
        fn_match = re.match(r"^\[\^([^\]]+)\]:\s*(.+)$", stripped)
        if fn_match and not raw_line.startswith(" "):
            fn_id = fn_match.group(1).strip()
            fn_md = fn_match.group(2).strip()
            footnotes.append({
                "id": fn_id,
                "html": inline_md_to_html(fn_md),
                "text": strip_markdown_inline(fn_md),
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
                or re.match(r"^!\[([^\]]*)\]\(([^)]+)\)\s*$", nxt_stripped)
                or re.match(r"^\[\^[^\]]+\]:\s*", nxt_stripped)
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

    # Auto-discover local diagram by slug if not explicitly referenced in markdown
    if not images and DIAGRAMS_DIR.exists():
        for ext in ("png", "jpg", "jpeg", "webp", "svg"):
            candidate = DIAGRAMS_DIR / f"{slug}.{ext}"
            if candidate.exists():
                images.append(
                    enrich_image_entry(
                        f"assets/gorseller/{slug}.{ext}",
                        f"{term} diyagramı",
                    )
                )
                break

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

    entry = {
        "term": term,
        "slug": slug,
        "letter": letter,
        "summaryText": summary_text,
        "images": images,
        "paragraphs": paragraphs,
        "senses": senses,
        "examples": examples,
        "notes": notes,
        "footnotes": footnotes,
        "englishRaw": english_raw,
        "englishList": english_list,
        "hasImages": len(images) > 0,
        "hasNote": len(notes) > 0,
        "hasMultipleSenses": len(senses) > 1,
        "hasExamples": has_examples,
        "hasFootnotes": len(footnotes) > 0,
        "related": [],
    }
    search_aliases = EDITORIAL_ALIASES.get(slug, []) + SEARCH_ALIASES.get(slug, [])
    if search_aliases:
        entry["searchAliases"] = search_aliases
    if slug in EDITORIAL_ALIASES:
        entry["editorialAliases"] = EDITORIAL_ALIASES[slug]
    if slug in ENGLISH_SEARCH_ALIASES:
        entry["englishSearchAliases"] = ENGLISH_SEARCH_ALIASES[slug]
    if slug in SYMBOL_ALIASES:
        entry["symbolAliases"] = SYMBOL_ALIASES[slug]
    if reading_recommendations:
        entry["readingRecommendations"] = reading_recommendations
    link_footnotes_in_entry(entry)
    return entry


def link_footnotes_in_entry(entry: dict[str, Any]) -> None:
    """Replace inline [^id] markers with accessible superscript links and validate definitions."""
    fn_map: dict[str, tuple[int, str]] = {}
    for idx, fn in enumerate(entry["footnotes"], 1):
        safe_id = re.sub(r"[^a-zA-Z0-9_-]+", "-", fn["id"]).strip("-") or str(idx)
        fn["safeId"] = safe_id
        fn["number"] = idx
        fn["refIds"] = []
        fn_map[fn["id"]] = (idx, safe_id)

    used_ref_ids = {f"fnref-{safe_id}" for _, safe_id in fn_map.values()}
    fn_ref_pattern = re.compile(r"\[\^([^\]]+)\]")

    def _replace_refs(fragment: str) -> str:
        def _repl(match: re.Match[str]) -> str:
            fn_id = match.group(1).strip()
            if fn_id not in fn_map:
                raise ValueError(f"Undefined footnote [^{fn_id}] in term: {entry['term']}")
            num, safe_id = fn_map[fn_id]
            ref_ids = entry["footnotes"][num - 1]["refIds"]
            ref_dom_id = f"fnref-{safe_id}"
            if ref_ids:
                ref_dom_id += f"-{len(ref_ids) + 1}"
                while ref_dom_id in used_ref_ids:
                    ref_dom_id += "-"
            used_ref_ids.add(ref_dom_id)
            ref_ids.append(ref_dom_id)
            return (
                f'<sup class="fn-ref" id="{ref_dom_id}">'
                f'<a href="#fn-{safe_id}" aria-label="Dipnot {num}">{num}</a></sup>'
            )

        return fn_ref_pattern.sub(_repl, fragment)

    for p in entry["paragraphs"]:
        p["html"] = _replace_refs(p["html"])
    for s in entry["senses"]:
        s["html"] = _replace_refs(s["html"])
        for ex in s["examples"]:
            ex["html"] = _replace_refs(ex["html"])
    for ex in entry["examples"]:
        ex["html"] = _replace_refs(ex["html"])
    for n in entry["notes"]:
        n["html"] = _replace_refs(n["html"])


def link_cross_references(terms: list[dict[str, Any]]) -> int:
    """Link explicit 'bkz.' references, validate all internal term links, and derive related terms from paragraphs, senses, and notes."""
    lookup: dict[str, dict[str, str]] = {}
    slug_lookup: dict[str, dict[str, str]] = {}
    for entry in terms:
        info = {"slug": entry["slug"], "term": entry["term"]}
        slug_lookup[entry["slug"]] = info
        lookup[tr_lower(entry["term"])] = info
        base_name = re.sub(r"\s*\([^)]*\)$", "", entry["term"]).strip()
        if base_name:
            lookup.setdefault(tr_lower(base_name), info)

    sorted_keys = sorted(lookup.keys(), key=len, reverse=True)
    total_links = 0

    bkz_pattern = re.compile(
        r"(bkz\.\s*)(<strong>([^<]+)</strong>|([A-Za-zÇĞİÖŞÜçğıöşüÂÎÛâîû\- ]+?))(?=[).,;:]|\s*\(|$)",
        re.IGNORECASE,
    )
    inline_term_link_pattern = re.compile(
        r'<a\b[^>]*\bclass="inline-term-link"[^>]*\bhref="([^"]*)"',
        re.IGNORECASE,
    )
    strict_internal_href_pattern = re.compile(r"^\.\./([^/#?]+)/$")
    unresolved_bkz_pattern = re.compile(
        r'\bbkz\.(?!\s*<a\b[^>]*\bclass="inline-term-link")[^\n).,;:]*',
        re.IGNORECASE,
    )
    linked_bkz_pattern = re.compile(r'\bbkz\.\s*' + inline_term_link_pattern.pattern, re.IGNORECASE)

    def _link_html_fragment(fragment: str, entry_term: str, self_slug: str, location: str) -> str:
        nonlocal total_links

        def _repl(match: re.Match[str]) -> str:
            prefix = match.group(1)
            strong_inner = match.group(3)
            plain_target = match.group(4)

            if strong_inner is not None:
                key = tr_lower(strong_inner.strip())
                target = lookup.get(key)
                if not target:
                    raise ValueError(
                        f"Unresolved bkz. reference '{match.group(0).strip()}' in {location} of term '{entry_term}'"
                    )
                if target["slug"] == self_slug:
                    raise ValueError(
                        f"Self-referencing bkz. '{match.group(0).strip()}' in {location} of term '{entry_term}'"
                    )
                return (
                    f'{prefix}<a class="inline-term-link" href="../{target["slug"]}/" '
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
                raise ValueError(
                    f"Unresolved bkz. reference '{match.group(0).strip()}' in {location} of term '{entry_term}'"
                )

            target = lookup[matched_key]
            if target["slug"] == self_slug:
                raise ValueError(
                    f"Self-referencing bkz. '{match.group(0).strip()}' in {location} of term '{entry_term}'"
                )

            leading_ws_len = len(raw_candidate) - len(raw_candidate.lstrip())
            leading_ws = raw_candidate[:leading_ws_len]
            matched_text = raw_candidate[leading_ws_len : leading_ws_len + len(matched_key)]
            trailing = raw_candidate[leading_ws_len + len(matched_key) :]

            return (
                f'{prefix}{leading_ws}<a class="inline-term-link" href="../{target["slug"]}/" '
                f'data-term-slug="{target["slug"]}">{matched_text}</a>{trailing}'
            )

        linked = bkz_pattern.sub(_repl, fragment)
        leftover = unresolved_bkz_pattern.search(linked)
        if leftover:
            snippet = re.sub(r"<[^>]+>", "", leftover.group(0)).strip()
            raise ValueError(
                f"Unresolved bkz. reference '{snippet}' in {location} of term '{entry_term}'"
            )
        for match in linked_bkz_pattern.finditer(linked):
            if match.group(1) == f"../{self_slug}/":
                raise ValueError(f"Self-referencing bkz. in {location} of term '{entry_term}'")
            total_links += 1
        return linked

    def _validate_inline_term_links(
        fragment: str, entry_term: str, location: str
    ) -> list[dict[str, str]]:
        targets: list[dict[str, str]] = []
        for match in inline_term_link_pattern.finditer(fragment):
            href = match.group(1)
            strict_match = strict_internal_href_pattern.match(href)
            if not strict_match:
                raise ValueError(
                    f"Invalid internal link format '{href}' in {location} of term '{entry_term}': expected '../slug/'"
                )
            target_slug = strict_match.group(1)
            target = slug_lookup.get(target_slug)
            if not target:
                raise ValueError(
                    f"Invalid inline term link '{href}' in {location} of term '{entry_term}'"
                )
            targets.append(target)
        return targets

    for entry in terms:
        term_name = entry["term"]
        self_slug = entry["slug"]
        related: list[dict[str, str]] = []
        seen_related: set[str] = set()

        def _add_related(targets: list[dict[str, str]]) -> None:
            for target in targets:
                target_slug = target["slug"]
                if target_slug == self_slug or target_slug in seen_related:
                    continue
                seen_related.add(target_slug)
                related.append(target)

        for p in entry["paragraphs"]:
            p["html"] = _link_html_fragment(p["html"], term_name, self_slug, "paragraph")
            _add_related(_validate_inline_term_links(p["html"], term_name, "paragraph"))

        for s in entry["senses"]:
            s["html"] = _link_html_fragment(s["html"], term_name, self_slug, "sense")
            _add_related(_validate_inline_term_links(s["html"], term_name, "sense"))
            for ex in s["examples"]:
                ex["html"] = _link_html_fragment(ex["html"], term_name, self_slug, "sense example")
                _validate_inline_term_links(ex["html"], term_name, "sense example")

        for ex in entry["examples"]:
            ex["html"] = _link_html_fragment(ex["html"], term_name, self_slug, "example")
            _validate_inline_term_links(ex["html"], term_name, "example")

        for n in entry["notes"]:
            n["html"] = _link_html_fragment(n["html"], term_name, self_slug, "note")
            _add_related(_validate_inline_term_links(n["html"], term_name, "note"))

        _add_related([slug_lookup[slug] for slug in EDITORIAL_RELATED_TERMS.get(self_slug, [])])
        entry["related"] = related

        for fn in entry["footnotes"]:
            fn["html"] = _link_html_fragment(fn["html"], term_name, self_slug, "footnote")
            _validate_inline_term_links(fn["html"], term_name, "footnote")

        for img in entry["images"]:
            if img.get("captionHtml"):
                img["captionHtml"] = _link_html_fragment(
                    img["captionHtml"], term_name, self_slug, "image caption"
                )
                _validate_inline_term_links(img["captionHtml"], term_name, "image caption")

    return total_links


def build_alphabet(terms: list[dict[str, Any]]) -> tuple[list[str], dict[str, int]]:
    """Build Turkish alphabet list (including Q, W, X if present) and letter counts."""
    counts: dict[str, int] = {}
    for entry in terms:
        letter = entry["letter"]
        counts[letter] = counts.get(letter, 0) + 1

    alphabet = list(TURKISH_ALPHABET_BASE)
    for letter in ("Q", "W", "X"):
        if letter in counts and letter not in alphabet:
            alphabet.append(letter)
    alphabet.sort(key=tr_sort_key)

    full_counts = {letter: counts.get(letter, 0) for letter in alphabet}
    return alphabet, full_counts


def parse_sozluk(md_path: Path) -> tuple[dict[str, Any], dict[str, int]]:
    """Parse sozluk.md and validate all terms, images, and cross-references."""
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
            "imageCount": sum(1 for t in terms if t["hasImages"]),
            "noteCount": sum(1 for t in terms if t["hasNote"]),
            "multiSenseCount": sum(1 for t in terms if t["hasMultipleSenses"]),
            "exampleCount": sum(1 for t in terms if t["hasExamples"]),
            "alphabet": alphabet,
            "letterCounts": letter_counts,
            "slugRedirects": TERM_SLUG_REDIRECTS,
        },
        "terms": terms,
    }
    stats = {
        "terms": len(terms),
        "images": payload["meta"]["imageCount"],
        "notes": payload["meta"]["noteCount"],
        "multiSense": payload["meta"]["multiSenseCount"],
        "examples": payload["meta"]["exampleCount"],
        "bkzLinks": bkz_links,
    }
    return payload, stats


THEME_INIT_HTML = """  <script>
    (function () {
      var theme = new URLSearchParams(window.location.search).get('theme');
      if (theme !== 'dark' && theme !== 'light') {
        try {
          theme = localStorage.getItem('ttt-theme');
          if (theme !== 'dark' && theme !== 'light') {
            theme = localStorage.getItem('ttt-sozluk-theme');
          }
        } catch (e) {}
      }
      if (theme !== 'dark' && theme !== 'light') {
        theme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
      }
      if (theme === 'dark') {
        document.documentElement.dataset.theme = 'dark';
        var tc = document.querySelector('meta[name="theme-color"]');
        if (tc) tc.setAttribute('content', '#121212');
      }
    })();
  </script>"""


def render_header_html(home: str) -> str:
    """Render the site header for generated content and error pages."""
    return f"""    <header class="site-header">
      <div class="site-header__top">
        <a class="site-header__brand" href="{home}" aria-label="Türkçe Tipografi Topluluğu, Sözlük ana sayfası">
          <img class="site-header__logo" src="{home}assets/logo.png" width="36" height="36" alt="">
          <span>Türkçe Tipografi Topluluğu</span>
        </a>
        <button
          id="theme-toggle"
          class="site-header__theme"
          type="button"
          aria-label="Koyu temaya geç"
          aria-pressed="false"
          title="Tema değiştir"
        >
          <svg class="icon-moon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path>
          </svg>
          <svg class="icon-sun" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="4"></circle>
            <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"></path>
          </svg>
        </button>
      </div>
      <nav class="site-header__projects" aria-label="Projeler">
        <a class="site-header__project" href="https://tipografitoplulugu.github.io/turkish-type-index/">Dizin</a>
        <a class="site-header__project" href="https://tipografitoplulugu.github.io/bulten-arsivi/">Bülten Arşivi</a>
        <a class="site-header__project" href="{home}" aria-current="location">Sözlük</a>
      </nav>
    </header>"""


def render_footer_html() -> str:
    """Render the shared site footer for generated term and 404 pages."""
    return f"""    <footer class="archive-footer">
      <div class="footer-main">
        <div class="footer-brand">
          <p class="footer-brand-title" aria-label="Tipografi Sözlüğü">Tipogra<span class="lig-fi" lang="en">fi</span> Sözlüğü</p>
          <p class="footer-brand-desc">Türkçe Tipografi Topluluğu tarafından hazırlanan, temel tipografi terimlerine yönelik açık başvuru kaynağı.</p>
          <a class="footer-contact-link" href="mailto:tipografitoplulugu@gmail.com">Görüş, önerileriniz için bize ulaşın <span aria-hidden="true">→</span></a>
        </div>

        <nav class="footer-col" aria-label="Diğer projeler">
          <p class="footer-col-title">DİĞER PROJELER</p>
          <ul class="footer-link-list">
            <li><a href="https://tipografitoplulugu.github.io/bulten-arsivi/">Tipografi Bülteni Arşivi</a></li>
            <li><a href="https://tipografitoplulugu.github.io/turkish-type-index/">Yazı Tasarımcıları Dizini</a></li>
          </ul>
        </nav>

        <nav class="footer-col" aria-label="Topluluk bağlantıları">
          <p class="footer-col-title">TOPLULUK</p>
          <ul class="footer-link-list">
            <li><a href="https://tipografi.substack.com/" target="_blank" rel="noopener noreferrer">Bültene Abone Ol <span class="footer-ext-arrow" aria-hidden="true">↗</span></a></li>
            <li><a href="https://medium.com/tipografi" target="_blank" rel="noopener noreferrer">Medium <span class="footer-ext-arrow" aria-hidden="true">↗</span></a></li>
            <li><a href="https://github.com/tipografitoplulugu/sozluk" target="_blank" rel="noopener noreferrer">GitHub <span class="footer-ext-arrow" aria-hidden="true">↗</span></a></li>
          </ul>
        </nav>
      </div>

      <div class="footer-bottom-row">
        <p class="footer-license">© 2026 Türkçe Tipografi Topluluğu. <a href="{LICENSE_DEED_URL}" rel="license">CC BY-NC-SA 4.0</a></p>
        <div class="footer-social" aria-label="Sosyal medya bağlantıları">
          <a href="https://www.facebook.com/tipografi/" target="_blank" rel="noopener noreferrer" aria-label="Facebook" title="Facebook">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path class="icon-fill" d="M13.6 21v-8.2h2.8l.4-3.2h-3.2V7.5c0-.9.3-1.6 1.6-1.6H17V3.1c-.3 0-1.3-.1-2.4-.1-2.4 0-4.1 1.5-4.1 4.3v2.4H7.8v3.2h2.7V21z"></path></svg>
          </a>
          <a href="https://x.com/tipografi" target="_blank" rel="noopener noreferrer" aria-label="X" title="X">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path class="icon-fill" d="M18.9 2H22l-6.8 7.8L23 22h-6.2l-4.9-6.4L6.3 22H3.1l7.3-8.4L2.7 2h6.4l4.4 5.9L18.9 2zm-1.1 17.8h1.7L8.4 4.1H6.6z"></path></svg>
          </a>
          <a href="https://www.instagram.com/tipografitoplulugu/" target="_blank" rel="noopener noreferrer" aria-label="Instagram" title="Instagram">
            <svg viewBox="0 0 24 24" aria-hidden="true"><rect class="icon-stroke" x="3.2" y="3.2" width="17.6" height="17.6" rx="5.1"></rect><circle class="icon-stroke" cx="12" cy="12" r="4.1"></circle><circle class="icon-fill" cx="17.7" cy="6.6" r="1.1"></circle></svg>
          </a>
          <a href="https://www.youtube.com/@tipografi" target="_blank" rel="noopener noreferrer" aria-label="YouTube" title="YouTube">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path class="icon-fill" d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.6 12 3.6 12 3.6s-7.5 0-9.4.5A3 3 0 0 0 .5 6.2 31 31 0 0 0 0 12a31 31 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.5 9.4.5 9.4.5s7.5 0 9.4-.5a3 3 0 0 0 2.1-2.1A31 31 0 0 0 24 12a31 31 0 0 0-.5-5.8z"></path><path d="m9.6 15.8 6.2-3.8-6.2-3.8z" fill="var(--paper)"></path></svg>
          </a>
          <a href="https://open.spotify.com/show/1Ij0BoHaoobj5Mez7mAS22" target="_blank" rel="noopener noreferrer" aria-label="Spotify" title="Spotify">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path class="icon-fill" d="M12 1.8A10.2 10.2 0 1 0 12 22.2 10.2 10.2 0 0 0 12 1.8z"></path><path d="M6.2 9.1c3.8-1.1 8.6-.7 11.7 1.2M7 12.1c3.2-.9 7.3-.5 9.9 1.1M7.8 15c2.6-.7 5.8-.4 7.9.9" fill="none" stroke="var(--paper)" stroke-width="1.4" stroke-linecap="round"></path></svg>
          </a>
          <a href="https://tipografi.substack.com/" target="_blank" rel="noopener noreferrer" aria-label="Substack" title="Substack">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path class="icon-fill" d="M3 4h18v2H3zm0 4h18v2H3zm0 4h18v2H3zm0 4h18v5l-9-3.5L3 21z"></path></svg>
          </a>
        </div>
      </div>
    </footer>"""


def term_meta_description(entry: dict[str, Any]) -> str:
    description = META_DESCRIPTIONS.get(entry["slug"], entry["summaryText"])
    if len(description) < 60 and entry["englishList"]:
        if not description.endswith((".", "!", "?")):
            description += "."
        description += f' İngilizce karşılığı: {entry["englishList"][0]}.'
    return description


def render_term_page_html(
    entry: dict[str, Any],
    prev_entry: dict[str, Any] | None,
    next_entry: dict[str, Any] | None,
    access_date: str,
    asset_versions: dict[str, str] | None = None,
) -> str:
    """Render a standalone static HTML page for a single dictionary term."""
    term_escaped = html.escape(entry["term"], quote=False)
    term_attr = html.escape(entry["term"], quote=True)
    desc_attr = html.escape(term_meta_description(entry), quote=True)
    letter_escaped = html.escape(entry["letter"], quote=False)
    letter_url = urllib.parse.quote(entry["letter"], safe="")
    canonical_url = f"{CANONICAL_BASE}/terim/{entry['slug']}/"

    if entry["images"]:
        first_img = entry["images"][0]
        first_src = first_img["src"]
        og_src = first_src if first_src.startswith("http") else f"{CANONICAL_BASE}/{first_src}"
        og_width = first_img.get("width")
        og_height = first_img.get("height")
        og_alt = first_img.get("alt") or f"{entry['term']} — Tipografi Sözlüğü"
    else:
        og_src = f"{CANONICAL_BASE}/assets/og-cover.png"
        og_width = 1200
        og_height = 630
        og_alt = f"{entry['term']} — Tipografi Sözlüğü"

    og_src_attr = html.escape(og_src, quote=True)
    og_alt_attr = html.escape(og_alt, quote=True)
    og_dims_tags = ""
    if og_width and og_height:
        og_dims_tags = (
            f'\n  <meta property="og:image:width" content="{og_width}">'
            f'\n  <meta property="og:image:height" content="{og_height}">'
        )
    og_image_tag = (
        f'\n  <meta property="og:image" content="{og_src_attr}">'
        f"{og_dims_tags}"
        f'\n  <meta property="og:image:alt" content="{og_alt_attr}">'
        f'\n  <meta name="twitter:card" content="summary_large_image">'
        f'\n  <meta name="twitter:site" content="@tipografi">'
        f'\n  <meta name="twitter:title" content="{term_attr} — Tipografi Sözlüğü">'
        f'\n  <meta name="twitter:description" content="{desc_attr}">'
        f'\n  <meta name="twitter:image" content="{og_src_attr}">'
        f'\n  <meta name="twitter:image:alt" content="{og_alt_attr}">'
    )

    term_json_ld: dict[str, Any] = {
        "@context": "https://schema.org",
        "@type": "DefinedTerm",
        "name": entry["term"],
        "description": entry["summaryText"],
        "url": canonical_url,
        "inLanguage": "tr",
        "inDefinedTermSet": {
            "@type": "DefinedTermSet",
            "name": "Tipografi Sözlüğü",
            "url": f"{CANONICAL_BASE}/",
            "license": LICENSE_URL,
        },
    }
    alternate_names = term_alternate_names(entry)
    if alternate_names:
        term_json_ld["alternateName"] = alternate_names
    if entry["images"]:
        term_json_ld["image"] = og_src
    term_json_ld_tag = json_ld_script(term_json_ld)

    versions = asset_versions or {}
    style_qs = f"?v={versions['style.css']}" if versions.get("style.css") else ""
    term_js_qs = f"?v={versions['term.js']}" if versions.get("term.js") else ""

    has_top_english = bool(entry["englishRaw"]) and not (
        entry["senses"] and any(s["englishRaw"] for s in entry["senses"])
    )
    english_block = ""
    if has_top_english:
        english_block = (
            f'\n          <p class="term-article-english"><strong>İng.</strong> '
            f'<em lang="en">{html.escape(entry["englishRaw"], quote=False)}</em></p>'
        )

    figures_html = ""
    if entry["images"]:
        fig_parts = ['        <div class="term-figures">']
        for img in entry["images"]:
            img_src = img["src"] if img["src"].startswith("http") else f"../../{img['src']}"
            dims_attr = ""
            if img.get("width") and img.get("height"):
                dims_attr = f' width="{img["width"]}" height="{img["height"]}"'
            fig_parts.append('          <figure class="term-figure">')
            fig_parts.append('            <div class="term-figure-frame">')
            fig_parts.append(
                f'              <img src="{html.escape(img_src, quote=True)}" '
                f'alt="{html.escape(img["alt"], quote=True)}"{dims_attr} '
                f'draggable="false" loading="eager" decoding="async">'
            )
            fig_parts.append("            </div>")
            if img.get("captionHtml"):
                fig_parts.append(
                    f'            <figcaption class="term-figcaption">{img["captionHtml"]}</figcaption>'
                )
            fig_parts.append("          </figure>")
        fig_parts.append("        </div>")
        figures_html = "\n" + "\n".join(fig_parts)

    body_parts: list[str] = []
    for p in entry["paragraphs"]:
        body_parts.append(f'          <p>{p["html"]}</p>')

    if entry["senses"]:
        body_parts.append('          <ol class="term-senses">')
        for sense in entry["senses"]:
            body_parts.append('            <li class="term-sense-item">')
            body_parts.append(f'              <div>{sense["html"]}</div>')
            if sense["examples"] or sense["englishRaw"]:
                body_parts.append('              <div class="term-sense-meta">')
                for ex in sense["examples"]:
                    body_parts.append(
                        f'                <p class="term-sense-example"><strong>Örnek:</strong> {ex["html"]}</p>'
                    )
                if sense["englishRaw"]:
                    body_parts.append(
                        f'                <p class="term-sense-english"><strong>İng.</strong> '
                        f'<em lang="en">{html.escape(sense["englishRaw"], quote=False)}</em></p>'
                    )
                body_parts.append("              </div>")
            body_parts.append("            </li>")
        body_parts.append("          </ol>")

    if entry["examples"]:
        body_parts.append('          <div class="term-examples-box">')
        body_parts.append('            <p class="term-box-label">Örnek</p>')
        if len(entry["examples"]) == 1:
            body_parts.append(f'            <p class="term-example-single">{entry["examples"][0]["html"]}</p>')
        else:
            body_parts.append('            <ul class="term-examples-list">')
            for ex in entry["examples"]:
                body_parts.append(f'              <li>{ex["html"]}</li>')
            body_parts.append("            </ul>")
        body_parts.append("          </div>")

    for note in entry["notes"]:
        body_parts.append('          <aside class="term-note-box" aria-label="Açıklama notu">')
        if note["hasPointer"]:
            body_parts.append('            <span class="term-note-pointer" aria-hidden="true">☞</span>')
        body_parts.append(f'            <div class="term-note-content"><p>{note["html"]}</p></div>')
        body_parts.append("          </aside>")

    if entry.get("footnotes"):
        body_parts.append('          <section class="term-footnotes" aria-labelledby="term-footnotes-heading">')
        body_parts.append('            <h2 id="term-footnotes-heading" class="term-box-label">Dipnotlar</h2>')
        body_parts.append('            <ol class="term-footnotes-list">')
        for fn in entry["footnotes"]:
            safe_id = fn["safeId"]
            body_parts.append(f'              <li id="fn-{safe_id}" class="term-footnote-item">')
            body_parts.append(f'                <span class="term-footnote-text">{fn["html"]}</span>')
            ref_ids = fn["refIds"]
            multiple_refs = len(ref_ids) > 1
            link_indent = " " * (18 if multiple_refs else 16)
            if multiple_refs:
                body_parts.append('                <span class="fn-backrefs">')
            for position, ref_id in enumerate(ref_ids, 1):
                label = "Metne dön"
                text = "↩"
                if multiple_refs:
                    label = f'Dipnot {fn["number"]} için metindeki {position}. atfa dön'
                    text = f"↩ {position}"
                body_parts.append(
                    f'{link_indent}<a class="fn-backref" href="#{ref_id}" '
                    f'aria-label="{label}" title="{label}">{text}</a>'
                )
            if multiple_refs:
                body_parts.append('                </span>')
            body_parts.append("              </li>")
        body_parts.append("            </ol>")
        body_parts.append("          </section>")

    if entry["related"]:
        body_parts.append('          <section class="term-related-section" aria-labelledby="term-related-heading">')
        body_parts.append('            <h2 id="term-related-heading" class="term-box-label">İlgili terimler</h2>')
        body_parts.append('            <div class="term-related-chips">')
        for rel in entry["related"]:
            body_parts.append(
                f'              <a class="term-related-chip" href="../{rel["slug"]}/">'
                f'{html.escape(rel["term"], quote=False)} <span aria-hidden="true">→</span></a>'
            )
        body_parts.append("            </div>")
        body_parts.append("          </section>")

    reading_recommendations = entry.get("readingRecommendations", [])
    if reading_recommendations:
        heading = "Okuma önerisi" if len(reading_recommendations) == 1 else "Okuma önerileri"
        body_parts.append('          <section class="term-reading-section" aria-labelledby="term-reading-heading">')
        body_parts.append(f'            <h2 id="term-reading-heading" class="term-box-label">{heading}</h2>')
        body_parts.append('            <ul class="term-reading-list" role="list">')
        for recommendation in reading_recommendations:
            url = recommendation["url"]
            href = html.escape(url, quote=True)
            title = html.escape(recommendation["title"], quote=False)
            attributes = ""
            suffix = ""
            if not url.startswith(f"{CANONICAL_BASE}/"):
                attributes = ' target="_blank" rel="noopener noreferrer"'
                suffix = ' <span aria-hidden="true">↗</span><span class="sr-only"> (yeni sekmede açılır)</span>'
            body_parts.append("              <li>")
            body_parts.append(f'                <a href="{href}"{attributes}>{title}{suffix}</a>')
            if recommendation.get("source"):
                source = html.escape(recommendation["source"], quote=False)
                body_parts.append(f'                <span class="term-reading-source">{source}</span>')
            body_parts.append("              </li>")
        body_parts.append("            </ul>")
        body_parts.append("          </section>")

    prev_html = '<div class="term-pagination-spacer" aria-hidden="true"></div>'
    if prev_entry:
        prev_html = (
            f'        <a class="term-page-nav term-page-prev" href="../{prev_entry["slug"]}/" aria-keyshortcuts="ArrowLeft">\n'
            f'          <span class="term-page-nav-label">← Önceki terim</span>\n'
            f'          <span class="term-page-nav-title">{html.escape(prev_entry["term"], quote=False)}</span>\n'
            f'        </a>'
        )

    next_html = '<div class="term-pagination-spacer" aria-hidden="true"></div>'
    if next_entry:
        next_html = (
            f'        <a class="term-page-nav term-page-next" href="../{next_entry["slug"]}/" aria-keyshortcuts="ArrowRight">\n'
            f'          <span class="term-page-nav-label">Sonraki terim →</span>\n'
            f'          <span class="term-page-nav-title">{html.escape(next_entry["term"], quote=False)}</span>\n'
            f'        </a>'
        )

    return f"""<!DOCTYPE html>
<html lang="tr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#F7F8F5">
  <title>{term_escaped} | Tipografi Sözlüğü</title>
  <meta name="description" content="{desc_attr}">
  <meta property="og:site_name" content="Türkçe Tipografi Topluluğu">
  <meta property="og:locale" content="tr_TR">
  <meta property="og:type" content="article">
  <meta property="og:title" content="{term_attr} — Tipografi Sözlüğü">
  <meta property="og:description" content="{desc_attr}">
  <meta property="og:url" content="{canonical_url}">{og_image_tag}
  <link rel="canonical" href="{canonical_url}">
  <link rel="icon" type="image/png" href="../../assets/logo.png">
  <link rel="apple-touch-icon" sizes="180x180" href="../../assets/apple-touch-icon.png">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=DM+Mono:ital,wght@0,300;0,400;0,500;1,400&family=Inter:wght@400;500;600;700&display=swap">
  {term_json_ld_tag}
{THEME_INIT_HTML}
  <link rel="stylesheet" href="../../style.css{style_qs}">
</head>
<body class="page-term">
  <div class="skip-links">
    <a class="skip-link" href="#terim-icerik">İçeriğe atla</a>
  </div>

  <div class="archive-container">
{render_header_html("../../")}

    <main id="terim-icerik" class="term-reading-column" tabindex="-1">
      <div class="term-page-topbar">
        <nav class="term-breadcrumb" aria-label="Konum">
          <a class="term-back-link" href="../../">← SÖZLÜĞE DÖN</a>
          <span class="nav-sep" aria-hidden="true">/</span>
          <a class="term-letter-link" href="../../?harf={letter_url}">{letter_escaped}</a>
        </nav>
      </div>

      <article class="term-article">
        <header class="term-article-header">
          <h1 class="term-article-title">{term_escaped}</h1>{english_block}
        </header>
{figures_html}
        <div class="term-article-body">
{chr(10).join(body_parts)}
        </div>
      </article>

      <details class="term-citation-card">
        <summary class="term-citation-summary">
          <span class="term-citation-title">APA 7 Alıntısı</span>
          <svg class="term-citation-chevron" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="m6 9 6 6 6-6"></path>
          </svg>
        </summary>
        <div class="term-citation-body">
          <p id="apa-citation-text" class="term-citation-text">
            Türkçe Tipografi Topluluğu. (t.y.). {term_escaped}. <em>Tipografi Sözlüğü</em> içinde. Erişim tarihi: <span class="apa-access-date">{access_date}</span>, <span class="term-citation-url">{canonical_url}</span>
          </p>
          <button id="apa-copy-btn" class="term-action-btn" type="button">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <rect x="9" y="9" width="13" height="13" rx="2"></rect>
              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
            </svg>
            <span id="apa-copy-label">Kopyala</span>
          </button>
        </div>
      </details>

      <nav class="term-pagination" aria-label="Diğer terimler">
{prev_html}
{next_html}
      </nav>
    </main>

{render_footer_html()}
  </div>

  <div id="live-announcer" class="sr-only" aria-live="polite"></div>

  <script src="../../term.js{term_js_qs}" defer></script>
</body>
</html>
"""


def render_term_redirect_html(target_entry: dict[str, Any]) -> str:
    """Render a minimal static HTML redirect page for a renamed term slug."""
    target_slug = target_entry["slug"]
    target_title = html.escape(target_entry["term"], quote=False)
    canonical_url = f"{CANONICAL_BASE}/terim/{target_slug}/"
    rel_target = f"../{target_slug}/"
    return f"""<!DOCTYPE html>
<html lang="tr">
<head>
  <meta charset="utf-8">
  <meta name="robots" content="noindex">
  <title>{target_title} — Tipografi Sözlüğü</title>
  <link rel="canonical" href="{canonical_url}">
  <meta http-equiv="refresh" content="0; url={rel_target}">
  <script>window.location.replace('{rel_target}' + window.location.search + window.location.hash);</script>
</head>
<body>
  <p>Bu sayfa taşındı: <a href="{rel_target}">{target_title}</a></p>
</body>
</html>
"""


def write_term_pages(
    target_dir: Path,
    terms: list[dict[str, Any]],
    asset_versions: dict[str, str] | None = None,
) -> None:
    """Generate all static per-term HTML pages under target_dir/<slug>/index.html."""
    if target_dir.exists():
        shutil.rmtree(target_dir)
    target_dir.mkdir(parents=True, exist_ok=True)

    access_date = format_access_date(date.today())
    sorted_terms = sorted(terms, key=lambda t: tr_sort_key(t["term"]))
    for idx, entry in enumerate(sorted_terms):
        prev_entry = sorted_terms[idx - 1] if idx > 0 else None
        next_entry = sorted_terms[idx + 1] if idx < len(sorted_terms) - 1 else None
        page_dir = target_dir / entry["slug"]
        page_dir.mkdir(parents=True, exist_ok=True)
        (page_dir / "index.html").write_text(
            render_term_page_html(entry, prev_entry, next_entry, access_date, asset_versions),
            encoding="utf-8",
        )

    by_slug = {entry["slug"]: entry for entry in sorted_terms}
    for old_slug, new_slug in TERM_SLUG_REDIRECTS.items():
        if old_slug in by_slug:
            raise ValueError(f"Redirect source slug '{old_slug}' conflicts with an active term")
        target_entry = by_slug.get(new_slug)
        if not target_entry:
            raise ValueError(f"Redirect target slug '{new_slug}' does not exist")
        redirect_dir = target_dir / old_slug
        redirect_dir.mkdir(parents=True, exist_ok=True)
        (redirect_dir / "index.html").write_text(
            render_term_redirect_html(target_entry),
            encoding="utf-8",
        )


PROTECTED_OUT_DIRS = frozenset(name.casefold() for name in ("assets", "data", "scripts", ".git", ".github"))


def validate_dist_output_dir(dist_dir: Path, root_dir: Path = ROOT_DIR) -> Path:
    """Ensure --out target is a safe subdirectory inside root_dir before rmtree."""
    resolved_root = root_dir.resolve()
    candidate = dist_dir if dist_dir.is_absolute() else (resolved_root / dist_dir)
    resolved_target = candidate.resolve()

    if resolved_target == resolved_root:
        raise ValueError(
            f"Güvenli olmayan çıktı hedefi (--out): depo kökü silinemez ({resolved_target})"
        )
    if resolved_target in resolved_root.parents:
        raise ValueError(
            f"Güvenli olmayan çıktı hedefi (--out): depo kökünün üst klasörü silinemez ({resolved_target})"
        )
    try:
        rel = resolved_target.relative_to(resolved_root)
    except ValueError as exc:
        raise ValueError(
            f"Güvenli olmayan çıktı hedefi (--out): yol depo kökü dışında olamaz ({resolved_target})"
        ) from exc

    top_dir = rel.parts[0]
    if top_dir.casefold() in PROTECTED_OUT_DIRS:
        raise ValueError(
            f"Güvenli olmayan çıktı hedefi (--out): korunan kaynak klasörü '{top_dir}' veya alt klasörü silinemez ({resolved_target})"
        )
    if resolved_target.exists() and not resolved_target.is_dir():
        raise ValueError(
            f"Güvenli olmayan çıktı hedefi (--out): hedef mevcut bir dosya, klasör değil ({resolved_target})"
        )
    return resolved_target


def render_sitemap_xml(payload: dict[str, Any]) -> str:
    """Render sitemap.xml containing the homepage and all dictionary term pages."""
    meta = payload.get("meta", {})
    iso_date = format_iso_date(meta.get("lastUpdated", ""))
    sorted_terms = sorted(payload.get("terms", []), key=lambda t: tr_sort_key(t["term"]))

    urls = [f"{CANONICAL_BASE}/"]
    urls.extend(f"{CANONICAL_BASE}/terim/{entry['slug']}/" for entry in sorted_terms)

    lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ]
    lastmod_tag = (
        f"    <lastmod>{html.escape(iso_date, quote=False)}</lastmod>" if iso_date else ""
    )
    for url in urls:
        lines.append("  <url>")
        lines.append(f"    <loc>{html.escape(url, quote=False)}</loc>")
        if lastmod_tag:
            lines.append(lastmod_tag)
        lines.append("  </url>")
    lines.append("</urlset>")
    return "\n".join(lines) + "\n"


def render_404_page_html(asset_versions: dict[str, str] | None = None) -> str:
    """Render a standalone 404.html page using root-relative /sozluk/ asset paths."""
    base = SITE_BASE_PATH
    versions = asset_versions or {}
    style_qs = f"?v={versions['style.css']}" if versions.get("style.css") else ""
    term_js_qs = f"?v={versions['term.js']}" if versions.get("term.js") else ""

    return f"""<!DOCTYPE html>
<html lang="tr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex">
  <meta name="theme-color" content="#F7F8F5">
  <title>Sayfa bulunamadı (404) — Tipografi Sözlüğü | Türkçe Tipografi Topluluğu</title>
  <link rel="icon" type="image/png" href="{base}/assets/logo.png">
  <link rel="apple-touch-icon" sizes="180x180" href="{base}/assets/apple-touch-icon.png">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=DM+Mono:ital,wght@0,300;0,400;0,500;1,400&family=Inter:wght@400;500;600;700&display=swap">
{THEME_INIT_HTML}
  <link rel="stylesheet" href="{base}/style.css{style_qs}">
  <style>a.empty-reset-btn {{ display: inline-flex; align-items: center; justify-content: center; text-decoration: none; }}</style>
</head>
<body class="page-term">
  <div class="skip-links">
    <a class="skip-link" href="#sozluk-icerik">İçeriğe atla</a>
  </div>

  <div class="archive-container">
{render_header_html(base + "/")}

    <main id="sozluk-icerik" class="term-reading-column" tabindex="-1">
      <section class="empty-state" aria-labelledby="not-found-title">
        <p class="empty-state-eyebrow">404</p>
        <h1 id="not-found-title" class="empty-state-title">Aradığınız sayfa bulunamadı.</h1>
        <p class="empty-state-desc">Bağlantı değişmiş veya böyle bir terim sayfası henüz eklenmemiş olabilir.</p>
        <a class="empty-reset-btn" href="{base}/">Sözlüğe dön</a>
      </section>
    </main>

{render_footer_html()}
  </div>

  <div id="live-announcer" class="sr-only" aria-live="polite"></div>

  <script src="{base}/term.js{term_js_qs}" defer></script>
</body>
</html>
"""


def write_dist_bundle(
    dist_dir: Path,
    data_json_path: Path,
    payload: dict[str, Any],
    asset_versions: dict[str, str] | None = None,
    root_dir: Path = ROOT_DIR,
) -> None:
    """Create a self-contained static bundle in dist/ for GitHub Pages."""
    safe_dist_dir = validate_dist_output_dir(dist_dir, root_dir=root_dir)
    if safe_dist_dir.exists():
        shutil.rmtree(safe_dist_dir)
    safe_dist_dir.mkdir(parents=True, exist_ok=True)

    versions = asset_versions or {}
    terms = payload["terms"]
    last_updated = payload["meta"].get("lastUpdated", "")

    for filename in ("index.html", "style.css", "app.js", "term.js", ".nojekyll"):
        src = root_dir / filename
        if not src.exists():
            raise FileNotFoundError(f"Required static asset missing: {src}")
        shutil.copy2(src, safe_dist_dir / filename)

    style_version = versions.get("style.css") or file_short_hash(safe_dist_dir / "style.css")
    term_js_version = versions.get("term.js") or file_short_hash(safe_dist_dir / "term.js")
    data_version = versions.get("data/sozluk.json") or file_short_hash(data_json_path)

    # Stamp cache-busting query string on data/sozluk.json fetch in dist/app.js first
    app_js_path = safe_dist_dir / "app.js"
    app_js = app_js_path.read_text(encoding="utf-8")
    data_fetch_target = "fetch('./data/sozluk.json')"
    if app_js.count(data_fetch_target) != 1:
        raise ValueError(
            f"Expected exactly 1 occurrence of {data_fetch_target!r} in {app_js_path}, "
            f"found {app_js.count(data_fetch_target)}"
        )
    app_js = app_js.replace(
        data_fetch_target, f"fetch('./data/sozluk.json?v={data_version}')"
    )
    app_js_path.write_text(app_js, encoding="utf-8")
    app_js_version = file_short_hash(app_js_path)

    # Stamp cache-busting query strings, dynamic stats, and full DefinedTermSet JSON-LD into dist/index.html
    index_html = (safe_dist_dir / "index.html").read_text(encoding="utf-8")
    style_target = 'href="./style.css"'
    if index_html.count(style_target) != 1:
        raise ValueError(
            f"Expected exactly 1 occurrence of {style_target!r} in dist/index.html, "
            f"found {index_html.count(style_target)}"
        )
    index_html = index_html.replace(style_target, f'href="./style.css?v={style_version}"')

    app_target = 'src="./app.js"'
    if index_html.count(app_target) != 1:
        raise ValueError(
            f"Expected exactly 1 occurrence of {app_target!r} in dist/index.html, "
            f"found {index_html.count(app_target)}"
        )
    index_html = index_html.replace(app_target, f'src="./app.js?v={app_js_version}"')

    term_count = payload["meta"].get("termCount", len(terms))
    index_html, stat_count = re.subn(
        r'(<span id="hero-stat-terms">).*?(</span>)',
        lambda m: f"{m.group(1)}<strong>{term_count}</strong> TERİM{m.group(2)}",
        index_html,
        flags=re.S,
    )
    if stat_count != 1:
        raise ValueError("Expected #hero-stat-terms placeholder in index.html")

    updated_label = (
        f"SON GÜNCELLEME: {html.escape(tr_upper(last_updated), quote=False)}"
        if last_updated
        else ""
    )
    index_html, updated_count = re.subn(
        r'(<span id="hero-updated-at"[^>]*>).*?(</span>)',
        lambda m: f"{m.group(1)}{updated_label}{m.group(2)}",
        index_html,
        flags=re.S,
    )
    if updated_count != 1:
        raise ValueError("Expected #hero-updated-at placeholder in index.html")

    index_html, status_count = re.subn(
        r'(<p id="results-status"[^>]*>).*?(</p>)',
        lambda m: f"{m.group(1)}TOPLAM <strong>{term_count}</strong> TERİM LİSTELENİYOR{m.group(2)}",
        index_html,
        flags=re.S,
    )
    if status_count != 1:
        raise ValueError("Expected #results-status placeholder in index.html")

    term_set_script = json_ld_script(build_term_set_json_ld(payload), indent=2)
    index_html = re.sub(
        r"<!-- JSON-LD:START -->.*?<!-- JSON-LD:END -->",
        lambda _m: f"<!-- JSON-LD:START -->\n  {term_set_script}\n  <!-- JSON-LD:END -->",
        index_html,
        flags=re.S,
    )
    (safe_dist_dir / "index.html").write_text(index_html, encoding="utf-8")

    assets_src = root_dir / "assets"
    if assets_src.exists():
        shutil.copytree(assets_src, safe_dist_dir / "assets", ignore=shutil.ignore_patterns(".DS_Store"))

    dist_data_dir = safe_dist_dir / "data"
    dist_data_dir.mkdir(parents=True, exist_ok=True)
    shutil.copy2(data_json_path, dist_data_dir / "sozluk.json")

    dist_versions = {
        "style.css": style_version,
        "term.js": term_js_version,
    }
    write_term_pages(safe_dist_dir / "terim", terms, dist_versions)
    (safe_dist_dir / "sitemap.xml").write_text(render_sitemap_xml(payload), encoding="utf-8")
    (safe_dist_dir / "404.html").write_text(render_404_page_html(dist_versions), encoding="utf-8")


def main() -> int:
    parser = argparse.ArgumentParser(description="Build Türkçe Tipografi Sözlüğü data and static pages.")
    parser.add_argument("--out", type=Path, help="Optional output directory for static bundle (e.g. dist)")
    parser.add_argument("--check", action="store_true", help="Validate sozluk.md and verify data/sozluk.json is up to date")
    args = parser.parse_args()

    if args.out and not args.check:
        out_dir = args.out if args.out.is_absolute() else (ROOT_DIR / args.out)
        validate_dist_output_dir(out_dir, ROOT_DIR)

    payload, stats = parse_sozluk(SOURCE_MD)
    rendered_json = json.dumps(payload, ensure_ascii=False, indent=2) + "\n"

    if args.check:
        for entry in payload["terms"]:
            if any(tr_lower(note["text"]).startswith("ilgili terimler:") for note in entry["notes"]):
                print(
                    f'ERROR: {entry["term"]}: "İlgili terimler:" bağlantılarını '
                    "EDITORIAL_RELATED_TERMS haritasına taşıyın.",
                    file=sys.stderr,
                )
                return 1
            length = len(term_meta_description(entry))
            if length > 160:
                print(f'ERROR: {entry["term"]}: meta açıklaması {length} karakter (en çok 160).', file=sys.stderr)
                return 1

        if not DATA_JSON.exists():
            print(f"ERROR: {DATA_JSON} does not exist. Run python3 scripts/build.py", file=sys.stderr)
            return 1
        current_json = DATA_JSON.read_text(encoding="utf-8")
        if current_json != rendered_json:
            print("ERROR: data/sozluk.json is out of date with sozluk.md. Run python3 scripts/build.py", file=sys.stderr)
            return 1
        print(
            f"CHECK OK: {stats['terms']} terms, {stats['images']} illustrated, {stats['notes']} notes, "
            f"{stats['multiSense']} multi-sense, {stats['examples']} examples, {stats['bkzLinks']} bkz. links."
        )
        return 0

    DATA_JSON.parent.mkdir(parents=True, exist_ok=True)
    DATA_JSON.write_text(rendered_json, encoding="utf-8")
    asset_versions = {
        "style.css": file_short_hash(ROOT_DIR / "style.css"),
        "term.js": file_short_hash(ROOT_DIR / "term.js"),
        "data/sozluk.json": file_short_hash(DATA_JSON),
    }
    write_term_pages(TERIM_DIR, payload["terms"], asset_versions)
    print(
        f"BUILT data/sozluk.json + {stats['terms']} term pages: {stats['images']} illustrated, "
        f"{stats['notes']} notes, {stats['multiSense']} multi-sense, {stats['examples']} examples, "
        f"{stats['bkzLinks']} bkz. links."
    )

    if args.out:
        out_dir = args.out if args.out.is_absolute() else (ROOT_DIR / args.out)
        write_dist_bundle(out_dir, DATA_JSON, payload, asset_versions)
        print(f"BUNDLED static site to {out_dir}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
