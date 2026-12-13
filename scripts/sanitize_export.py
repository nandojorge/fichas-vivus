#!/usr/bin/env python3
"""Remove sample record values embedded in the exported AppGyver bundle.

Run against an unpacked copy of the original GitHub Pages export before
publishing it. The source project is required for a durable fix.
"""

from pathlib import Path
import sys


def matching_array_end(source: str, opening: int) -> int:
    depth = 1
    quoted = False
    escaped = False
    for index in range(opening + 1, len(source)):
        char = source[index]
        if quoted:
            if escaped:
                escaped = False
            elif char == "\\":
                escaped = True
            elif char == '"':
                quoted = False
        elif char == '"':
            quoted = True
        elif char == "[":
            depth += 1
        elif char == "]":
            depth -= 1
            if depth == 0:
                return index
    raise ValueError("Unclosed examples array")


def main(export: Path) -> None:
    bundles = list(export.glob("_next/static/chunks/pages/_app-*.js"))
    if len(bundles) != 1:
        raise SystemExit("Expected exactly one exported app bundle")
    bundle = bundles[0]
    source = bundle.read_text()
    start = source.find('"dataResources":{"sessoes"')
    end = source.find('"connectorConfigurations":{}', start)
    if start < 0 or end < 0:
        raise SystemExit("Could not locate the exported data resource schemas")

    needle = '"examples":['
    index = start
    edits: list[tuple[int, int]] = []
    while True:
        opening = source.find(needle, index, end)
        if opening < 0:
            break
        array_start = opening + len(needle) - 1
        array_end = matching_array_end(source, array_start)
        edits.append((array_start, array_end + 1))
        index = array_end + 1

    if not edits:
        raise SystemExit("No sample arrays found; check the export before publishing")
    for first, last in reversed(edits):
        source = source[:first] + "[]" + source[last:]
    if "docs.google.com/open?id=" in source:
        raise SystemExit("Document IDs remain in the bundle; do not publish")
    bundle.write_text(source)
    print(f"Removed {len(edits)} sample arrays from {bundle.name}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("Usage: sanitize_export.py EXPORT_DIRECTORY")
    main(Path(sys.argv[1]))
