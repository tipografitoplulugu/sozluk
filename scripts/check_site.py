#!/usr/bin/env python3
"""Validate a built dictionary without writing files or contacting other sites."""

import argparse
import html
import json
import re
import sys
import xml.etree.ElementTree as ET
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urljoin, urlsplit

SITE_URL = "https://tipografitoplulugu.github.io/sozluk/"
SITE = urlsplit(SITE_URL)
VOID_TAGS = set("area base br col embed hr img input link meta param source track wbr".split())
SITEMAP_NS = {"s": "http://www.sitemaps.org/schemas/sitemap/0.9"}
THEME_KEY = re.compile(r"""['"]ttt-theme['"]""")


def normalize_space(text):
    return " ".join(text.split())


@dataclass
class Element:
    tag: str
    attrs: dict = field(default_factory=dict)
    children: list = field(default_factory=list)

    def has_class(self, name):
        return name in self.attrs.get("class", "").split()

    def elements(self, tag=None):
        for child in self.children:
            if isinstance(child, Element):
                if tag is None or child.tag == tag:
                    yield child
                yield from child.elements(tag)

    def text(self, exclude_class=None):
        if exclude_class and self.has_class(exclude_class):
            return ""
        return "".join(
            child.text(exclude_class) if isinstance(child, Element) else child
            for child in self.children
        )


class Page(HTMLParser):
    def __init__(self, source):
        super().__init__(convert_charrefs=True)
        self.root = Element("")
        self.stack = [self.root]
        self.feed(source)
        self.close()
        self.ids = Counter(
            node.attrs["id"] for node in self.root.elements() if "id" in node.attrs
        )
        self.canonicals = [
            node.attrs.get("href") for node in self.root.elements("link")
            if "canonical" in node.attrs.get("rel", "").split()
        ]
        self.meta = {
            node.attrs.get("name", node.attrs.get("property")): node.attrs.get("content", "")
            for node in self.root.elements("meta")
        }
        self.refresh = [
            node.attrs.get("content", "") for node in self.root.elements("meta")
            if node.attrs.get("http-equiv", "").lower() == "refresh"
        ]
        self.scripts = list(self.root.elements("script"))

    def handle_starttag(self, tag, attrs):
        element = Element(tag, {key: value or "" for key, value in attrs})
        self.stack[-1].children.append(element)
        if tag not in VOID_TAGS:
            self.stack.append(element)

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        self.handle_endtag(tag)

    def handle_endtag(self, tag):
        for index in range(len(self.stack) - 1, 0, -1):
            if self.stack[index].tag == tag:
                del self.stack[index:]
                break

    def handle_data(self, data):
        self.stack[-1].children.append(data)


def page_url(path):
    relative = path.as_posix()
    if relative.endswith("index.html"):
        relative = relative[:-len("index.html")]
    return urljoin(SITE_URL, relative)


def is_internal(url):
    parsed = urlsplit(url)
    return parsed.netloc == SITE.netloc and parsed.path.startswith(SITE.path)


def resolve_local(dist, origin, reference):
    url = urlsplit(urljoin(origin, reference))
    raw = urlsplit(reference)
    if url.netloc == SITE.netloc and not raw.netloc and not raw.scheme:
        if not url.path.startswith(SITE.path):
            raise ValueError(f"yerel yol {SITE.path} dışına çıkıyor: {reference}")
    if not is_internal(url.geturl()):
        return None, None

    target = (dist / unquote(url.path[len(SITE.path):])).resolve()
    if not target.is_relative_to(dist):
        raise ValueError(f"yerel yol çıktı dizini dışına çıkıyor: {reference}")
    if target.is_dir() or url.path.endswith("/"):
        target /= "index.html"
    return target, unquote(url.fragment)


def image_dimensions_valid(node):
    return all(re.fullmatch(r"[1-9]\d*", node.attrs.get(key, "")) for key in ("width", "height"))


