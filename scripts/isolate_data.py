#!/usr/bin/env python3
"""Point the legacy export at the browser-local test data adapter."""

from pathlib import Path
import re
import sys


RESOURCES = {
    "planeamentosessoes": "sessoes",
    "fichasdeavaliacao": "avaliacoes",
    "listaDeMarcacoes": "marcacoes",
}
MOCK_ROOT = "https://fichas-vivus.invalid/api/"


def main(export: Path) -> None:
    bundles = list(export.glob("_next/static/chunks/pages/_app-*.js"))
    if len(bundles) != 1:
        raise SystemExit("Expected exactly one exported app bundle")
    bundle = bundles[0]
    text = bundle.read_text()
    for original, replacement in RESOURCES.items():
        pattern = r"https://api\.sheety\.co/[A-Za-z0-9]+/[A-Za-z0-9]+/" + re.escape(original)
        text, count = re.subn(pattern, MOCK_ROOT + replacement, text)
        if count != 1:
            raise SystemExit(f"Expected one live URL for {original}, found {count}")
    if "api.sheety.co" in text:
        raise SystemExit("A live data URL remains in the bundle")
    bundle.write_text(text)
    print("Replaced all three live data URLs with isolated test endpoints")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("Usage: isolate_data.py EXPORT_DIRECTORY")
    main(Path(sys.argv[1]))
