#!/usr/bin/env python3
"""Generuje ulubione.plg z plików źródłowych (usr/local/emhttp/plugins/ulubione/*).

Użycie:  python3 tools/build_plg.py            # zapisuje ulubione.plg
         python3 tools/build_plg.py --check    # kod 1, jeśli ulubione.plg jest nieaktualny
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "usr/local/emhttp/plugins/ulubione"
OUT = ROOT / "ulubione.plg"
FILES = [
    "UlubioneGlobal.page",
    "Ulubione.page",
    "include/lib.php",
    "include/api.php",
    "assets/style.css",
    "assets/app.js",
]


def cdata(text: str) -> str:
    # "]]>" w treści musi zostać rozbite na dwie sekcje CDATA
    return "<![CDATA[" + text.replace("]]>", "]]]]><![CDATA[>") + "]]>"


def changes(changelog: str) -> str:
    out = []
    start = changelog.find("\n## ")
    changelog = changelog[start + 1:] if start >= 0 else changelog
    for line in changelog.splitlines():
        m = re.match(r"^##\s+\[?([\w.\-]+)\]?(?:\s*-\s*(.*))?$", line)
        if m:
            out.append(f"###{m.group(1)}")
        elif line.startswith("# ") or line.startswith("Format"):
            continue
        elif line.startswith("### "):
            out.append(line[4:].strip() + ":")
        else:
            out.append(line)
    text = "\n".join(out).strip()
    # CHANGES jest tekstem XML – znaki specjalne muszą być zakodowane
    return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def build() -> str:
    version = (ROOT / "VERSION").read_text().strip()
    blocks = []
    for rel in FILES:
        body = (SRC / rel).read_text(encoding="utf-8").replace("@VERSION@", version)
        blocks.append(
            f'<FILE Name="&emhttp;/{rel}" Mode="0644">\n<INLINE>{cdata(body.rstrip(chr(10)) + chr(10))}</INLINE>\n</FILE>'
        )
    tpl = (ROOT / "tools/ulubione.plg.tpl").read_text(encoding="utf-8")
    log = changes((ROOT / "CHANGELOG.md").read_text(encoding="utf-8"))
    return (
        tpl.replace("@VERSION@", version)
        .replace("@CHANGES@", log)
        .replace("@FILES@", "\n\n".join(blocks))
    )


if __name__ == "__main__":
    result = build()
    if "--check" in sys.argv:
        if not OUT.exists() or OUT.read_text(encoding="utf-8") != result:
            print("ulubione.plg jest nieaktualny – uruchom: python3 tools/build_plg.py")
            sys.exit(1)
        print("ulubione.plg jest aktualny")
    else:
        OUT.write_text(result, encoding="utf-8")
        print(f"Zapisano {OUT.name} ({len(result)} B)")
