"""Build the Gate 1B F1 browser review package from captured screenshots."""

from __future__ import annotations

import argparse
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageOps


DIRECT_CAPTURES = (
    "01-mobile-result-handoff",
    "02-mobile-collection",
    "03-desktop-collection",
    "04-font-fallback-mobile",
    "05-font-fallback-desktop",
    "06-record-test-case-a",
    "07-record-test-case-b",
)

NAVIGATION_CAPTURES = (
    ("探索", "/", "nav-explore.jpg"),
    ("发现", "/worlds", "nav-discover.jpg"),
    ("图鉴", "/collection", "nav-collection.jpg"),
    ("我的", "/my-mystery", "nav-mine.jpg"),
)

RESPONSIVE_CAPTURES = (
    ("360 × 800", "Small Mobile", "responsive-360.jpg"),
    ("390 × 844", "Mobile", "responsive-390.jpg"),
    ("768 × 1024", "Tablet", "responsive-768.jpg"),
    ("1440 × 900", "Desktop", "responsive-1440.jpg"),
)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser()
    parser.add_argument("--captures", type=Path, required=True)
    parser.add_argument("--design-root", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--font", type=Path, required=True)
    return parser.parse_args()


def font(path: Path, size: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(str(path), size=size)


def place_image(
    board: Image.Image,
    source_path: Path,
    box: tuple[int, int, int, int],
) -> None:
    x, y, width, height = box
    source = Image.open(source_path).convert("RGB")
    fitted = ImageOps.contain(source, (width, height), method=Image.Resampling.LANCZOS)
    board.paste(fitted, (x + (width - fitted.width) // 2, y + (height - fitted.height) // 2))


def convert_direct_captures(captures: Path, output: Path) -> None:
    for name in DIRECT_CAPTURES:
        source = Image.open(captures / f"{name}.jpg").convert("RGB")
        source.save(output / f"{name}.png", format="PNG", optimize=True)


def build_navigation_board(captures: Path, output: Path, font_path: Path) -> None:
    board = Image.new("RGB", (1840, 1900), "#F1ECE3")
    draw = ImageDraw.Draw(board)
    title_font = font(font_path, 58)
    subtitle_font = font(font_path, 27)
    label_font = font(font_path, 32)
    route_font = font(font_path, 22)

    draw.text((80, 54), "答案秘境 · Gate 1B F1 Bottom Navigation", font=title_font, fill="#1B1C19")
    draw.text(
        (82, 130),
        "四个真实路由 · 每页唯一 aria-current=page · 激活线与页面一致",
        font=subtitle_font,
        fill="#A94736",
    )

    for index, (label, route, capture_name) in enumerate(NAVIGATION_CAPTURES):
        column = index % 2
        row = index // 2
        x = 80 + column * 880
        y = 210 + row * 820
        draw.rounded_rectangle(
            (x, y, x + 800, y + 760),
            radius=30,
            fill="#F8F4EC",
            outline="#D7CFC1",
            width=2,
        )
        draw.text((x + 32, y + 26), label, font=label_font, fill="#1B1C19")
        draw.text((x + 32, y + 74), route, font=route_font, fill="#6E685F")
        place_image(board, captures / capture_name, (x + 36, y + 118, 728, 606))

    board.save(output / "08-bottom-nav-review.png", format="PNG", optimize=True)


def build_responsive_board(captures: Path, output: Path, font_path: Path) -> None:
    board = Image.new("RGB", (2600, 1780), "#F1ECE3")
    draw = ImageDraw.Draw(board)
    title_font = font(font_path, 60)
    subtitle_font = font(font_path, 28)
    label_font = font(font_path, 32)
    detail_font = font(font_path, 22)

    draw.text((86, 54), "答案秘境 · Gate 1B F1 Responsive Review", font=title_font, fill="#1B1C19")
    draw.text(
        (88, 134),
        "Identity Collection · 360 / 390 / 768 / 1440 · 同一 Archive 视觉语言",
        font=subtitle_font,
        fill="#A94736",
    )

    panels = (
        (70, 220, 540, 1410),
        (640, 220, 560, 1410),
        (1230, 220, 600, 830),
        (1860, 220, 670, 830),
    )
    for (detail, label, capture_name), panel in zip(RESPONSIVE_CAPTURES, panels, strict=True):
        x, y, width, height = panel
        draw.rounded_rectangle(
            (x, y, x + width, y + height),
            radius=30,
            fill="#F8F4EC",
            outline="#D7CFC1",
            width=2,
        )
        draw.text((x + 28, y + 24), label, font=label_font, fill="#1B1C19")
        draw.text((x + 28, y + 70), detail, font=detail_font, fill="#6E685F")
        place_image(board, captures / capture_name, (x + 28, y + 110, width - 56, height - 140))

    draw.rounded_rectangle((1230, 1090, 2530, 1630), radius=30, fill="#171814")
    draw.text((1280, 1140), "同一图鉴，不是机械拉宽", font=label_font, fill="#F4EEE5")
    notes = (
        "Mobile：身份卡完整进入首屏，底栏保持可达",
        "Tablet：身份主视觉与探索摘要并排，信息密度受控",
        "Desktop：扩大 Luminous Relief 画幅，右侧档案列收束信息",
        "Shared：Archive Surface / Typography / Trait / Bottom Navigation",
    )
    for index, note in enumerate(notes):
        y = 1225 + index * 82
        draw.text((1280, y), f"0{index + 1}", font=detail_font, fill="#B9985C")
        draw.text((1345, y), note, font=detail_font, fill="#AAA397")

    board.save(output / "09-responsive-review.png", format="PNG", optimize=True)


def build_design_qa_board(
    captures: Path,
    design_root: Path,
    output: Path,
    font_path: Path,
) -> None:
    board = Image.new("RGB", (1760, 2080), "#F1ECE3")
    draw = ImageDraw.Draw(board)
    title_font = font(font_path, 56)
    subtitle_font = font(font_path, 25)
    label_font = font(font_path, 29)
    detail_font = font(font_path, 20)

    draw.text((72, 50), "Gate 1B F1 · Same-input Design QA", font=title_font, fill="#1B1C19")
    draw.text(
        (74, 124),
        "Locked references and production captures shown together before handoff",
        font=subtitle_font,
        fill="#6E685F",
    )

    pairs = (
        (
            "01 / Result handoff · same state intent",
            design_root / "gate-1b/04-mobile-result.png",
            captures / "01-mobile-result-handoff.jpg",
            "Approved Result before F1",
            "F1 Result · trace and traits enter first viewport",
        ),
        (
            "02 / Archive visual language · state differs",
            design_root / "gate-1a-f1/05-my-mystery.png",
            captures / "02-mobile-collection.jpg",
            "Approved My Mystery archive language",
            "F1 Collection · minimal new route",
        ),
    )

    for index, (heading, reference, implementation, reference_label, implementation_label) in enumerate(
        pairs
    ):
        top = 190 + index * 920
        draw.rounded_rectangle(
            (48, top, 1712, top + 870),
            radius=30,
            fill="#F8F4EC",
            outline="#D7CFC1",
            width=2,
        )
        draw.text((82, top + 28), heading, font=label_font, fill="#1B1C19")
        draw.text((160, top + 80), reference_label, font=detail_font, fill="#A94736")
        draw.text((1010, top + 80), implementation_label, font=detail_font, fill="#4B6D79")
        place_image(board, reference, (90, top + 120, 690, 710))
        place_image(board, implementation, (930, top + 120, 690, 710))

    board.save(output / "design-qa-comparison.png", format="PNG", optimize=True)


def main() -> None:
    args = parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    convert_direct_captures(args.captures, args.output)
    build_navigation_board(args.captures, args.output, args.font)
    build_responsive_board(args.captures, args.output, args.font)
    build_design_qa_board(args.captures, args.design_root, args.output, args.font)


if __name__ == "__main__":
    main()
