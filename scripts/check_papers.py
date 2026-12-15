#!/usr/bin/env python3
"""Validate site/papers.json, the data file the site renders from.

    python3 scripts/check_papers.py             # structure only (run in CI)
    python3 scripts/check_papers.py --readme    # also compare against README.md

With --readme, every entry is rendered back into the README bullet format and
the two lists must be identical, category by category and in the same order.
"""
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA = ROOT / "site" / "papers.json"
README = ROOT / "README.md"


def load_data():
    errors = []
    data = json.loads(DATA.read_text(encoding="utf-8"))
    categories = data.get("categories")
    if not isinstance(categories, list) or not categories:
        return [], ["top level must be {\"categories\": [...]} with at least one category"]

    seen = set()
    for category in categories:
        name = category.get("name")
        if not isinstance(name, str) or not name.strip():
            errors.append(f"category without a name: {category!r:.80}")
            continue
        if name in seen:
            errors.append(f"duplicate category: {name}")
        seen.add(name)
        papers = category.get("papers")
        if not isinstance(papers, list):
            errors.append(f"{name}: 'papers' must be a list")
            category["papers"] = []
            continue
        for i, paper in enumerate(papers, 1):
            where = f"{name} #{i}"
            if not isinstance(paper.get("year"), int):
                errors.append(f"{where}: 'year' must be an integer")
            if not isinstance(paper.get("title"), str) or not paper["title"].strip():
                errors.append(f"{where}: 'title' is required")
            if not isinstance(paper.get("authors", ""), str):
                errors.append(f"{where}: 'authors' must be a string")
            links = paper.get("links", [])
            if not isinstance(links, list):
                errors.append(f"{where}: 'links' must be a list")
                paper["links"] = []
                continue
            for link in links:
                label, url = link.get("label"), link.get("url")
                if not isinstance(label, str) or not label.strip():
                    errors.append(f"{where}: link without a label")
                if not isinstance(url, str) or not re.match(r"https?://\S+$", url):
                    errors.append(f"{where}: link url must be http(s): {url!r}")
    return categories, errors


def as_readme_line(paper):
    authors = paper.get("authors") or ""
    links = ", ".join(f"[{l['label']}]({l['url']})" for l in paper.get("links", []))
    return f"* ({paper['year']}) {authors + ' ' if authors else ''}{paper['title']}. - {links}"


def readme_entries():
    entries, current = {}, None
    for line in README.read_text(encoding="utf-8").splitlines():
        if line.startswith("## "):
            current = line[3:].strip()
        elif line.startswith("* ") and current:
            entries.setdefault(current, []).append(line.rstrip())
    return entries


def main():
    categories, errors = load_data()
    count = sum(len(c.get("papers", [])) for c in categories)

    if "--readme" in sys.argv[1:] and not errors:
        expected = readme_entries()
        actual = {c["name"]: [as_readme_line(p) for p in c["papers"]] for c in categories}
        if list(expected) != list(actual):
            errors.append(f"categories differ: README {list(expected)} vs papers.json {list(actual)}")
        for name in expected:
            want, got = expected[name], actual.get(name, [])
            for line in want:
                if line not in got:
                    errors.append(f"{name}: in README but not papers.json: {line}")
            for line in got:
                if line not in want:
                    errors.append(f"{name}: in papers.json but not README: {line}")
            if not errors and want != got:
                errors.append(f"{name}: same entries, different order")
        print(f"README.md: {sum(len(v) for v in expected.values())} entries in {len(expected)} categories")

    print(f"papers.json: {count} entries in {len(categories)} categories")
    for error in errors:
        print(f"ERROR {error}", file=sys.stderr)
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