def check_references(dist, pages, errors):
    count = 0
    for path, page in pages.items():
        origin = page_url(path)
        for node in page.root.elements():
            for attr in ("href", "src", "poster"):
                reference = node.attrs.get(attr)
                if not reference:
                    continue
                try:
                    target, fragment = resolve_local(dist, origin, reference)
                    if target:
                        count += 1
                        if not target.is_file():
                            errors.append(f"{path}: hedef bulunamadı: {reference}")
                        elif fragment and target.suffix == ".html":
                            target_page = pages.get(target.relative_to(dist))
                            if not target_page or fragment not in target_page.ids:
                                errors.append(f"{path}: fragment bulunamadı: {reference}")
                except ValueError as error:
                    errors.append(f"{path}: {error}")

            if node.tag == "img":
                src = node.attrs.get("src", "")
                if not src or not is_internal(urljoin(origin, src)):
                    errors.append(f"{path}: img için yerel kaynak gerekli: {src!r}")
                if not image_dimensions_valid(node):
                    errors.append(f"{path}: img boyutları pozitif tamsayı olmalı: {src!r}")
                decorative = node.has_class("site-header__logo")
                if "alt" not in node.attrs or (not node.attrs["alt"].strip() and not decorative):
                    errors.append(f"{path}: img alt eksik: {src!r}")

        for attr in ("og:image", "twitter:image"):
            if attr in page.meta:
                target, _ = resolve_local(dist, origin, page.meta[attr])
                if target and not target.is_file():
                    errors.append(f"{path}: paylaşım görseli bulunamadı: {page.meta[attr]}")

    for path in dist.rglob("*.css"):
        source = re.sub(r"/\*.*?\*/", "", path.read_text(encoding="utf-8"), flags=re.S)
        for match in re.finditer(r"""url\(\s*["']?([^"')]+)["']?\s*\)""", source, re.I):
            reference = match[1].strip()
            target, _ = resolve_local(dist, page_url(path.relative_to(dist)), reference)
            if target:
                count += 1
                if not target.is_file():
                    errors.append(f"{path.relative_to(dist)}: CSS varlığı bulunamadı: {reference}")
    return count


def check_footnotes(path, page, errors):
    notes = {
        node.attrs.get("id"): node for node in page.root.elements("li")
        if node.has_class("term-footnote-item")
    }
    references = defaultdict(set)
    for node in page.root.elements("sup"):
        if not node.has_class("fn-ref"):
            continue
        ref = node.attrs.get("id", "")
        anchors = list(node.elements("a"))
        href = anchors[0].attrs.get("href", "") if len(anchors) == 1 else ""
        if not ref.startswith("fnref-") or not href.startswith("#fn-") or href[1:] not in notes:
            errors.append(f"{path}: geçersiz dipnot referansı: {ref} → {href}")
        else:
            references[href[1:]].add("#" + ref)

    for note_id, note in notes.items():
        returns = [
            anchor.attrs.get("href") for anchor in note.elements("a")
            if anchor.has_class("fn-backref")
        ]
        expected = references[note_id]
        if not expected or Counter(returns) != Counter(expected):
            errors.append(f"{path}: {note_id} için atıf ve dönüş hedefleri uyuşmuyor")


def jsonld(page):
    return [
        json.loads(node.text()) for node in page.scripts
        if node.attrs.get("type") == "application/ld+json"
    ]


def check_term_ld(path, record, term, expected_url, errors):
    allowed_aliases = term["englishList"] + term.get("editorialAliases", [])
    if (
        record.get("@type") != "DefinedTerm" or record.get("url") != expected_url
        or record.get("name") != term["term"]
        or record.get("description") != term["summaryText"]
        or record.get("alternateName", []) != allowed_aliases
    ):
        errors.append(f"{path}: {term['slug']} DefinedTerm veya alternateName uyuşmuyor")


def check_readings(path, page, term, records, errors):
    readings = term.get("readingRecommendations", [])
    sections = [node for node in page.root.elements("section") if node.has_class("term-reading-section")]
    anchors = [node for section in sections for node in section.elements("a")]
    if len(sections) != (1 if readings else 0) or [a.attrs.get("href") for a in anchors] != [r["url"] for r in readings]:
        errors.append(f"{path}: okuma önerileri veriyle uyuşmuyor")

    content = [node.text("term-reading-section") for node in page.root.elements("main")]
    content += [page.meta.get(key, "") for key in ("description", "og:description", "twitter:description")]
    content += [json.dumps(records, ensure_ascii=False)]
    for key in ("summaryText", "paragraphs", "senses", "notes", "examples", "footnotes"):
        content.append(html.unescape(json.dumps(term.get(key, ""), ensure_ascii=False)))
    for reading in readings:
        for value in (reading["title"], reading["url"]):
            if any(normalize_space(value) in normalize_space(text) for text in content):
                errors.append(f"{path}: okuma önerisi metne sızmış: {value!r}")

    for anchor, reading in zip(anchors, readings):
        if not normalize_space(anchor.text()).startswith(normalize_space(reading["title"])):
            errors.append(f"{path}: okuma önerisi başlığı uyuşmuyor")
        if not is_internal(reading["url"]):
            rel = set(anchor.attrs.get("rel", "").split())
            if anchor.attrs.get("target") != "_blank" or not {"noopener", "noreferrer"} <= rel:
                errors.append(f"{path}: harici okuma önerisinde target/rel eksik")


