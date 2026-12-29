"""A labelled contact sheet, to look at many captures at once.

  python scripts/vertex/sheet.py COLUMNS native/a ours/a native/b ours/b ...   -> scratch/vertex/sheet.png
"""
import os, sys
from PIL import Image, ImageDraw

WORK = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))).replace('\\', '/') + '/scratch/vertex'

if len(sys.argv) < 3: sys.exit(__doc__)
cols, names = int(sys.argv[1]), sys.argv[2:]
images = [Image.open(f'{WORK}/{n}.png').convert('RGB') for n in names]
rows = [images[i:i + cols] for i in range(0, len(images), cols)]
widths = [max(r[c].width for r in rows if c < len(r)) + 8 for c in range(min(cols, len(images)))]
heights = [max(i.height for i in r) + 20 for r in rows]
sheet = Image.new('RGB', (sum(widths), sum(heights)), (255, 0, 255))
draw = ImageDraw.Draw(sheet)
labels = iter(names)
y = 0
for row, height in zip(rows, heights):
    x = 0
    for im, width in zip(row, widths):
        draw.text((x + 4, y + 4), next(labels), fill=(255, 255, 255))
        sheet.paste(im, (x, y + 18))
        x += width
    y += height
sheet.save(WORK + '/sheet.png')
print(WORK + '/sheet.png', sheet.size)
