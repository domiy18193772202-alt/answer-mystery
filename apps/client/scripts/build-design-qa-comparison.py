"""Build a same-input reference-versus-prototype board for Gate 1B design QA."""

from __future__ import annotations

import argparse
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageOps


PAIRS = (
    ("Home", "gate-1a-f1/01-home.png", "gate-1b/01-mobile-home.png"),
    ("World", "gate-1a-f1/02-world-entry.png", "gate-1b/02-mobile-world.png"),
    ("Question", "gate-1a-f1/03-question.png", "gate-1b/03-mobile-question.png"),
    (
        "Luminous Relief result",
        "gate-1a-f2/09-result-reveal-silhouette-candidate.png",
        "gate-1b/04-mobile-result.png",
    ),
    ("My Mystery", "gate-1a-f1/05-my-mystery.png", "gate-1b/05-mobile-my-mystery.png"),
)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser()
    parser.add_argument("--design-root", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--font", type=Path, required=True)
    return parser.parse_args()


def load_font(path: Path, size: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(str(path), size=size)


def place_screen(
    board: Image.Image,
    path: Path,
    box: tuple[int, int, int, int],
) -> None:
    x, y, width, height = box
    source = Image.open(path).convert("RGB")
    fitted = ImageOps.contain(source, (width, height), method=Image.Resampling.LANCZOS)
    board.paste(fitted, (x + (width - fitted.width) // 2, y + (height - fitted.height) // 2))


def main() -> None:
    args = parse_args()
    row_height = 960
    board = Image.new("RGB", (1180, 180 + row_height * len(PAIRS)), "#F1ECE3")
    draw = ImageDraw.Draw(board)
    title_font = load_font(args.font, 46)
    label_font = load_font(args.font, 27)
    meta_font = load_font(args.font, 20)

    draw.text((60, 40), "Gate 1B · Design QA Comparison", font=title_font, fill="#1B1C19")
    draw.text(
        (62, 105),
        "Locked reference and production prototype shown in the same input · 390 × 844 target",
        font=meta_font,
        fill="#625E56",
    )

    for index, (label, reference_name, implementation_name) in enumerate(PAIRS):
        top = 160 + index * row_height
        draw.rounded_rectangle(
            (40, top, 1140, top + row_height - 30),
            radius=28,
            fill="#F8F4EC",
            outline="#D7CFC1",
            width=2,
        )
        draw.text((74, top + 28), f"0{index + 1} / {label}", font=label_font, fill="#1B1C19")
        draw.text((170, top + 78), "LOCKED REFERENCE", font=meta_font, fill="#B44837")
        draw.text((755, top + 78), "PRODUCTION PROTOTYPE", font=meta_font, fill="#4C747A")
        place_screen(
            board,
            args.design_root / reference_name,
            (85, top + 120, 440, 760),
        )
        place_screen(
            board,
            args.design_root / implementation_name,
            (655, top + 120, 440, 760),
        )

    args.output.parent.mkdir(parents=True, exist_ok=True)
    board.save(args.output, format="PNG", optimize=True)


if __name__ == "__main__":
    main()
