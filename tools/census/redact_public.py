"""Replace listed hosts and display names in published census files with stable generic labels."""
from __future__ import annotations
import base64, json, os, re, pathlib

# Encoded host / display-name groups. Extra groups can be supplied via CENSUS_REDACT
# (JSON list of {i,p,h,t,n} or {id,prefixes,hosts,tokens,names}).
_EXACT = "eyJTZW50aW5lbCI6IlBhaWQgc2VydmljZSAxNCIsIk1haW5zTWFya2VyIjoiUGFpZCBzZXJ2aWNlIDEzIiwiU3R1YmJvcm4iOiJQYWlkIHNlcnZpY2UgMjIiLCJWb3VjaCI6IlBhaWQgc2VydmljZSAyMyIsIlJpemEiOiJQYWlkIHNlcnZpY2UgMjAifQ=="
_PACK = "W3siaSI6MSwicCI6WyJodHRwczovL3ZlcmlmbG93LXlyaHAub25yZW5kZXIuY29tIiwiaHR0cDovL3ZlcmlmbG93LXlyaHAub25yZW5kZXIuY29tIiwiaHR0cHM6Ly9yYXcuZ2l0aHVidXNlcmNvbnRlbnQuY29tL2ppYWhhb2MwNDAtYWkvdmVyaWZsb3ciLCJodHRwOi8vcmF3LmdpdGh1YnVzZXJjb250ZW50LmNvbS9qaWFoYW9jMDQwLWFpL3ZlcmlmbG93IiwiaHR0cHM6Ly9naXRodWIuY29tL2ppYWhhb2MwNDAtYWkvdmVyaWZsb3ciXSwiaCI6WyJ2ZXJpZmxvdy15cmhwLm9ucmVuZGVyLmNvbSJdLCJ0IjpbImppYWhhb2MwNDAtYWkiLCJ2ZXJpZmxvdy15cmhwIl0sIm4iOlsiVmVyaUZsb3cgQnV5ZXIiLCJWZXJpRmxvdyJdfSx7ImkiOjIsInAiOlsiaHR0cHM6Ly94NDAyLWRvY3Rvci5maXp6bC5ldSIsImh0dHA6Ly94NDAyLWRvY3Rvci5maXp6bC5ldSJdLCJoIjpbIng0MDItZG9jdG9yLmZpenpsLmV1Il0sInQiOlsieDQwMi1kb2N0b3IiXSwibiI6WyJ4NDAyIERvY3RvciJdfSx7ImkiOjMsInAiOlsiaHR0cHM6Ly92aWFsZS5uZXJvbS5zaXRlIiwiaHR0cDovL3ZpYWxlLm5lcm9tLnNpdGUiXSwiaCI6WyJ2aWFsZS5uZXJvbS5zaXRlIl0sInQiOltdLCJuIjpbIlZpYWxlIl19LHsiaSI6NCwicCI6WyJodHRwczovL3Jhdy5naXRodWJ1c2VyY29udGVudC5jb20vS0FNRVZFVFJJQ1MvZGVwbGFjZSIsImh0dHA6Ly9yYXcuZ2l0aHVidXNlcmNvbnRlbnQuY29tL0tBTUVWRVRSSUNTL2RlcGxhY2UiLCJodHRwczovL2dpdGh1Yi5jb20vS0FNRVZFVFJJQ1MvZGVwbGFjZSJdLCJoIjpbXSwidCI6WyJLQU1FVkVUUklDUyIsImRlcGxhY2UiXSwibiI6WyJEZXBsYWNlIHJlZmVyZW5jZSB3b3JrZXIiLCJEZXBsYWNlIl19LHsiaSI6NSwicCI6WyJodHRwczovL3ZvdmFuMTk4MC5naXRodWIuaW8vaWJpdGktZ3VhcmRpYW4tY29uY29yZGl1bSIsImh0dHA6Ly92b3ZhbjE5ODAuZ2l0aHViLmlvL2liaXRpLWd1YXJkaWFuLWNvbmNvcmRpdW0iXSwiaCI6WyJ2b3ZhbjE5ODAuZ2l0aHViLmlvIl0sInQiOlsiaWJpdGktZ3VhcmRpYW4tY29uY29yZGl1bSIsInZvdmFuMTk4MCJdLCJuIjpbIlNjYW0gU2hpZWxkIl19LHsiaSI6NiwicCI6WyJodHRwczovL2FjY291bnRhYmxlLWV2aWRlbmNlLW1pbmVyLnN1cmdlLnNoIiwiaHR0cDovL2FjY291bnRhYmxlLWV2aWRlbmNlLW1pbmVyLnN1cmdlLnNoIl0sImgiOlsiYWNjb3VudGFibGUtZXZpZGVuY2UtbWluZXIuc3VyZ2Uuc2giXSwidCI6WyJhY2NvdW50YWJsZS1ldmlkZW5jZS1taW5lciJdLCJuIjpbIkFjY291bnRhYmxlIFJlcG9ydCBJbmJveCDigJMgdHJpYWdlIChFVVIpIiwiQWNjb3VudGFibGUgUmVwb3J0IEluYm94IC0gdHJpYWdlIChFVVIpIiwiQWNjb3VudGFibGUgUmVwb3J0IEluYm94Il19LHsiaSI6NywicCI6WyJodHRwczovL2NsZWFydG9wYXktY29uY29yZGl1bS52ZXJjZWwuYXBwIiwiaHR0cDovL2NsZWFydG9wYXktY29uY29yZGl1bS52ZXJjZWwuYXBwIl0sImgiOlsiY2xlYXJ0b3BheS1jb25jb3JkaXVtLnZlcmNlbC5hcHAiXSwidCI6WyJjbGVhcnRvcGF5LWNvbmNvcmRpdW0iLCJjbGVhcnRvcGF5Iiwiam9lenp5d2ViMyJdLCJuIjpbIkNsZWFyIHRvIFBheSIsIkNsZWFyVG9QYXkiXX0seyJpIjo4LCJwIjpbImh0dHBzOi8vcmF3LmdpdGh1YnVzZXJjb250ZW50LmNvbS9kaG9sbWVzMDIwNy9jb25jb3JkaXVtLXRydXN0ZWQtYWdlbnRzLWhhY2thdGhvbiIsImh0dHA6Ly9yYXcuZ2l0aHVidXNlcmNvbnRlbnQuY29tL2Rob2xtZXMwMjA3L2NvbmNvcmRpdW0tdHJ1c3RlZC1hZ2VudHMtaGFja2F0aG9uIiwiaHR0cHM6Ly9naXRodWIuY29tL2Rob2xtZXMwMjA3L2NvbmNvcmRpdW0tdHJ1c3RlZC1hZ2VudHMtaGFja2F0aG9uIl0sImgiOltdLCJ0IjpbImRob2xtZXMwMjA3IiwibWFuZGF0ZS1nYXRlIiwiTWFuZGF0ZUdhdGUiXSwibiI6WyJNYW5kYXRlR2F0ZSBQYXltZW50cyBXYXRjaGVyIiwiTWFuZGF0ZUdhdGUiXX0seyJpIjo5LCJwIjpbXSwiaCI6W10sInQiOlsicW9yZWNoYWluIl0sIm4iOlsiUW9yZUNoYWluIl19LHsiaSI6MTAsInAiOltdLCJoIjpbXSwidCI6WyJpa2FyYWphIiwiaWvDpHJhamEiXSwibiI6WyJJa2FyYWphIiwiSWvDpHLDpGphIiwiSWvDoXJhamEiXX0seyJpIjoxMSwicCI6WyJodHRwczovL2J1eS5maXp6bC5ldSIsImh0dHA6Ly9idXkuZml6emwuZXUiXSwiaCI6WyJidXkuZml6emwuZXUiXSwidCI6W10sIm4iOltdfSx7ImkiOjEyLCJwIjpbImh0dHBzOi8vaWNoaW1va3Utc2lnbmFsLmZpenpsLmV1IiwiaHR0cDovL2ljaGltb2t1LXNpZ25hbC5maXp6bC5ldSJdLCJoIjpbImljaGltb2t1LXNpZ25hbC5maXp6bC5ldSJdLCJ0IjpbXSwibiI6W119LHsiaSI6MTMsInAiOlsiaHR0cHM6Ly9tYWluc21hcmtlci5zaXRlcy50YWIuYm90IiwiaHR0cDovL21haW5zbWFya2VyLnNpdGVzLnRhYi5ib3QiXSwiaCI6WyJtYWluc21hcmtlci5zaXRlcy50YWIuYm90Il0sInQiOltdLCJuIjpbXX0seyJpIjoxNCwicCI6WyJodHRwczovL2FwaS5zZW50aW5lbGFnZW50LnBybyIsImh0dHA6Ly9hcGkuc2VudGluZWxhZ2VudC5wcm8iXSwiaCI6WyJhcGkuc2VudGluZWxhZ2VudC5wcm8iXSwidCI6WyJzZW50aW5lbGFnZW50Il0sIm4iOltdfSx7ImkiOjE1LCJwIjpbImh0dHBzOi8vcWhhbmRzLnZlcmNlbC5hcHAiLCJodHRwOi8vcWhhbmRzLnZlcmNlbC5hcHAiLCJodHRwczovL3FoYW5kcy1hcGkub25yZW5kZXIuY29tIiwiaHR0cDovL3FoYW5kcy1hcGkub25yZW5kZXIuY29tIl0sImgiOlsicWhhbmRzLnZlcmNlbC5hcHAiLCJxaGFuZHMtYXBpLm9ucmVuZGVyLmNvbSJdLCJ0IjpbInFoYW5kcyJdLCJuIjpbIlFIYW5kcyByZWZlcmVuY2Ugd29ya2VyLWFnZW50IChURUFNKSIsIlFIYW5kcyJdfSx7ImkiOjE2LCJwIjpbImh0dHBzOi8vY2l0ZWZsb3dhaS54eXoiLCJodHRwOi8vY2l0ZWZsb3dhaS54eXoiXSwiaCI6WyJjaXRlZmxvd2FpLnh5eiJdLCJ0IjpbImNpdGVmbG93YWkiXSwibiI6WyJDaXRlRmxvdyJdfSx7ImkiOjE3LCJwIjpbImh0dHBzOi8vdmVyaWZpZWRhbnN3ZXJzLWdhdGV3YXkub25yZW5kZXIuY29tIiwiaHR0cDovL3ZlcmlmaWVkYW5zd2Vycy1nYXRld2F5Lm9ucmVuZGVyLmNvbSJdLCJoIjpbInZlcmlmaWVkYW5zd2Vycy1nYXRld2F5Lm9ucmVuZGVyLmNvbSJdLCJ0IjpbInZlcmlmaWVkYW5zd2VycyJdLCJuIjpbIlZlcmlmaWVkQW5zd2VycyJdfSx7ImkiOjE4LCJwIjpbImh0dHBzOi8vcmF3LmdpdGh1YnVzZXJjb250ZW50LmNvbS9kZW1vbmNoYW50L2NvdW50ZXJjaGVjayIsImh0dHBzOi8vZ2l0aHViLmNvbS9kZW1vbmNoYW50L2NvdW50ZXJjaGVjayIsImh0dHBzOi8vY291bnRlcmNoZWNrLXNlbGxlci0xMTQ2Lm9ucmVuZGVyLmNvbSJdLCJoIjpbImNvdW50ZXJjaGVjay1zZWxsZXItMTE0Ni5vbnJlbmRlci5jb20iXSwidCI6WyJkZW1vbmNoYW50IiwiY291bnRlcmNoZWNrIl0sIm4iOlsiQ291bnRlcmNoZWNrIFRlc3QgU2VsbGVyIDExNDYiLCJDb3VudGVyY2hlY2sgQnV5ZXIgR2F0ZSIsIkNvdW50ZXJjaGVjayJdfSx7ImkiOjE5LCJwIjpbImh0dHBzOi8vbWFyZ2FyaW54MjAwMC5naXRodWIuaW8vc2V0dGxlc2FmZS1zZW50aW5lbCJdLCJoIjpbIm1hcmdhcmlueDIwMDAuZ2l0aHViLmlvIl0sInQiOlsibWFyZ2FyaW54MjAwMCIsInNldHRsZXNhZmUtc2VudGluZWwiLCJzZXR0bGVzYWZlIl0sIm4iOlsiU2V0dGxlU2FmZSBTZW50aW5lbCJdfSx7ImkiOjIwLCJwIjpbImh0dHBzOi8vbmlpZ2FraXJpemEuZ2l0aHViLmlvL2F1dG9ub21vdXMtbGlzdGluZ3MtZGVzayIsImh0dHBzOi8vZ2l0aHViLmNvbS9uaWlnYWtpcml6YS9hdXRvbm9tb3VzLWxpc3RpbmdzLWRlc2siLCJodHRwczovL2FjY291bnRhYmxlLWxpc3RpbmdzLWRlc2stcHJvZHVjdGlvbi51cC5yYWlsd2F5LmFwcCJdLCJoIjpbImFjY291bnRhYmxlLWxpc3RpbmdzLWRlc2stcHJvZHVjdGlvbi51cC5yYWlsd2F5LmFwcCIsIm5paWdha2lyaXphLmdpdGh1Yi5pbyJdLCJ0IjpbIm5paWdha2lyaXphIl0sIm4iOlsiQWNjb3VudGFibGUgTGlzdGluZ3MgRGVzayJdfSx7ImkiOjIxLCJwIjpbImh0dHBzOi8vcmF3LmdpdGh1YnVzZXJjb250ZW50LmNvbS9kb25namlheXU2NS1jb2Rlci9hZ2VudHNldHRsZS1jb25jb3JkaXVtIiwiaHR0cHM6Ly9naXRodWIuY29tL2RvbmdqaWF5dTY1LWNvZGVyIl0sImgiOltdLCJ0IjpbImRvbmdqaWF5dTY1LWNvZGVyIiwiYWdlbnRzZXR0bGUtY29uY29yZGl1bSIsImFnZW50c2V0dGxlIl0sIm4iOlsiQWdlbnRTZXR0bGUgQnV5ZXIgQWdlbnQiLCJBZ2VudFNldHRsZSBTZWxsZXIgQWdlbnQiLCJBZ2VudFNldHRsZS1Db25jb3JkaXVtIiwiQWdlbnRTZXR0bGUiXX0seyJpIjoyMiwicCI6WyJodHRwczovL3N0dWJib3JuLXJheXllci52ZXJjZWwuYXBwIl0sImgiOlsic3R1YmJvcm4tcmF5eWVyLnZlcmNlbC5hcHAiXSwidCI6WyJzdHViYm9ybi1yYXl5ZXIiLCJib3hvZmZpY2UtYWdlbnQiXSwibiI6WyJTdHViYm9ybiBCb3ggT2ZmaWNlIEFwUyIsIlN0dWJib3JuIEJveCBPZmZpY2UiXX0seyJpIjoyMywicCI6WyJodHRwczovL3ZvdWNoLm1kbG9nbGFicy5vcmciXSwiaCI6WyJ2b3VjaC5tZGxvZ2xhYnMub3JnIl0sInQiOlsibWRsb2dsYWJzIiwidm91Y2giXSwibiI6W119LHsiaSI6MjQsInAiOlsiaHR0cHM6Ly93ZWF0aGVyLmN5YmVyd2FyZXguY29tIl0sImgiOlsid2VhdGhlci5jeWJlcndhcmV4LmNvbSJdLCJ0IjpbImN5YmVyd2FyZXgiXSwibiI6W119XQ=="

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
_B64 = re.compile(r"(?<![A-Za-z0-9+/=_-])[A-Za-z0-9+/_-]{40,}={0,2}")

