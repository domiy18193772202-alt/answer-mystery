"""Build same-viewport Gate 1X Before / After visual review boards."""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageOps


ROOT = Path(__file__).resolve().parent
BEFORE = ROOT / "before"
AFTER = ROOT / "after"
OUTPUT = ROOT / "comparisons"
FONT_PATH = Path("C:/Windows/Fonts/msyh.ttc")
FONT_BOLD_PATH = Path("C:/Windows/Fonts/msyhbd.ttc")

PAIRS = (
    {
        "slug": "client-home",
        "title": "Client / Home",
        "viewport": "390 × 844",
        "before": BEFORE / "client-home-mobile.png",
        "after": ROOT / "01-client-home-mobile.png",
        "crop": (375, 812),
        "review": "Portal hierarchy · progress presence · fewer card containers",
    },
    {
        "slug": "client-result",
        "title": "Client / Result",
        "viewport": "390 × 844",
        "before": BEFORE / "client-result-mobile.png",
        "after": ROOT / "04-client-result-mobile.png",
        "crop": (375, 812),
        "review": "Identity-to-why narrative · chapter rhythm · visible information advance",
    },
    {
        "slug": "client-my-mystery",
        "title": "Client / My Mystery",
        "viewport": "390 × 844",
        "before": BEFORE / "client-my-mystery-mobile.png",
        "after": ROOT / "05-client-my-mystery-mobile.png",
        "crop": (375, 812),
        "review": "Multi-world composition · archive completeness · reduced dashboard feel",
    },
    {
        "slug": "studio-editor",
        "title": "Studio / Test Editor",
        "viewport": "1280 × 720",
        "before": BEFORE / "studio-editor-1440.png",
        "after": AFTER / "studio-editor-1280.png",
        "crop": (1265, 711),
        "review": "Joined Structure | Canvas | Inspector · preview as visual focus",
    },
    {
        "slug": "studio-character",
        "title": "Studio / Character Model",
        "viewport": "1280 × 720",
        "before": BEFORE / "studio-character-1440.png",
        "after": AFTER / "studio-character-1280.png",
        "crop": (1265, 711),
        "review": "Eight cards to one vector matrix · High / Low / Model Health summary",
    },
    {
        "slug": "studio-simulator",
        "title": "Studio / Simulator",
        "viewport": "1280 × 720",
        "before": BEFORE / "studio-simulator-1440.png",
        "after": AFTER / "studio-simulator-1280.png",
        "crop": (1265, 711),
        "review": "Reference range · warning markers · linked Inspection Log",
    },
)


def font(size: int, *, bold: bool = False) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(str(FONT_BOLD_PATH if bold else FONT_PATH), size=size)


def crop_viewport(path: Path, width: int, height: int) -> Image.Image:
    source = Image.open(path).convert("RGB")
    if source.width < width or source.height < height:
        raise ValueError(f"{path} is smaller than the required {width} × {height} crop")
    return source.crop((0, 0, width, height))


def fit(image: Image.Image, box: tuple[int, int]) -> Image.Image:
    return ImageOps.contain(image, box, method=Image.Resampling.LANCZOS)


def build_pair(pair: dict[str, object]) -> Path:
    crop_width, crop_height = pair["crop"]  # type: ignore[misc]
    before = crop_viewport(pair["before"], crop_width, crop_height)  # type: ignore[arg-type]
    after = crop_viewport(pair["after"], crop_width, crop_height)  # type: ignore[arg-type]

    if crop_width < 600:
        target = (375, 812)
    else:
        target = (632, 356)

    before = fit(before, target)
    after = fit(after, target)
    gutter = 48
    outer = 56
    header = 178
    label = 46
    content_height = max(before.height, after.height)
    board_width = outer * 2 + before.width + after.width + gutter
    board_height = header + label + content_height + outer
    board = Image.new("RGB", (board_width, board_height), "#F1ECE3")
    draw = ImageDraw.Draw(board)

    draw.text((outer, 30), str(pair["title"]), font=font(36, bold=True), fill="#171814")
    draw.text(
        (outer, 82),
        f"SAME VIEWPORT · {pair['viewport']}",
        font=font(18, bold=True),
        fill="#A94736",
    )
    draw.text((outer, 116), str(pair["review"]), font=font(17), fill="#625E56")

    left_x = outer
    right_x = outer + before.width + gutter
    top = header + label
    draw.text((left_x, header), "BEFORE", font=font(18, bold=True), fill="#6E685F")
    draw.text((right_x, header), "AFTER", font=font(18, bold=True), fill="#2E5B56")
    board.paste(before, (left_x, top))
    board.paste(after, (right_x, top))

    output = OUTPUT / f"{pair['slug']}-before-after.png"
    board.save(output, format="PNG", optimize=True)
    return output


def build_overview(paths: list[Path], name: str, title: str) -> None:
    thumbnails: list[Image.Image] = []
    for path in paths:
        source = Image.open(path).convert("RGB")
        thumbnails.append(fit(source, (1180, 760)))

    outer = 64
    gap = 46
    header = 128
    board_width = 1180 + outer * 2
    board_height = header + outer + sum(image.height for image in thumbnails) + gap * (len(thumbnails) - 1)
    board = Image.new("RGB", (board_width, board_height), "#E9E4DA")
    draw = ImageDraw.Draw(board)
    draw.text((outer, 36), title, font=font(42, bold=True), fill="#171814")

    top = header
    for image in thumbnails:
        left = (board_width - image.width) // 2
        board.paste(image, (left, top))
        top += image.height + gap

    board.save(OUTPUT / name, format="PNG", optimize=True)


def main() -> None:
    OUTPUT.mkdir(parents=True, exist_ok=True)
    outputs = [build_pair(pair) for pair in PAIRS]
    build_overview(outputs[:3], "client-before-after-overview.png", "Gate 1X · Client Before / After")
    build_overview(outputs[3:], "studio-before-after-overview.png", "Gate 1X · Studio Before / After")


if __name__ == "__main__":
    main()
