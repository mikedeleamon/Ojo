#!/usr/bin/env python3
"""
Regenerate assets/images/launch/*.png — the Ojo mark split into the parts the
launch animation moves on their own (components/LaunchSplash): each O, the
canopy, the J handle and each drop, at 150/300/450 px (1x/2x/3x of the 150 pt
mark the native launch screen draws).

Why PNGs tagged Display P3 rather than react-native-svg: iOS shows the native
launch image (ios/Ojo/Images.xcassets/SplashScreenLogo) in Display P3, so its
mint and greens are more vivid than the same hex values drawn in sRGB. Parts
carrying the same pixel values, tagged Display P3, render exactly like the
launch screen, so nothing shifts colour when the animation takes over.
Measured in the iOS 26.3 simulator on 2026-11-28: the canopy was (0, 244, 180)
in the native frame and (71, 240, 184) drawn as sRGB #47efb7.

The O's are pure white, like the native image (OjoLogo's #fefefe is a hair off).

Usage (needs Playwright with Chromium, and Pillow):

    python3 scripts/render-launch-logo-parts.py

Reads the paths from assets/images/logos/ojoLogo.svg. Nothing at build time
depends on this script; it is a one-shot asset generator kept for
reproducibility.
"""
import io
import os
import re

from PIL import Image
from playwright.sync_api import sync_playwright

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SVG = os.path.join(REPO, "assets", "images", "logos", "ojoLogo.svg")
OUT = os.path.join(REPO, "assets", "images", "launch")
P3 = "/System/Library/ColorSync/Profiles/Display P3.icc"

src = open(SVG).read()
defs = re.search(r"<defs>.*?</defs>", src, re.S).group(0)


def group(gid):
    return re.search(rf'<g id="{gid}">(.*?)</g>', src, re.S).group(1)


def path(pid):
    return re.search(rf'<path id="{pid}"[^>]*/>', src).group(0)


PARTS = {
    "o_left": group("letter-o-left").replace("#fefefe", "#ffffff"),
    "o_right": group("letter-o-right").replace("#fefefe", "#ffffff"),
    "arc": group("arc"),
    "j": group("letter-j"),
    "dot_left": path("dot-left"),
    "dot_right": path("dot-right"),
}

os.makedirs(OUT, exist_ok=True)
icc = open(P3, "rb").read()

with sync_playwright() as p:
    browser = p.chromium.launch()
    for scale, suffix in ((1, ""), (2, "@2x"), (3, "@3x")):
        size = 150 * scale
        page = browser.new_page(viewport={"width": size, "height": size})
        for name, body in PARTS.items():
            svg = (
                f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 307.2 307.2" '
                f'width="{size}" height="{size}">{defs}{body}</svg>'
            )
            page.set_content(f'<html><body style="margin:0;background:transparent">{svg}</body></html>')
            png = page.screenshot(omit_background=True, clip={"x": 0, "y": 0, "width": size, "height": size})
            img = Image.open(io.BytesIO(png)).convert("RGBA")
            img.save(os.path.join(OUT, f"logo_{name}{suffix}.png"), icc_profile=icc, optimize=True)
        page.close()
    browser.close()

print("wrote", sorted(os.listdir(OUT)))
