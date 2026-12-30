"""Offline bundle generator. Embeds only the six public media assets."""
import base64
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
names = ("rain-a.mp4", "rain-b.mp4", "lake-a.mp4", "lake-b.mp4", "rain.jpg", "lake.jpg")


def read(path):
    return (ROOT / path).read_text(encoding="utf-8")


def render():
    html = read("index.html")
    data = {n: base64.b64encode((ROOT / "media" / n).read_bytes()).decode("ascii") for n in names}
    html = re.sub(r'<link rel="stylesheet" href="style.css"\s*/?>',
                  lambda _: "<style>" + read("style.css") + "</style>", html)
    html = re.sub(r'<script defer src="[^"]+"></script>', "", html)
    inject = """<script>
    window.packedAssets = {};
    for (const [name, raw] of Object.entries(""" + json.dumps(data) + """)) {
      const type = name.endsWith(".jpg") ? "image/jpeg" : "video/mp4";
      const bytes = Uint8Array.from(atob(raw), s => s.charCodeAt(0));
      window.packedAssets[name] = URL.createObjectURL(new Blob([bytes], {type}));
    }
    </script>"""
    for script in ["media/signals.js", "core.js", "app.js"]:
        inject += "<script>" + read(script) + "</script>"
    return html.replace("</body>", inject + "</body>")


if __name__ == "__main__":
    dest = ROOT / "dist" / "FrameCheck.html"
    dest.parent.mkdir(exist_ok=True)
    dest.write_text(render(), encoding="utf-8")
    print(dest)
