"""Create deterministic panel crops from ImageGen system proof sheets.

No character artwork is redrawn. The crops only make the two cross-world
ImageGen panels independently placeable in the editable OpenPencil source.
"""

from pathlib import Path

from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
ASSET_ROOT = ROOT / "assets" / "character-system"
SOURCE = ASSET_ROOT / "cross-world-athena-tactical-mage.png"

image = Image.open(SOURCE).convert("RGB")
midpoint = image.width // 2

panels = {
    "athena-luminous-relief.png": (0, 0, midpoint, image.height),
    "tactical-mage-luminous-relief.png": (
        midpoint + 1,
        0,
        image.width,
        image.height,
    ),
}

for name, bounds in panels.items():
    image.crop(bounds).save(ASSET_ROOT / name, optimize=True)
    print(name)
