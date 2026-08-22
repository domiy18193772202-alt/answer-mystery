"""Remove ImageGen's depicted transparency grid without redrawing any mark.

The source PNGs remain untouched. This script only converts the pale neutral
checkerboard around each generated mark to alpha and normalizes the crop for
placement in the editable OpenPencil brand boards.
"""

from pathlib import Path

from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
ASSET_ROOT = ROOT / "assets" / "logo"

SOURCES = {
    "logo-direction-a-threshold-cut.png": "logo-direction-a-mark.png",
    "logo-direction-b-nested-veil.png": "logo-direction-b-mark.png",
    "logo-direction-c-echo-imprint.png": "logo-direction-c-mark.png",
}


def remove_neutral_grid(source: Path, destination: Path) -> None:
    image = Image.open(source).convert("RGBA")
    pixels = image.load()

    for y in range(image.height):
        for x in range(image.width):
            red, green, blue, _ = pixels[x, y]
            channel_min = min(red, green, blue)
            channel_max = max(red, green, blue)

            # ImageGen rendered the transparency preview as pale neutral tiles.
            # Only those neutral pixels are removed; colored and dark mark
            # pixels are preserved verbatim.
            if channel_min >= 218 and channel_max - channel_min <= 24:
                pixels[x, y] = (red, green, blue, 0)

    alpha = image.getchannel("A")
    bounds = alpha.getbbox()
    if bounds is None:
        raise RuntimeError(f"No foreground remained after cleanup: {source}")

    foreground = image.crop(bounds)
    longest = max(foreground.size)
    padding = max(24, round(longest * 0.08))
    canvas_size = longest + padding * 2
    canvas = Image.new("RGBA", (canvas_size, canvas_size), (0, 0, 0, 0))
    offset = (
        (canvas_size - foreground.width) // 2,
        (canvas_size - foreground.height) // 2,
    )
    canvas.alpha_composite(foreground, offset)
    canvas.save(destination, optimize=True)


for source_name, destination_name in SOURCES.items():
    remove_neutral_grid(ASSET_ROOT / source_name, ASSET_ROOT / destination_name)
    print(destination_name)