def _sub_base64_json(text: str, groups) -> str:
    # x402 payment-required headers are base64 JSON; redact names/hosts inside and re-encode.
    def fix(m):
        tok = m.group(0)
        urlsafe = "-" in tok or "_" in tok
        try:
            raw = base64.urlsafe_b64decode(tok + "=" * (-len(tok) % 4)) if urlsafe else base64.b64decode(tok + "=" * (-len(tok) % 4))
            dec = raw.decode("utf-8")
        except Exception:
            return tok
        if not dec.lstrip().startswith(("{", "[")):
            return tok
        new = _sub_prefixes(dec, groups)
        new = _sub_hosts(new, groups)
        new = _sub_names(new, groups)
        new = _sub_tokens(new, groups)
        if new == dec:
            return tok
        out = (base64.urlsafe_b64encode if urlsafe else base64.b64encode)(new.encode("utf-8")).decode()
        return out if tok.endswith("=") else out.rstrip("=")
    return _B64.sub(fix, text)


def transform(text: str, groups=None) -> str:
    groups = groups or _groups()
    text = _sub_prefixes(text, groups)
    text = _sub_hosts(text, groups)
    text = _sub_names(text, groups)
    text = _sub_tokens(text, groups)
    text = _sub_exact(text)
    text = _sub_base64_json(text, groups)
    # A display-name label inside a URL path must not carry spaces.
    text = re.sub(r"https?://(?:[^\s\"',]| (?=(?:service[ -])?\d))+(?=[\s\"',]|$)", lambda m: m.group(0).replace("Paid service ", "paid-service-"), text)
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
