"""Half-size copies of the city sheets for phones and weak computers, which draw 512 px layers anyway: <name>.webp -> <name>_half.webp
python half.py <public/world/oujda>   (after sheets.py and materials.py)"""
import sys
from PIL import Image
for name, q in (("facade_color", 88), ("facade_data", 90), ("material_color", 86), ("material_data", 88)):
    im = Image.open(f"{sys.argv[1]}/{name}.webp").convert("RGB").reduce(2)      # box filter: no bleeding between neighbouring tiles
    im.save(f"{sys.argv[1]}/{name}_half.webp", quality=q, method=6); print(name, im.size)
