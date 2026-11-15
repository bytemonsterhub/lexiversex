"""生成 build/icon.ico。

图形是一个交叉的 "X"：一划琥珀、一划靛蓝，交点是白色高光。
对应产品名里的 X，小尺寸下也能认出，且与旧项目的星穹图形完全无关。

4 倍超采样后缩小，避免锯齿。依赖 Pillow。

    <python> tools/make-icon.py
"""
from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter

S = 512           # 最终尺寸
SS = 4            # 超采样倍数
BIG = S * SS
OUT = Path(__file__).resolve().parents[1] / "build" / "icon.ico"

BG_TOP = (24, 28, 38)
BG_BOTTOM = (12, 14, 20)
AMBER = (240, 169, 76)
AMBER_DARK = (196, 126, 42)
INDIGO = (123, 149, 255)
INDIGO_DARK = (86, 112, 214)
WHITE = (252, 250, 245)


def lerp(a: tuple[int, int, int], b: tuple[int, int, int], t: float) -> tuple[int, int, int]:
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))


def base() -> Image.Image:
    img = Image.new("RGB", (BIG, BIG), BG_BOTTOM)
    d = ImageDraw.Draw(img)
    for y in range(BIG):
        d.line([(0, y), (BIG, y)], fill=lerp(BG_TOP, BG_BOTTOM, y / (BIG - 1)))

    # 右上角一圈极淡的靛蓝光晕，避免整块死黑
    glow = Image.new("RGB", (BIG, BIG), (0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse([BIG * 0.52, -BIG * 0.28, BIG * 1.16, BIG * 0.36], fill=(22, 30, 58))
    glow = glow.filter(ImageFilter.GaussianBlur(BIG * 0.09))

    return ImageChops.add(img, glow)


def rounded_mask(radius_ratio: float = 0.22) -> Image.Image:
    mask = Image.new("L", (BIG, BIG), 0)
    d = ImageDraw.Draw(mask)
    r = int(BIG * radius_ratio)
    d.rounded_rectangle([0, 0, BIG - 1, BIG - 1], radius=r, fill=255)
    return mask


def stroke(draw: ImageDraw.ImageDraw, p1: tuple[float, float], p2: tuple[float, float],
           width: float, color: tuple[int, int, int]) -> None:
    """粗线 + 两端圆头（Pillow 的 line 没有 cap，自己补圆）。"""
    draw.line([p1, p2], fill=color, width=int(width))
    for p in (p1, p2):
        draw.ellipse(
            [p[0] - width / 2, p[1] - width / 2, p[0] + width / 2, p[1] + width / 2],
            fill=color,
        )


def main() -> None:
    img = base()
    d = ImageDraw.Draw(img, "RGBA")

    pad = BIG * 0.27
    w = BIG * 0.115

    # 两条斜杠构成 X
    a1 = (pad, pad)
    b1 = (BIG - pad, BIG - pad)
    a2 = (BIG - pad, pad)
    b2 = (pad, BIG - pad)

    # 靛蓝压在琥珀之上，交点自然形成前后层次；不额外加暗色描边，
    # 否则描边会从圆头端点露出来，形成难看的暗斑。
    stroke(d, a1, b1, w, AMBER)
    stroke(d, a2, b2, w * 0.94, INDIGO)

    # 交点高光
    cx = cy = BIG / 2
    d.ellipse(
        [cx - w * 0.52, cy - w * 0.52, cx + w * 0.52, cy + w * 0.52],
        fill=WHITE + (235,),
    )

    # 圆角
    out = Image.new("RGBA", (BIG, BIG), (0, 0, 0, 0))
    out.paste(img, (0, 0), rounded_mask())

    final = out.resize((S, S), Image.LANCZOS)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    final.save(OUT, sizes=[(256, 256), (128, 128), (64, 64), (48, 48), (32, 32), (16, 16)])
    # 顺便导一张 png 给窗口/文档用
    final.save(OUT.with_suffix(".png"))
    print("written:", OUT, final.size)


if __name__ == "__main__":
    main()
