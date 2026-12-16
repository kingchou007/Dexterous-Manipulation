#!/usr/bin/env python3
"""Validate site/papers.json, the data file the site renders from.

    python3 scripts/check_papers.py             # structure only
    python3 scripts/check_papers.py --readme    # also compare against README.md (run in CI)

papers.json is one flat list of papers, newest year first. With --readme, every
entry is rendered back into the README format (a bullet plus indented TL;DR,
Insight and Keywords bullets) and the two lists must be identical and in the
same order.

Keywords come from the controlled vocabulary in KEYWORDS below, so the same
idea always uses the same word. To use a new keyword, add it there first.
"""
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA = ROOT / "site" / "papers.json"
README = ROOT / "README.md"
NOTES = (("tldr", "TL;DR"), ("insight", "Insight"))  # papers.json field, README label
KEYWORDS = {
    # task
    "in-hand reorientation", "grasping", "tool use", "bimanual", "handover", "teleoperation",
    # policy input
    "object pose", "depth", "RGB", "point cloud",
    # method
    "teacher-student distillation", "domain randomization", "PBT", "geometric fabrics",
    "human video", "co-training", "object-centric", "multi-agent RL", "keypoints",
    # hardware
    "Allegro", "Kuka-Allegro", "humanoid", "TriFinger",
    # evidence
    "real robot", "simulation only",
}
KEYWORDS_PER_PAPER = (3, 6)


def load_data():
    errors = []
    papers = json.loads(DATA.read_text(encoding="utf-8"))
    if not isinstance(papers, list) or not papers or not all(isinstance(p, dict) for p in papers):
        return [], ["top level must be a non-empty list of papers"]

    for i, paper in enumerate(papers, 1):
        where = f"#{i} {str(paper.get('title', ''))[:40]!r}"
        if not isinstance(paper.get("year"), int):
            errors.append(f"{where}: 'year' must be an integer")
        if not isinstance(paper.get("title"), str) or not paper["title"].strip():
            errors.append(f"{where}: 'title' is required")
        if not isinstance(paper.get("authors", ""), str):
            errors.append(f"{where}: 'authors' must be a string")
        for field, _ in NOTES:
            text = paper.get(field)
            if not isinstance(text, str) or not text.strip() or text != " ".join(text.split()):
                errors.append(f"{where}: '{field}' must be one line of text without extra spaces")
        keywords = paper.get("keywords")
        if not isinstance(keywords, list) or not all(isinstance(k, str) for k in keywords):
            errors.append(f"{where}: 'keywords' must be a list of strings")
            paper["keywords"] = []
        else:
            low, high = KEYWORDS_PER_PAPER
            if not low <= len(keywords) <= high or len(set(keywords)) != len(keywords):
                errors.append(f"{where}: needs {low} to {high} distinct keywords, has {len(keywords)}")
            for keyword in keywords:
                if keyword not in KEYWORDS:
                    errors.append(f"{where}: keyword {keyword!r} is not in the vocabulary (KEYWORDS)")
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

    years = [p.get("year") for p in papers]
    if not errors and years != sorted(years, reverse=True):
        errors.append("papers must be ordered by year, newest first")
    return papers, errors


def as_readme_entry(paper):
    authors = paper.get("authors") or ""
    links = ", ".join(f"[{l['label']}]({l['url']})" for l in paper.get("links", []))
    lines = [f"* ({paper['year']}) {authors + ' ' if authors else ''}{paper['title']}. - {links}"]
    lines += [f"  * **{label}:** {paper[field]}" for field, label in NOTES]
    lines.append(f"  * **Keywords:** {', '.join(paper['keywords'])}")
    return "\n".join(lines)


def readme_entries():
    entries = []
    for line in README.read_text(encoding="utf-8").splitlines():
        if line.startswith("* "):
            entries.append(line.rstrip())
        elif line.startswith("  * ") and entries:
            entries[-1] += "\n" + line.rstrip()
    return entries


def main():
    papers, errors = load_data()

    if "--readme" in sys.argv[1:] and not errors:
        want, got = readme_entries(), [as_readme_entry(p) for p in papers]
        for entry in want:
            if entry not in got:
                errors.append(f"in README but not papers.json:\n{entry}")
        for entry in got:
            if entry not in want:
                errors.append(f"in papers.json but not README:\n{entry}")
        if not errors and want != got:
            errors.append("README and papers.json have the same entries in a different order")
        print(f"README.md: {len(want)} entries")

    print(f"papers.json: {len(papers)} entries")
    for error in errors:
        print(f"ERROR {error}", file=sys.stderr)
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
