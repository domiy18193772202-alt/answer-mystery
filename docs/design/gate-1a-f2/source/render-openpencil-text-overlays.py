"""Render editable OpenPencil text nodes onto text-free board exports.

OpenPencil 0.13.2's Node headless renderer cannot currently shape CJK text in
this Windows environment. The .pen and .fig files still contain native text
nodes. This deterministic export shim reads those nodes and draws their exact
content, position, color, alignment, and line height with installed Windows
fonts. It does not create or alter any character or logo artwork.
"""

from __future__ import annotations

import json
import sys
from functools import lru_cache
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


ROOT = Path(__file__).resolve().parents[1]
PEN_FILE = ROOT / "answer-mystery-gate-1a-f2.pen"

BOARD_EXPORTS = [
    ("01 — Character Style A / Result", "01-character-style-a-result.png"),
    ("02 — Character Style B / Result", "02-character-style-b-result.png"),
    ("03 — Character Style C / Result", "03-character-style-c-result.png"),
    ("04 — Character Style A / Share", "04-character-style-a-share.png"),
    ("05 — Character Style B / Share", "05-character-style-b-share.png"),
    ("06 — Character Style C / Share", "06-character-style-c-share.png"),
    ("07 — Character System / Six Roles", "07-character-system-six-roles.png"),
    ("08 — Character System / Cross World", "08-character-system-cross-world.png"),
    ("09 — Result Reveal / Silhouette Candidate", "09-result-reveal-silhouette-candidate.png"),
    ("10 — Share Result / Silhouette Candidate", "10-share-result-silhouette-candidate.png"),
    ("12 — Logo Direction A", "12-logo-direction-a.png"),
    ("13 — Logo Direction B", "13-logo-direction-b.png"),
    ("14 — Logo Direction C", "14-logo-direction-c.png"),
    ("15 — Character System Spec", "15-character-system-spec.png"),
]

INTER_ROOT = Path(
    r"C:\Users\未卜\AppData\Roaming\npm\node_modules\@open-pencil\cli"
    r"\node_modules\@open-pencil\core\assets"
)


def font_path(family: str, weight: int) -> Path:
    if family == "Noto Serif SC":
        return Path(r"C:\Windows\Fonts\simsun.ttc")
    if family == "Noto Sans SC":
        return Path(
            r"C:\Windows\Fonts\msyhbd.ttc"
            if weight >= 600
            else r"C:\Windows\Fonts\msyh.ttc"
        )
    if weight >= 700:
        return INTER_ROOT / "Inter-Bold.ttf"
    if weight >= 600:
        return INTER_ROOT / "Inter-SemiBold.ttf"
    if weight >= 500:
        return INTER_ROOT / "Inter-Medium.ttf"
    return INTER_ROOT / "Inter-Regular.ttf"


@lru_cache(maxsize=128)
def load_font(family: str, weight: int, size: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(str(font_path(family, weight)), max(1, size))


def parse_color(value: object, variables: dict[str, object]) -> tuple[int, int, int, int]:
    if not isinstance(value, str):
        return (25, 26, 23, 255)
    if value.startswith("$"):
        variable = variables.get(value[1:], {})
        if isinstance(variable, dict):
            value = variable.get("value", "#191A17")
    if not isinstance(value, str) or not value.startswith("#"):
        return (25, 26, 23, 255)
    digits = value[1:]
    if len(digits) == 3:
        digits = "".join(character * 2 for character in digits) + "FF"
    elif len(digits) == 6:
        digits += "FF"
    elif len(digits) != 8:
        return (25, 26, 23, 255)
    return tuple(int(digits[index : index + 2], 16) for index in range(0, 8, 2))


def line_width(draw: ImageDraw.ImageDraw, content: str, font: ImageFont.FreeTypeFont, spacing: float) -> float:
    if not content:
        return 0.0
    if spacing == 0:
        return float(draw.textlength(content, font=font))
    return sum(float(draw.textlength(character, font=font)) for character in content) + spacing * (len(content) - 1)


def draw_line(
    draw: ImageDraw.ImageDraw,
    content: str,
    x: float,
    y: float,
    font: ImageFont.FreeTypeFont,
    fill: tuple[int, int, int, int],
    spacing: float,
) -> None:
    if spacing == 0:
        draw.text((x, y), content, font=font, fill=fill, anchor="lt")
        return
    cursor = x
    for character in content:
        draw.text((cursor, y), character, font=font, fill=fill, anchor="lt")
        cursor += float(draw.textlength(character, font=font)) + spacing


def draw_text_node(
    draw: ImageDraw.ImageDraw,
    node: dict[str, object],
    x: float,
    y: float,
    opacity: float,
    variables: dict[str, object],
) -> None:
    content = str(node.get("content", ""))
    if not content:
        return
    family = str(node.get("fontFamily", "Inter"))
    weight = int(node.get("fontWeight", 400))
    size = max(1, round(float(node.get("fontSize", 14))))
    font = load_font(family, weight, size)
    spacing = float(node.get("letterSpacing", 0) or 0)
    line_height = float(node.get("lineHeight", size * 1.2) or size * 1.2)
    width = float(node.get("width", 0) or 0)
    alignment = str(node.get("textAlign", "left")).lower()
    red, green, blue, alpha = parse_color(node.get("fill"), variables)
    fill = (red, green, blue, round(alpha * max(0.0, min(1.0, opacity))))

    for line_index, line in enumerate(content.split("\n")):
        measured = line_width(draw, line, font, spacing)
        line_x = x
        if alignment == "center":
            line_x += (width - measured) / 2
        elif alignment == "right":
            line_x += width - measured
        draw_line(draw, line, line_x, y + line_index * line_height, font, fill, spacing)


def render_board(
    board: dict[str, object],
    base_file: Path,
    output_file: Path,
    variables: dict[str, object],
) -> None:
    image = Image.open(base_file).convert("RGBA")
    overlay = Image.new("RGBA", image.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)

    board_x = float(board.get("x", 0) or 0)
    board_y = float(board.get("y", 0) or 0)

    def visit(
        node: dict[str, object],
        parent_x: float,
        parent_y: float,
        parent_opacity: float,
        parent_visible: bool,
    ) -> None:
        visible = parent_visible and node.get("visible", True) is not False
        if not visible:
            return
        current_x = parent_x + float(node.get("x", 0) or 0)
        current_y = parent_y + float(node.get("y", 0) or 0)
        current_opacity = parent_opacity * float(node.get("opacity", 1) or 0)
        if node.get("type") == "text":
            draw_text_node(draw, node, current_x, current_y, current_opacity, variables)
        for child in node.get("children", []) or []:
            visit(child, current_x, current_y, current_opacity, visible)

    visit(board, -board_x, -board_y, 1.0, True)
    final = Image.alpha_composite(image, overlay).convert("RGB")
    final.save(output_file, optimize=True)


def main() -> None:
    base_dir = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else Path(r"C:\Temp\answer-mystery-f2-openpencil-base")
    output_dir = Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else ROOT
    document = json.loads(PEN_FILE.read_text(encoding="utf-8"))
    variables = document.get("variables", {})
    boards = {board.get("name"): board for board in document.get("children", [])}
    output_dir.mkdir(parents=True, exist_ok=True)

    for board_name, filename in BOARD_EXPORTS:
        board = boards.get(board_name)
        if not isinstance(board, dict):
            raise RuntimeError(f"Missing board in editable source: {board_name}")
        render_board(board, base_dir / filename, output_dir / filename, variables)
        print(filename)


if __name__ == "__main__":
    main()