def check_apa(path, page, term, expected_url, errors):
    citations = [node for node in page.root.elements() if node.attrs.get("id") == "apa-citation-text"]
    date = [
        normalize_space(node.text()) for citation in citations for node in citation.elements("span")
        if node.has_class("apa-access-date")
    ]
    citation_date = date[0] if date else ""
    expected = (
        f"Türkçe Tipografi Topluluğu. (t.y.). {term['term']}. Tipografi Sözlüğü içinde. "
        f"Erişim tarihi: {citation_date}, {expected_url}"
    )
    if not citation_date or len(citations) != 1 or normalize_space(citations[0].text()) != expected:
        errors.append(f"{path}: APA 7 atıf şablonu uyuşmuyor")


def check_term_images(path, page, term, errors):
    images = [node for node in page.root.elements("img") if not node.has_class("site-header__logo")]
    expected = [
        (urljoin(SITE_URL, image["src"]), str(image["width"]), str(image["height"]), image["alt"])
        for image in term["images"]
    ]
    actual = [
        (
            urljoin(page_url(path), image.attrs.get("src", "")),
            image.attrs.get("width"), image.attrs.get("height"), image.attrs.get("alt"),
        )
        for image in images
    ]
    if actual != expected:
        errors.append(f"{path}: görsel yolları, boyutları veya alt metinleri sozluk.json ile uyuşmuyor")


def check_figure_captions(path, page, term, errors):
    figures = [node for node in page.root.elements("figure") if node.has_class("term-figure")]
    captions = list(page.root.elements("figcaption"))
    if len(figures) != len(term["images"]) or len(captions) != len(term["images"]):
        errors.append(f"{path}: her diyagram için bir figure ve bir figcaption gerekli")
        return

    for figure, image in zip(figures, term["images"]):
        expected = normalize_space(image.get("captionText", ""))
        figure_captions = [
            child for child in figure.children
            if isinstance(child, Element) and child.tag == "figcaption"
        ]
        if (
            not expected or len(figure_captions) != 1
            or not figure_captions[0].has_class("term-figcaption")
            or normalize_space(figure_captions[0].text()) != expected
        ):
            errors.append(f"{path}: {image['src']} için figcaption eksik veya sozluk.json ile uyuşmuyor")


def json_text_values(value):
    if isinstance(value, str):
        yield value
    elif isinstance(value, (list, dict)):
        for item in value.values() if isinstance(value, dict) else value:
            yield from json_text_values(item)


def contains_caption(values, captions):
    return any(caption in text for text in map(normalize_space, values) for caption in captions)


