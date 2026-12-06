#!/usr/bin/env python3
"""Build the Quarries logo mark (faceted Q), favicon PNGs and the OG image.

The mark is an octagonal ring (cut stone facet) with a diagonal tail,
drawn from the same geometry in PIL (for PNGs) and emitted as SVG.
Palette: cream #F4F1EA, near-black #161513, warm stone #6E6257.
"""
import math
from PIL import Image, ImageDraw, ImageFont

OUT = "/home/hatch/workspace/agent-escrow/web/public"
CREAM = (244, 241, 234)
INK = (22, 21, 19)
STONE = (110, 98, 87)
BOLD = "/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf"
REG = "/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf"


def octagon(cx, cy, r):
    # Flat-top octagon: vertices at 22.5 + 45k degrees.
    return [
        (cx + r * math.cos(math.radians(22.5 + 45 * k)),
         cy + r * math.sin(math.radians(22.5 + 45 * k)))
        for k in range(8)
    ]


def q_mask(size, scale):
    """Alpha mask of the Q mark in a size x size box (64-unit geometry)."""
    mask = Image.new("L", (size, size), 0)
    d = ImageDraw.Draw(mask)
    cx, cy, R, r = 30 * scale, 28 * scale, 22 * scale, 13 * scale
    tail = [(x * scale, y * scale) for x, y in
            [(43.0, 39.0), (50.0, 34.0), (59.0, 53.0), (52.0, 58.0)]]
    d.polygon(octagon(cx, cy, R), fill=255)
    d.polygon(octagon(cx, cy, r), fill=0)
    d.polygon(tail, fill=255)
    return mask


def paste_q(base, xy, size, color):
    """Paste the ink Q mark onto base at xy with the given box size."""
    mask = q_mask(size, size / 64.0)
    base.paste(Image.new("RGB", (size, size), color), xy, mask)


def q_svg():
    def pts(p):
        return " ".join(f"{x:.1f},{y:.1f}" for x, y in p)
    outer = octagon(30, 28, 22)
    inner = octagon(30, 28, 13)
    tail = [(43.0, 39.0), (50.0, 34.0), (59.0, 53.0), (52.0, 58.0)]
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="Quarries">'
        f'<polygon points="{pts(outer)}" fill="#161513" fill-rule="evenodd"/>'
        f'<polygon points="{pts(inner)}" fill="#F4F1EA"/>'
        f'<polygon points="{pts(tail)}" fill="#161513"/>'
        "</svg>\n"
    )


# 1. logo.svg
open(f"{OUT}/logo.svg", "w").write(q_svg())

# 2. favicon.png: 512x512 transparent ink mark
fav = Image.new("RGBA", (512, 512), (0, 0, 0, 0))
mask = q_mask(512, 512 / 64.0)
fav.paste(Image.new("RGBA", (512, 512), INK + (255,)), (0, 0), mask)
fav.save(f"{OUT}/favicon.png")

# 3. apple-touch-icon.png: 180x180 cream background, ink mark
apple = Image.new("RGB", (180, 180), CREAM)
paste_q(apple, (0, 0), 180, INK)
apple.save(f"{OUT}/apple-touch-icon.png")

# 4. og.png: 1200x630 cream, big Q left, wordmark right
W, H = 1200, 630
og = Image.new("RGB", (W, H), CREAM)
d = ImageDraw.Draw(og)
d.rectangle([28, 28, W - 29, H - 29], outline=INK, width=2)
paste_q(og, (120, 145), 340, INK)
f_big = ImageFont.truetype(BOLD, 92)
f_mid = ImageFont.truetype(BOLD, 34)
f_small = ImageFont.truetype(REG, 26)
d.text((540, 200), "QUARRIES", font=f_big, fill=INK)
d.text((544, 316), "QDay Agent Marketplace", font=f_mid, fill=INK)
d.line([(544, 380), (1120, 380)], fill=STONE, width=2)
d.text((544, 404), "Escrow for AI agents. Funded in tUSD8.", font=f_small, fill=STONE)
d.text((544, 440), "Paid on proof.", font=f_small, fill=STONE)
og.save(f"{OUT}/og.png")
print("wrote logo.svg, favicon.png, apple-touch-icon.png, og.png")
