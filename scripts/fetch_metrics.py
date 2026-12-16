#!/usr/bin/env python3
"""Write site/metrics.json: GitHub stars and citation counts for site/papers.json.

    python3 scripts/fetch_metrics.py [--previous PATH_OR_URL]

Run by the Pages workflow on every deploy and on a daily schedule, so visitors
never call an API themselves. Stars come from the GitHub API (GITHUB_TOKEN from
the environment is used when set); citation counts come from Semantic Scholar,
looked up by arXiv id or by a paper's optional "doi" field.

A count that cannot be fetched falls back to the value in --previous (for
example the metrics.json already deployed), then to the snapshot committed at
site/metrics.json, and is otherwise left out; the site shows nothing for a
missing count. This script never fails the build.
"""
import datetime
import json
import os
import pathlib
import re
import sys
import time
import urllib.error
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA = ROOT / "site" / "papers.json"
OUT = ROOT / "site" / "metrics.json"
AGENT = "dexterous-manipulation-paper-list"


def repo_key(url):
    """'owner/repo' (lower case) for a GitHub repository URL, else None."""
    m = re.match(r"https?://github\.com/([\w.-]+)/([\w.-]+?)(?:\.git)?/?$", url)
    return f"{m.group(1)}/{m.group(2)}".lower() if m else None


def paper_key(paper):
    """'arxiv:<id>' or 'doi:<doi>' (lower case) for a paper, else None."""
    for link in paper.get("links", []):
        m = re.match(r"https?://arxiv\.org/(?:abs|pdf)/(\d{4}\.\d{4,5})", link.get("url", ""))
        if m:
            return "arxiv:" + m.group(1)
    doi = paper.get("doi")
    return "doi:" + doi.lower() if doi else None


def request(url, data=None, headers=None, tries=4, wait=5):
    for attempt in range(tries):
        req = urllib.request.Request(url, data=data, headers={"User-Agent": AGENT, **(headers or {})})
        try:
            with urllib.request.urlopen(req, timeout=30) as response:
                return json.load(response)
        except urllib.error.HTTPError as error:
            if error.code not in (429, 500, 502, 503, 504) or attempt == tries - 1:
                raise
        except (urllib.error.URLError, TimeoutError):
            if attempt == tries - 1:
                raise
        time.sleep(wait * (attempt + 1))


def fetch_stars(repos):
    headers = {"Accept": "application/vnd.github+json"}
    token = os.environ.get("GITHUB_TOKEN")
    if token:
        headers["Authorization"] = "Bearer " + token
    stars = {}
    for repo in repos:
        try:
            stars[repo] = int(request("https://api.github.com/repos/" + repo, headers=headers, tries=2)["stargazers_count"])
        except Exception as error:  # one bad repository must not lose the rest
            print(f"WARNING stars for {repo}: {error}", file=sys.stderr)
    return stars


def fetch_citations(keys):
    if not keys:
        return {}
    ids = [key.replace("arxiv:", "ARXIV:", 1).replace("doi:", "DOI:", 1) for key in keys]
    try:
        rows = request(
            "https://api.semanticscholar.org/graph/v1/paper/batch?fields=citationCount",
            data=json.dumps({"ids": ids}).encode(),
            headers={"Content-Type": "application/json"},
            tries=6,
            wait=15,  # the keyless Semantic Scholar pool is shared and often answers 429
        )
    except Exception as error:
        print(f"WARNING citation counts: {error}", file=sys.stderr)
        return {}
    return {
        key: row["citationCount"]
        for key, row in zip(keys, rows)
        if row and isinstance(row.get("citationCount"), int)
    }


def load_previous(source):
    try:
        if re.match(r"https?://", source):
            return request(source, tries=1)
        return json.loads(pathlib.Path(source).read_text(encoding="utf-8"))
    except Exception as error:
        print(f"NOTE no previous metrics from {source}: {error}", file=sys.stderr)
        return {}


def main():
    args = sys.argv[1:]
    sources = [str(OUT)] + ([args[args.index("--previous") + 1]] if "--previous" in args else [])
    previous = {"stars": {}, "citations": {}}
    for source in sources:  # later sources win
        loaded = load_previous(source)
        for name in previous:
            if isinstance(loaded.get(name), dict):
                previous[name].update(loaded[name])

    papers = [p for c in json.loads(DATA.read_text(encoding="utf-8"))["categories"] for p in c["papers"]]
    repos = sorted({k for p in papers for l in p.get("links", []) if (k := repo_key(l.get("url", "")))})
    keys = sorted({k for p in papers if (k := paper_key(p))})

    result = {"updated": datetime.date.today().isoformat()}
    for name, wanted, fetched in (
        ("stars", repos, fetch_stars(repos)),
        ("citations", keys, fetch_citations(keys)),
    ):
        old = previous[name]
        merged = {k: fetched.get(k, old.get(k)) for k in wanted}
        result[name] = {k: v for k, v in merged.items() if isinstance(v, int)}
        print(f"{name}: {len(fetched)} fetched, {len(result[name]) - len(fetched)} kept from previous, "
              f"{len(wanted) - len(result[name])} unavailable (of {len(wanted)})")

    OUT.write_text(json.dumps(result, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
