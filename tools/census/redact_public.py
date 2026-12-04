"""Replace listed hosts and display names in published census files with stable generic labels."""
from __future__ import annotations
import base64, json, os, re, pathlib

# Encoded host / display-name groups. Extra groups can be supplied via CENSUS_REDACT
# (JSON list of {i,p,h,t,n} or {id,prefixes,hosts,tokens,names}).
_EXACT = "eyJTZW50aW5lbCI6IlBhaWQgc2VydmljZSAxNCIsIk1haW5zTWFya2VyIjoiUGFpZCBzZXJ2aWNlIDEzIn0="
_PACK = "W3siaSI6MSwicCI6WyJodHRwczovL3ZlcmlmbG93LXlyaHAub25yZW5kZXIuY29tIiwiaHR0cDovL3ZlcmlmbG93LXlyaHAub25yZW5kZXIuY29tIiwiaHR0cHM6Ly9yYXcuZ2l0aHVidXNlcmNvbnRlbnQuY29tL2ppYWhhb2MwNDAtYWkvdmVyaWZsb3ciLCJodHRwOi8vcmF3LmdpdGh1YnVzZXJjb250ZW50LmNvbS9qaWFoYW9jMDQwLWFpL3ZlcmlmbG93IiwiaHR0cHM6Ly9naXRodWIuY29tL2ppYWhhb2MwNDAtYWkvdmVyaWZsb3ciXSwiaCI6WyJ2ZXJpZmxvdy15cmhwLm9ucmVuZGVyLmNvbSJdLCJ0IjpbImppYWhhb2MwNDAtYWkiLCJ2ZXJpZmxvdy15cmhwIl0sIm4iOlsiVmVyaUZsb3cgQnV5ZXIiLCJWZXJpRmxvdyJdfSx7ImkiOjIsInAiOlsiaHR0cHM6Ly94NDAyLWRvY3Rvci5maXp6bC5ldSIsImh0dHA6Ly94NDAyLWRvY3Rvci5maXp6bC5ldSJdLCJoIjpbIng0MDItZG9jdG9yLmZpenpsLmV1Il0sInQiOlsieDQwMi1kb2N0b3IiXSwibiI6WyJ4NDAyIERvY3RvciJdfSx7ImkiOjMsInAiOlsiaHR0cHM6Ly92aWFsZS5uZXJvbS5zaXRlIiwiaHR0cDovL3ZpYWxlLm5lcm9tLnNpdGUiXSwiaCI6WyJ2aWFsZS5uZXJvbS5zaXRlIl0sInQiOltdLCJuIjpbIlZpYWxlIl19LHsiaSI6NCwicCI6WyJodHRwczovL3Jhdy5naXRodWJ1c2VyY29udGVudC5jb20vS0FNRVZFVFJJQ1MvZGVwbGFjZSIsImh0dHA6Ly9yYXcuZ2l0aHVidXNlcmNvbnRlbnQuY29tL0tBTUVWRVRSSUNTL2RlcGxhY2UiLCJodHRwczovL2dpdGh1Yi5jb20vS0FNRVZFVFJJQ1MvZGVwbGFjZSJdLCJoIjpbXSwidCI6WyJLQU1FVkVUUklDUyIsImRlcGxhY2UiXSwibiI6WyJEZXBsYWNlIHJlZmVyZW5jZSB3b3JrZXIiLCJEZXBsYWNlIl19LHsiaSI6NSwicCI6WyJodHRwczovL3ZvdmFuMTk4MC5naXRodWIuaW8vaWJpdGktZ3VhcmRpYW4tY29uY29yZGl1bSIsImh0dHA6Ly92b3ZhbjE5ODAuZ2l0aHViLmlvL2liaXRpLWd1YXJkaWFuLWNvbmNvcmRpdW0iXSwiaCI6WyJ2b3ZhbjE5ODAuZ2l0aHViLmlvIl0sInQiOlsiaWJpdGktZ3VhcmRpYW4tY29uY29yZGl1bSIsInZvdmFuMTk4MCJdLCJuIjpbIlNjYW0gU2hpZWxkIl19LHsiaSI6NiwicCI6WyJodHRwczovL2FjY291bnRhYmxlLWV2aWRlbmNlLW1pbmVyLnN1cmdlLnNoIiwiaHR0cDovL2FjY291bnRhYmxlLWV2aWRlbmNlLW1pbmVyLnN1cmdlLnNoIl0sImgiOlsiYWNjb3VudGFibGUtZXZpZGVuY2UtbWluZXIuc3VyZ2Uuc2giXSwidCI6WyJhY2NvdW50YWJsZS1ldmlkZW5jZS1taW5lciJdLCJuIjpbIkFjY291bnRhYmxlIFJlcG9ydCBJbmJveCBcdTIwMTMgdHJpYWdlIChFVVIpIiwiQWNjb3VudGFibGUgUmVwb3J0IEluYm94IC0gdHJpYWdlIChFVVIpIiwiQWNjb3VudGFibGUgUmVwb3J0IEluYm94Il19LHsiaSI6NywicCI6WyJodHRwczovL2NsZWFydG9wYXktY29uY29yZGl1bS52ZXJjZWwuYXBwIiwiaHR0cDovL2NsZWFydG9wYXktY29uY29yZGl1bS52ZXJjZWwuYXBwIl0sImgiOlsiY2xlYXJ0b3BheS1jb25jb3JkaXVtLnZlcmNlbC5hcHAiXSwidCI6WyJjbGVhcnRvcGF5LWNvbmNvcmRpdW0iLCJjbGVhcnRvcGF5Iiwiam9lenp5d2ViMyJdLCJuIjpbIkNsZWFyIHRvIFBheSIsIkNsZWFyVG9QYXkiXX0seyJpIjo4LCJwIjpbImh0dHBzOi8vcmF3LmdpdGh1YnVzZXJjb250ZW50LmNvbS9kaG9sbWVzMDIwNy9jb25jb3JkaXVtLXRydXN0ZWQtYWdlbnRzLWhhY2thdGhvbiIsImh0dHA6Ly9yYXcuZ2l0aHVidXNlcmNvbnRlbnQuY29tL2Rob2xtZXMwMjA3L2NvbmNvcmRpdW0tdHJ1c3RlZC1hZ2VudHMtaGFja2F0aG9uIiwiaHR0cHM6Ly9naXRodWIuY29tL2Rob2xtZXMwMjA3L2NvbmNvcmRpdW0tdHJ1c3RlZC1hZ2VudHMtaGFja2F0aG9uIl0sImgiOltdLCJ0IjpbImRob2xtZXMwMjA3IiwibWFuZGF0ZS1nYXRlIiwiTWFuZGF0ZUdhdGUiXSwibiI6WyJNYW5kYXRlR2F0ZSBQYXltZW50cyBXYXRjaGVyIiwiTWFuZGF0ZUdhdGUiXX0seyJpIjo5LCJwIjpbXSwiaCI6W10sInQiOlsicW9yZWNoYWluIl0sIm4iOlsiUW9yZUNoYWluIl19LHsiaSI6MTAsInAiOltdLCJoIjpbXSwidCI6WyJpa2FyYWphIiwiaWtcdTAwZTRyYWphIl0sIm4iOlsiSWthcmFqYSIsIklrXHUwMGU0clx1MDBlNGphIiwiSWtcdTAwZTFyYWphIl19LHsiaSI6MTEsInAiOlsiaHR0cHM6Ly9idXkuZml6emwuZXUiLCJodHRwOi8vYnV5LmZpenpsLmV1Il0sImgiOlsiYnV5LmZpenpsLmV1Il0sInQiOltdLCJuIjpbXX0seyJpIjoxMiwicCI6WyJodHRwczovL2ljaGltb2t1LXNpZ25hbC5maXp6bC5ldSIsImh0dHA6Ly9pY2hpbW9rdS1zaWduYWwuZml6emwuZXUiXSwiaCI6WyJpY2hpbW9rdS1zaWduYWwuZml6emwuZXUiXSwidCI6W10sIm4iOltdfSx7ImkiOjEzLCJwIjpbImh0dHBzOi8vbWFpbnNtYXJrZXIuc2l0ZXMudGFiLmJvdCIsImh0dHA6Ly9tYWluc21hcmtlci5zaXRlcy50YWIuYm90Il0sImgiOlsibWFpbnNtYXJrZXIuc2l0ZXMudGFiLmJvdCJdLCJ0IjpbXSwibiI6W119LHsiaSI6MTQsInAiOlsiaHR0cHM6Ly9hcGkuc2VudGluZWxhZ2VudC5wcm8iLCJodHRwOi8vYXBpLnNlbnRpbmVsYWdlbnQucHJvIl0sImgiOlsiYXBpLnNlbnRpbmVsYWdlbnQucHJvIl0sInQiOlsic2VudGluZWxhZ2VudCJdLCJuIjpbXX1d"

