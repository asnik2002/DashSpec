"""Assemble the canonical documents locally, never commit generated copies."""
from pathlib import Path

root = Path(__file__).resolve().parents[1]
docs = root / "docs"
parts = [docs / "REQUIREMENTS.md", docs / "MODULES.md", *sorted((docs / "modules").glob("M*.md"))]
if len(parts) != 29:
    raise SystemExit("Expected common requirements, registry and 27 modules")
out = root / "artifacts" / "DashSpec_Requirements_FULL.md"
out.parent.mkdir(exist_ok=True)
out.write_text("\n\n---\n\n".join(p.read_text(encoding="utf-8") for p in parts), encoding="utf-8")
print(out)