def check_site(dist):
    dist = dist.resolve()
    errors = []
    data = json.loads((dist / "data/sozluk.json").read_text(encoding="utf-8"))
    terms = {term["slug"]: term for term in data["terms"]}
    caption_texts = {
        normalize_space(image.get("captionText", ""))
        for term in terms.values() for image in term["images"]
    } - {""}
    for term in terms.values():
        if contains_caption([term["summaryText"]], caption_texts):
            errors.append(f"{term['slug']}: diyagram altyazısı summaryText alanına sızmış")
    if len(terms) != len(data["terms"]) or len(terms) != data["meta"]["termCount"]:
        errors.append("sozluk.json: terim sayısı veya slug benzersizliği")
    redirects = data["meta"].get("slugRedirects", {})
    if set(terms) & set(redirects):
        errors.append("sozluk.json: eski slug bir terimin slug değeriyle çakışıyor")
    home_path, error_path = Path("index.html"), Path("404.html")
    term_paths = {Path("terim", slug, "index.html"): term for slug, term in terms.items()}
    redirect_paths = {Path("terim", old, "index.html"): target for old, target in redirects.items()}
    expected = {home_path, error_path} | term_paths.keys() | redirect_paths.keys()
    pages = {
        path.relative_to(dist): Page(path.read_text(encoding="utf-8"))
        for path in dist.rglob("*.html")
    }
    for path in sorted(expected - pages.keys()):
        errors.append(f"{path}: beklenen HTML dosyası bulunamadı")
    for path in sorted(pages.keys() - expected):
        errors.append(f"{path}: beklenmeyen HTML dosyası")

    indexable = {page_url(path) for path in {home_path} | term_paths.keys()}
    for path, page in pages.items():
        duplicates = [key for key, count in page.ids.items() if count > 1]
        if duplicates:
            errors.append(f"{path}: yinelenen kimlikler: {', '.join(duplicates)}")
        canonical = page_url(path)
        if path in redirect_paths:
            target_slug = redirect_paths[path]
            target = Path("terim", target_slug, "index.html")
            refresh = [re.fullmatch(r"\s*\d+\s*;\s*url\s*=\s*(.+)", text, re.I) for text in page.refresh]
            if (
                target_slug not in terms or target not in pages or len(refresh) != 1 or not refresh[0]
                or urljoin(canonical, refresh[0][1]) != page_url(target)
                or page.canonicals != [page_url(target)]
                or not any(urljoin(canonical, a.attrs.get("href", "")) == page_url(target)
                           for a in page.root.elements("a"))
                or not any(
                    (m := re.search(r"""window\.location\.replace\(['"]([^'"]+)['"]""", script.text()))
                    and urljoin(canonical, m[1]) == page_url(target) for script in page.scripts
                )
            ):
                errors.append(f"{path}: eski slug yönlendirme hedefi uyuşmuyor veya eksik")
        elif not any(THEME_KEY.search(node.text()) for node in page.scripts):
            errors.append(f"{path}: HTML'de ortak tema anahtarı eksik")

        noindex = "noindex" in re.split(r"[\s,]+", page.meta.get("robots", "").lower())
        if canonical in indexable:
            if page.canonicals != [canonical] or page.meta.get("og:url") != canonical or noindex or page.refresh:
                errors.append(f"{path}: canonical veya indekslenebilirlik ayarı uyuşmuyor")
        elif not noindex:
            errors.append(f"{path}: noindex eksik")

        check_footnotes(path, page, errors)
        try:
            records = jsonld(page)
        except json.JSONDecodeError as error:
            errors.append(f"{path}: geçersiz JSON-LD: {error}")
            continue
        descriptions = [page.meta.get(key, "") for key in ("description", "og:description", "twitter:description")]
        if contains_caption(descriptions, caption_texts):
            errors.append(f"{path}: diyagram altyazısı meta açıklamasına sızmış")
        if contains_caption(json_text_values(records), caption_texts):
            errors.append(f"{path}: diyagram altyazısı JSON-LD verisine sızmış")
        if canonical in indexable and (len(records) != 1 or not isinstance(records[0], dict)):
            errors.append(f"{path}: tek bir JSON-LD nesnesi bekleniyor")
            continue

        if path == home_path:
            term_set = records[0]
            members = term_set.get("hasDefinedTerm", [])
            by_url = {member.get("url"): member for member in members}
            if (
                term_set.get("@type") != "DefinedTermSet" or term_set.get("url") != canonical
                or len(members) != len(terms) or set(by_url) != indexable - {canonical}
            ):
                errors.append(f"{path}: DefinedTermSet eksik veya yinelenen kayıt içeriyor")
            for term_path, term in term_paths.items():
                url = page_url(term_path)
                check_term_ld(path, by_url.get(url, {}), term, url, errors)
            overview = normalize_space(page.root.text())
            if contains_caption((node.text() for node in page.root.elements("main")), caption_texts):
                errors.append(f"{path}: diyagram altyazısı ana sayfa içeriğine sızmış")
            description_text = normalize_space(" ".join(descriptions))
            for term in terms.values():
                for reading in term.get("readingRecommendations", []):
                    if any(normalize_space(reading[key]) in text
                           for key in ("title", "url") for text in (overview, description_text)):
                        errors.append(f"{path}: {term['slug']} okuma önerisi ana sayfaya sızmış")
        elif path in term_paths:
            term = term_paths[path]
            check_term_ld(path, records[0], term, canonical, errors)
            if records[0].get("inDefinedTermSet", {}).get("url") != SITE_URL:
                errors.append(f"{path}: inDefinedTermSet URL uyuşmuyor")
            check_readings(path, page, term, records, errors)
            check_apa(path, page, term, canonical, errors)
            check_term_images(path, page, term, errors)
            check_figure_captions(path, page, term, errors)

    for name in ("app.js", "term.js"):
        if not THEME_KEY.search((dist / name).read_text(encoding="utf-8")):
            errors.append(f"{name}: JS ortak tema anahtarı eksik")
    sitemap = ET.parse(dist / "sitemap.xml")
    urls = [node.text for node in sitemap.findall("s:url/s:loc", SITEMAP_NS)]
    if len(urls) != len(set(urls)) or set(urls) != indexable:
        errors.append("sitemap.xml: canonical URL kümesi uyuşmuyor veya yinelenen URL var")

    count = check_references(dist, pages, errors)
    return errors, (len(terms), len(pages), len(urls), count)


def main():
    parser = argparse.ArgumentParser(description="Derlenmiş Tipografi Sözlüğü sitesini doğrular.")
    parser.add_argument("--dist", type=Path, default=Path("dist"))
    args = parser.parse_args()
    try:
        errors, stats = check_site(args.dist)
    except (OSError, ValueError, KeyError, AttributeError, TypeError, ET.ParseError) as error:
        print(f"SITE ERROR: {error}", file=sys.stderr)
        return 1
    if errors:
        for error in errors:
            print(f"SITE ERROR: {error}", file=sys.stderr)
        return 1
    terms, pages, urls, references = stats
    print(f"SITE OK: {terms} terim, {pages} HTML, {urls} sitemap URL, {references} yerel referans.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
