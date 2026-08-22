from __future__ import annotations

import hashlib
import json
import math
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageStat


ROOT = Path(__file__).resolve().parents[3]
REFERENCE_DIR = ROOT / "docs" / "design" / "gate-1x"
OUTPUT_DIR = ROOT / "docs" / "design" / "gate-1d"

GROUPS = {
    "client": [
        "01-client-home-mobile.png",
        "03-client-question-mobile.png",
        "04-client-result-mobile.png",
        "05-client-my-mystery-mobile.png",
        "07-client-home-desktop.png",
        "08-client-result-desktop.png",
    ],
    "studio": [
        "09-studio-overview-1440.png",
        "10-studio-editor-1440.png",
        "11-studio-character-1440.png",
        "12-studio-simulator-1440.png",
        "13-studio-editor-1024.png",
    ],
}


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def compare(reference_path: Path, current_path: Path) -> dict[str, object]:
    with Image.open(reference_path) as reference_source, Image.open(current_path) as current_source:
        reference = reference_source.convert("RGB")
        current = current_source.convert("RGB")
        if reference.size != current.size:
            return {
                "same_dimensions": False,
                "reference_dimensions": list(reference.size),
                "current_dimensions": list(current.size),
                "pixel_exact": False,
            }

        difference = ImageChops.difference(reference, current)
        red, green, blue = difference.split()
        changed_mask = ImageChops.lighter(ImageChops.lighter(red, green), blue)
        histogram = changed_mask.histogram()
        total_pixels = reference.width * reference.height
        changed_pixels = total_pixels - histogram[0]
        means = ImageStat.Stat(difference).mean

        return {
            "same_dimensions": True,
            "reference_dimensions": list(reference.size),
            "current_dimensions": list(current.size),
            "pixel_exact": changed_pixels == 0,
            "changed_pixels": changed_pixels,
            "changed_pixel_ratio": changed_pixels / total_pixels,
            "mean_absolute_channel_delta": sum(means) / len(means),
            "difference_bbox": list(difference.getbbox()) if difference.getbbox() else None,
        }


def thumbnail(path: Path, size: tuple[int, int]) -> Image.Image:
    with Image.open(path) as source:
        image = source.convert("RGB")
    image.thumbnail(size, Image.Resampling.LANCZOS)
    return image


def build_board(group: str, filenames: list[str]) -> None:
    card_width = 570
    card_height = 365
    columns = 2
    rows = math.ceil(len(filenames) / columns)
    board = Image.new("RGB", (card_width * columns, 56 + card_height * rows), "#ece9e3")
    draw = ImageDraw.Draw(board)
    draw.text((20, 18), f"Gate 1D {group.title()} visual regression — Gate 1X reference | current", fill="#111417")

    for index, filename in enumerate(filenames):
        x = (index % columns) * card_width
        y = 56 + (index // columns) * card_height
        draw.rectangle((x + 10, y + 8, x + card_width - 10, y + card_height - 8), fill="#ffffff", outline="#c9c5bd")
        draw.text((x + 24, y + 20), filename, fill="#111417")
        draw.text((x + 24, y + 43), "REFERENCE", fill="#6c665e")
        draw.text((x + 300, y + 43), "CURRENT", fill="#6c665e")

        reference = thumbnail(REFERENCE_DIR / filename, (250, 285))
        current = thumbnail(OUTPUT_DIR / filename, (250, 285))
        reference_x = x + 24 + (250 - reference.width) // 2
        current_x = x + 300 + (250 - current.width) // 2
        image_y = y + 66
        board.paste(reference, (reference_x, image_y))
        board.paste(current, (current_x, image_y))

    board.save(OUTPUT_DIR / f"{group}-visual-regression-overview.png", optimize=True)


def main() -> None:
    metrics: list[dict[str, object]] = []
    for group, filenames in GROUPS.items():
        for filename in filenames:
            reference_path = REFERENCE_DIR / filename
            current_path = OUTPUT_DIR / filename
            result = compare(reference_path, current_path)
            result.update(
                {
                    "surface": group,
                    "file": filename,
                    "reference_sha256": sha256(reference_path),
                    "current_sha256": sha256(current_path),
                }
            )
            metrics.append(result)
        build_board(group, filenames)

    (OUTPUT_DIR / "visual-regression-metrics.json").write_text(
        json.dumps(metrics, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(json.dumps(metrics, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
