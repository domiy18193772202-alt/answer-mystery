"""Create the Gate 1B compact-footer share asset from the approved F2 source."""

from __future__ import annotations

import argparse
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser()
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--font", type=Path, required=True)
    return parser.parse_args()


def load_font(path: Path, size: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(str(path), size=size)


def main() -> None:
    args = parse_args()
    image = Image.open(args.source).convert("RGB")
    if image.size != (1080, 1440):
        raise ValueError(f"Expected 1080x1440 source, got {image.size}")

    draw = ImageDraw.Draw(image)
    footer_top = 1138
    draw.rectangle((0, footer_top, 1080, 1440), fill="#10110F")
    draw.line((72, footer_top, 1008, footer_top), fill="#B9985C", width=2)

    eyebrow = load_font(args.font, 22)
    statement = load_font(args.font, 34)
    wordmark = load_font(args.font, 48)
    cta = load_font(args.font, 26)

    draw.text((72, 1190), "分享自 / 三国秘境", font=eyebrow, fill="#B9985C")
    draw.text((72, 1242), "不同世界，正在拼出此刻的你", font=statement, fill="#AAA397")
    draw.text((72, 1330), "答案秘境", font=wordmark, fill="#F4EEE5")

    cta_box = (775, 1210, 1008, 1368)
    draw.rounded_rectangle(cta_box, radius=32, fill="#171814", outline="#B9985C", width=2)
    cta_text = "进入答案秘境"
    bounds = draw.textbbox((0, 0), cta_text, font=cta)
    text_width = bounds[2] - bounds[0]
    text_height = bounds[3] - bounds[1]
    draw.text(
        (
            cta_box[0] + (cta_box[2] - cta_box[0] - text_width) / 2,
            cta_box[1] + (cta_box[3] - cta_box[1] - text_height) / 2 - bounds[1],
        ),
        cta_text,
        font=cta,
        fill="#F4EEE5",
    )

    args.output.parent.mkdir(parents=True, exist_ok=True)
    image.save(args.output, format="PNG", optimize=True)


if __name__ == "__main__":
    main()
