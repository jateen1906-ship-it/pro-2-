r"""Zip the portal build for itch.io / CrazyGames / Game Jolt.

Windows PowerShell's Compress-Archive writes entries like `assets\index.js` with backslashes; portals
cannot resolve those, so the game loads a black screen. This writes forward-slash paths.

usage: python scripts/zip_portal.py [frontend/dist-portal] [release/queue-zero-portal.zip]
"""
import os
import sys
import zipfile

src = sys.argv[1] if len(sys.argv) > 1 else "frontend/dist-portal"
out = sys.argv[2] if len(sys.argv) > 2 else "release/queue-zero-portal.zip"
os.makedirs(os.path.dirname(out) or ".", exist_ok=True)
if os.path.exists(out):
    os.remove(out)
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
    for root, _, files in os.walk(src):
        for name in files:
            path = os.path.join(root, name)
            z.write(path, os.path.relpath(path, src).replace(os.sep, "/"))
with zipfile.ZipFile(out) as z:
    names = z.namelist()
assert "index.html" in names, "index.html must be at the zip root"
assert not any(chr(92) in n for n in names), "backslash paths found"
print(f"{out}: {len(names)} files")
