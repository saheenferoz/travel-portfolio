"""
Small per-photo extras the pages need, made from photos/thumbs/:

- photos/pins/<filename>: a 112px square, the round photo on the map
- photo-info.json: {"<filename>": {"ratio", "tint", "glow"}}, where ratio is
  width / height (gallery rows), tint lights up the map and glow is the hover
  colour in the gallery

Used by sync_photos.py and upload_photo.py; only photos without them are read.
"""

from __future__ import annotations

import colorsys
import json
from pathlib import Path

PIN_SIZE = 112


def _tint(im) -> str:
    """Average colour, weighted towards the photo's more colourful parts."""
    small = im.resize((12, 12))
    pixels = [small.getpixel((x, y)) for y in range(12) for x in range(12)]
    weights = [(max(p) - min(p)) / 255 + 0.03 for p in pixels]
    total = sum(weights)
    rgb = [sum(p[k] * w for p, w in zip(pixels, weights)) / total / 255 for k in range(3)]
    h, s, v = colorsys.rgb_to_hsv(*rgb)
    lit = colorsys.hsv_to_rgb(h, min(0.8, s * 1.15), max(0.62, min(0.85, v * 1.25)))
    return ",".join(str(round(255 * c)) for c in lit)


def _glow(im) -> str:
    """The most striking of the photo's six main colours."""
    colors = im.resize((60, 40)).quantize(6).convert("RGB").getcolors(2400)

    def score(item) -> float:
        count, rgb = item
        _, lightness, saturation = colorsys.rgb_to_hls(*[v / 255 for v in rgb])
        return saturation * (1 - abs(lightness - 0.45)) * count**0.5

    rgb = max(colors, key=score)[1]
    lift = max(1.0, 150 / max(1, *rgb))  # a near-black colour would not glow
    return ",".join(str(round(v * lift)) for v in rgb)


def sync(root: Path, names: set[str]) -> int:
    """Makes both match the photos in `names`; returns how many were added."""
    from PIL import Image, ImageOps

    thumbs_dir = root / "photos" / "thumbs"
    pins_dir = root / "photos" / "pins"
    info_path = root / "photo-info.json"
    pins_dir.mkdir(parents=True, exist_ok=True)

    info = {}
    if info_path.is_file():
        info = json.loads(info_path.read_text(encoding="utf-8"))

    for pin in list(pins_dir.iterdir()):
        if pin.is_file() and pin.name not in names:
            pin.unlink()

    added = 0
    for name in sorted(names):
        pin = pins_dir / name
        if (name in info and pin.is_file()) or not (thumbs_dir / name).is_file():
            continue
        with Image.open(thumbs_dir / name) as src:
            im = src.convert("RGB")
        fmt = "JPEG" if pin.suffix.lower() in (".jpg", ".jpeg") else "PNG"
        save_kw = {"quality": 82, "optimize": True} if fmt == "JPEG" else {}
        ImageOps.fit(im, (PIN_SIZE, PIN_SIZE), Image.Resampling.LANCZOS).save(
            pin, format=fmt, **save_kw
        )
        info[name] = {
            "ratio": round(im.width / im.height, 3),
            "tint": _tint(im),
            "glow": _glow(im),
        }
        added += 1

    # One photo per line, so a new photo is a one-line change.
    rows = [
        f"  {json.dumps(name, ensure_ascii=False)}: {json.dumps(info[name])}"
        for name in sorted(info)
        if name in names
    ]
    text = "{\n" + ",\n".join(rows) + "\n}\n"
    if not info_path.is_file() or info_path.read_text(encoding="utf-8") != text:
        info_path.write_text(text, encoding="utf-8", newline="\n")
    return added