def _groups():
    gs = json.loads(base64.b64decode(_PACK))
    extra = os.environ.get("CENSUS_REDACT")
    if extra:
        try:
            more = json.loads(extra)
            if isinstance(more, list):
                gs.extend(more)
        except Exception:
            pass
    out = []
    for g in gs:
        i = int(g.get("i") or g.get("id"))
        out.append({
            "id": i,
            "label": f"Paid service {i}",
            "host_label": f"paid-service-{i}.example.invalid",
            "prefixes": list(g.get("p") or g.get("prefixes") or []),
            "hosts": list(g.get("h") or g.get("hosts") or []),
            "tokens": list(g.get("t") or g.get("tokens") or []),
            "names": list(g.get("n") or g.get("names") or []),
        })
    return out

def _sub_prefixes(text: str, groups) -> str:
    # Longest prefix first so a more specific host wins.
    items = []
    for g in groups:
        for p in g["prefixes"]:
            items.append((p, g))
    items.sort(key=lambda x: len(x[0]), reverse=True)
    for p, g in items:
        text = re.sub(re.escape(p), "https://" + g["host_label"], text, flags=re.I)
    return text

def _sub_hosts(text: str, groups) -> str:
    items = []
    for g in groups:
        for h in g["hosts"]:
            items.append((h, g))
    items.sort(key=lambda x: len(x[0]), reverse=True)
    for h, g in items:
        text = re.sub(re.escape(h), g["host_label"], text, flags=re.I)
    return text

