#!/usr/bin/env python3
"""Fail if this static release could expose or contact the old data source."""

from pathlib import Path
import re
from urllib.parse import unquote


root = Path(__file__).resolve().parents[1]
bundles = list(root.glob("_next/static/chunks/pages/_app-*.js"))
assert len(bundles) == 1, "Expected one app bundle"
bundle = bundles[0].read_text()
assert bundle.count("https://fichas-vivus.invalid/api/") == 3
assert "api.sheety.co/" not in bundle, "Live API URL found"
assert "docs.google.com/open?id=" not in bundle, "Document IDs found"
assert '"examples":["' not in bundle, "Sample records found"

html_files = list(root.glob("*.html"))
assert len(html_files) >= 10, "Exported pages missing"
for path in html_files:
    text = path.read_text()
    mock = text.find('src="mock-api.js"')
    runtime = text.find('src="nodered.min.js"')
    assert 0 <= mock < runtime, f"Mock adapter missing or late in {path.name}"
    assert 'href="access/access.css"' in text, f"Access styles missing in {path.name}"
    assert 'src="access/access.js"' in text, f"Access guard missing in {path.name}"
    for uri in re.findall(r'(?:src|href)="([^"]+)"', text):
        if uri.startswith(("http:", "https:", "//", "/", "#", "data:")):
            continue
        assert (root / unquote(uri)).exists(), f"Missing {uri} referenced by {path.name}"

print(f"Release checks passed: {len(html_files)} pages, isolated data, no sample records")
