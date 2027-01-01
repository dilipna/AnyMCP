"""Builds docs/media/agent-demo.gif from browser screenshots taken by scripts/demo-gif.ts.

Each frame: the website tab (left) and the AnyMCP side panel (right), with a caption bar naming what is happening.
Identical consecutive frames are merged (their time adds up), so the file stays small.

    python scripts/make-gif.py <frames-dir> <out.gif>
"""
import json
import sys
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFont

src, out = Path(sys.argv[1]), Path(sys.argv[2])
meta = json.loads((src / "meta.json").read_text(encoding="utf-8"))
W = 1100
BAR = 46
try:
    font = ImageFont.truetype("segoeui.ttf", 19)
    small = ImageFont.truetype("segoeui.ttf", 14)
except OSError:
    font = small = ImageFont.load_default()

frames, durations, captions = [], [], []
for m in meta:
    site_p, panel_p = src / f"{m['file']}-site.png", src / f"{m['file']}-panel.png"
    if not site_p.exists() or not panel_p.exists():
        continue
    site, panel = Image.open(site_p).convert("RGB"), Image.open(panel_p).convert("RGB")
    h = max(site.height, panel.height)
    canvas = Image.new("RGB", (site.width + panel.width + 6, h + BAR + 22), (20, 12, 58))
    canvas.paste(site, (0, BAR))
    canvas.paste(panel, (site.width + 6, BAR))
    d = ImageDraw.Draw(canvas)
    d.text((14, 11), m["caption"][:118], fill=(255, 255, 255), font=font)
    d.text((14, h + BAR + 3), "Real run, synthetic site · left: the website tab · right: the AnyMCP side panel · github.com/dilipna/AnyMCP", fill=(196, 181, 255), font=small)
    scale = W / canvas.width
    frame = canvas.resize((W, round(canvas.height * scale)), Image.LANCZOS)
    if frames and ImageChops.difference(frame, frames[-1]).getbbox() is None:
        durations[-1] += 350
        continue
    frames.append(frame)
    durations.append(350)
    captions.append(m["caption"])

# Keep the approval sheet on screen long enough to read (at least 3 s in all), on its last frame.
held = [i for i, c in enumerate(captions) if c.startswith("AnyMCP asks before")]
if held and sum(durations[i] for i in held) < 3000:
    durations[held[-1]] += 3000 - sum(durations[i] for i in held)

durations[-1] = 3000  # rest on the server log before the loop starts again
pal = [f.quantize(colors=128, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE) for f in frames]
pal[0].save(out, save_all=True, append_images=pal[1:], duration=durations, loop=0, optimize=True)
print(f"wrote {out} ({len(frames)} frames, {out.stat().st_size // 1024} KB)")
