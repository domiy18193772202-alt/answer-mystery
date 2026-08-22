"""Compose the four required responsive browser captures into one review board."""

from __future__ import annotations

import argparse
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageOps


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser()
    parser.add_argument("--mobile-small", type=Path, required=True)
    parser.add_argument("--mobile", type=Path, required=True)
    parser.add_argument("--tablet", type=Path, required=True)
    parser.add_argument("--desktop", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--font", type=Path, required=True)
    return parser.parse_args()


def font(path: Path, size: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(str(path), size=size)


def place_capture(
    board: Image.Image,
    capture_path: Path,
    box: tuple[int, int, int, int],
    label: str,
    detail: str,
    label_font: ImageFont.FreeTypeFont,
    detail_font: ImageFont.FreeTypeFont,
) -> None:
    draw = ImageDraw.Draw(board)
    x, y, width, height = box
    draw.rounded_rectangle(
        (x, y, x + width, y + height),
        radius=32,
        fill="#F8F4EC",
        outline="#D7CFC1",
        width=2,
    )
    draw.text((x + 28, y + 24), label, font=label_font, fill="#1B1C19")
    draw.text((x + 28, y + 72), detail, font=detail_font, fill="#6E685F")

    content_box = (width - 56, height - 138)
    capture = Image.open(capture_path).convert("RGB")
    fitted = ImageOps.contain(capture, content_box, method=Image.Resampling.LANCZOS)
    paste_x = x + (width - fitted.width) // 2
    paste_y = y + 112 + (content_box[1] - fitted.height) // 2
    board.paste(fitted, (paste_x, paste_y))


def main() -> None:
    args = parse_args()
    board = Image.new("RGB", (2600, 1700), "#F1ECE3")
    draw = ImageDraw.Draw(board)
    title_font = font(args.font, 62)
    subtitle_font = font(args.font, 28)
    label_font = font(args.font, 34)
    detail_font = font(args.font, 22)

    draw.text((90, 62), "答案秘境 · Gate 1B Responsive Review", font=title_font, fill="#1B1C19")
    draw.text(
        (92, 142),
        "同一 Client Core · 真实浏览器视口 · 360 / 390 / 768 / 1440",
        font=subtitle_font,
        fill="#A94736",
    )

    place_capture(
        board,
        args.mobile_small,
        (90, 220, 540, 1380),
        "Small Mobile",
        "360 × 800 · 单列 · 全宽触控",
        label_font,
        detail_font,
    )
    place_capture(
        board,
        args.mobile,
        (665, 220, 560, 1380),
        "Mobile",
        "390 × 844 · 4-column rhythm",
        label_font,
        detail_font,
    )
    place_capture(
        board,
        args.tablet,
        (1260, 220, 600, 780),
        "Tablet",
        "768 × 1024 · 双上下文卡",
        label_font,
        detail_font,
    )
    place_capture(
        board,
        args.desktop,
        (1895, 220, 615, 780),
        "Desktop",
        "1440 × 900 · 非对称编辑双栏",
        label_font,
        detail_font,
    )

    draw.rounded_rectangle((1260, 1040, 2510, 1600), radius=32, fill="#171814")
    draw.text((1310, 1095), "同一产品，不是横向拉宽", font=label_font, fill="#F4EEE5")
    notes = [
        "Mobile：世界门庭优先，档案与下一世界纵向展开",
        "Tablet：保持世界主视觉，阶段信息并排出现",
        "Desktop：扩大世界画幅，用受控非对称双栏补充上下文",
        "Shared：Wordmark / Token / CTA / WorldCard / Bottom Navigation",
    ]
    for index, note in enumerate(notes):
        y = 1180 + index * 82
        draw.text((1310, y), f"0{index + 1}", font=detail_font, fill="#B9985C")
        draw.text((1375, y), note, font=detail_font, fill="#AAA397")

    args.output.parent.mkdir(parents=True, exist_ok=True)
    board.save(args.output, format="PNG", optimize=True)


if __name__ == "__main__":
    main()