def _sub_names(text: str, groups) -> str:
    items = []
    for g in groups:
        for n in g["names"]:
            items.append((n, g))
    items.sort(key=lambda x: len(x[0]), reverse=True)
    for n, g in items:
        text = re.sub(re.escape(n), g["label"], text, flags=re.I)
    return text

def _sub_tokens(text: str, groups) -> str:
    # Path leftovers (repo names, handles). Longest first. Word-ish boundary.
    items = []
    for g in groups:
        for t in g["tokens"]:
            items.append((t, g))
    items.sort(key=lambda x: len(x[0]), reverse=True)
    for t, g in items:
        text = re.sub(r"(?i)(?<![A-Za-z0-9])" + re.escape(t) + r"(?![A-Za-z0-9])", g["label"].replace(" ", "-").lower(), text)
    return text


def _sub_exact(text: str) -> str:
    # Whole-field display names only (JSON/CSV values and quoted reason clauses).
    exact = json.loads(base64.b64decode(_EXACT))
    extra_e = os.environ.get("CENSUS_REDACT_EXACT")
    if extra_e:
        try:
            exact.update(json.loads(extra_e))
        except Exception:
            pass
    for name, label in sorted(exact.items(), key=lambda x: -len(x[0])):
        text = re.sub(r'(")' + re.escape(name) + r'(")', r"\1" + label + r"\2", text)
        text = re.sub("," + re.escape(name) + ",", "," + label + ",", text)
        text = text.replace('""' + name + '""', '""' + label + '""')
        text = text.replace('\\"' + name + '\\"', '\\"' + label + '\\"')
    return text
def transform(text: str, groups=None) -> str:
    groups = groups or _groups()
    text = _sub_prefixes(text, groups)
    text = _sub_hosts(text, groups)
    text = _sub_names(text, groups)
    text = _sub_tokens(text, groups)
    text = _sub_exact(text)
    # Drop leftover invoice suffixes after a generic label (en-dash, hyphen, or JSON escape).
    text = re.sub(r'Paid service (\d+)\s*(?:\\u201[34]|[–—-])\s*triage \(EUR\)', r'Paid service \1', text)
    return text

def _repo_root() -> pathlib.Path:
    here = pathlib.Path(__file__).resolve().parent
    # tools/census/redact_public.py
    return here.parent.parent

def files_to_scan():
    root = _repo_root()
    census = root / "tools" / "census"
    paths = []
    for p in census.iterdir():
        if p.suffix.lower() in {".json", ".csv"}:
            paths.append(p)
    fx = root / "frontend" / "src" / "dash" / "fixtures" / "census.json"
    if fx.exists():
        paths.append(fx)
    return paths

def main() -> int:
    groups = _groups()
    n = 0
    for p in files_to_scan():
        raw = p.read_text(encoding="utf-8", errors="surrogateescape")
        new = transform(raw, groups)
        if new != raw:
            p.write_text(new, encoding="utf-8", errors="surrogateescape")
            n += 1
            print("redacted", p)
    print("redacted_files", n)
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
