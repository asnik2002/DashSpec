"""Assemble the canonical documents locally, never commit generated copies."""
from pathlib import Path

root = Path(__file__).resolve().parents[1]
docs = root / "docs"
modules = sorted((docs / "modules").glob("M*.md"))
if len(modules) != 27:
    raise SystemExit("Expected 27 module cards")
parts = [docs / "REQUIREMENTS.md", docs / "VISUALIZATION_CATALOG.md", docs / "MODULES.md", *modules]
out = root / "artifacts" / "DashSpec_Requirements_FULL.md"
out.parent.mkdir(exist_ok=True)
out.write_text("\n\n---\n\n".join(p.read_text(encoding="utf-8") for p in parts), encoding="utf-8")
print(out)
