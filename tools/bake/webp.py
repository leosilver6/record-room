# Turns the baked lightmaps (lm-*.png from bake_room.py) into much smaller WebP files for the site.
# A 2048 x 2048 lightmap goes from about 1.5 MB as PNG to about 80 KB as WebP, with no visible change.
# Needs Pillow (pip install pillow). Usage: python tools/bake/webp.py public/bake
# The PNG files are removed afterwards; the app loads lm-<preset>.webp.
import sys, glob, os
from PIL import Image

folder = sys.argv[1] if len(sys.argv) > 1 else 'public/bake'
for png in sorted(glob.glob(os.path.join(folder, 'lm-*.png'))):
    out = png[:-4] + '.webp'
    Image.open(png).convert('RGB').save(out, 'WEBP', quality=92, method=6)
    print(f'{os.path.basename(png)}: {os.path.getsize(png) // 1024} KB -> {os.path.basename(out)}: {os.path.getsize(out) // 1024} KB')
    os.remove(png)
