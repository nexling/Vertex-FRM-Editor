"""Compares native.py's captures with preview.js's.

  python scripts/vertex/compare.py [NAME...]       pictures: diff/NAME.png = Vertex | preview | difference, worst first
  python scripts/vertex/compare.py --save          remember today's percentages; later runs show them and mark what got WORSE
  python scripts/vertex/compare.py --geo [REGEX]   positions: (dx, dy, dw, dh) = preview - Vertex, counted per kind of element
  python scripts/vertex/compare.py --geo REGEX -v  the same, each element on its own line

In the difference, red is only in Vertex and blue only in the preview; shifts of one pixel are ignored.
"""
import collections, glob, json, os, re, sys
from multiprocessing import Pool
from PIL import Image, ImageChops, ImageFilter

WORK = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))).replace('\\', '/') + '/scratch/vertex'
BASE = WORK + '/base.json'


def missing(p, q):
    """Where p differs from everything within a pixel of the same spot in q."""
    p, q = p.convert('L'), q.convert('L')
    lo, hi = q.filter(ImageFilter.MinFilter(3)), q.filter(ImageFilter.MaxFilter(3))
    return ImageChops.lighter(ImageChops.subtract(lo, p), ImageChops.subtract(p, hi)).point(lambda v: 255 if v > 24 else 0)


def diff(name):
    a = Image.open(f'{WORK}/native/{name}.png').convert('RGB')
    a = a.crop((8, 31, a.width - 8, a.height - 8))  # the window frame, at 100% scaling
    b = Image.open(f'{WORK}/ours/{name}.png').convert('RGB')
    w, h = max(a.width, b.width), max(a.height, b.height)
    native, ours = Image.new('RGB', (w, h), (255, 0, 255)), Image.new('RGB', (w, h), (255, 0, 255))
    native.paste(a); ours.paste(b)
    red, blue = missing(native, ours), missing(ours, native)
    d = Image.blend(native, Image.new('RGB', (w, h), (255, 255, 255)), .75)
    d.paste((230, 0, 0), mask=red); d.paste((0, 0, 230), mask=blue)
    sheet = Image.new('RGB', (w * 3 + 16, h), (255, 0, 255))
    for i, im in enumerate((native, ours, d)): sheet.paste(im, (i * (w + 8), 0))
    sheet.save(f'{WORK}/diff/{name}.png')
    return name, 100 * (red.histogram()[255] + blue.histogram()[255]) / (w * h), a.size, b.size


def pictures(names, save):
    os.makedirs(WORK + '/diff', exist_ok=True)
    names = names or sorted(os.path.basename(f)[:-4] for f in glob.glob(WORK + '/native/*.png'))
    names = [n for n in names if os.path.exists(f'{WORK}/ours/{n}.png') and os.path.exists(f'{WORK}/native/{n}.png')]
    if not names: sys.exit('nothing captured by both native.py and preview.js')
    with Pool(6) as pool: found = pool.map(diff, names)
    base = json.load(open(BASE)) if os.path.exists(BASE) else {}
    for n, v, a, b in sorted(found, key=lambda r: -r[1]):
        old = base.get(n)
        was = '' if old is None else f' (was {old:.2f}){" WORSE" if v > old + .05 else ""}'
        print(f'{v:5.2f}%{was} {n} {a}' + ('' if a == b else f' preview {b}'))
    if save:
        with open(BASE, 'w') as f: json.dump({**base, **{n: v for n, v, *_ in found}}, f)
        print('saved', len(found))


def geometry(pattern, verbose):
    total = collections.defaultdict(collections.Counter)
    for f in sorted(glob.glob(WORK + '/ours/*.txt')):
        n = os.path.basename(f)[:-4]
        if not re.search(pattern, n) or not os.path.exists(f'{WORK}/native/{n}.txt'): continue
        native = []
        for l in open(f'{WORK}/native/{n}.txt', encoding='utf8', errors='replace'):
            m = re.match(r"(\w+) '(.*)' x=(-?\d+) y=(-?\d+) w=(\d+) h=(\d+)", l)
            if m: native.append((m[1], m[2], *map(int, m.groups()[2:])))
        for l in open(f, encoding='utf8'):
            m = re.match(r'(\w+) "(.*)" (\S+) (\S+) (\S+) (\S+)$', l.strip())
            if not m: continue
            kind, label = m[1], m[2].strip()
            x, y, w, h = map(float, m.groups()[2:])
            if kind in ('text', 'push'):
                cls = 'Static' if kind == 'text' else 'Button'
                near = [q for q in native if label and q[0] == cls and q[1].strip()[:28] == label[:28]]
                if kind == 'push' and near: kind = 'button' if near[0][5] > 16 else 'check'
            elif kind == 'field':
                near = [q for q in native if q[0] in ('Edit', 'ComboBox') and abs(q[2] - x) < 12]
            elif kind in ('image', 'preview', 'listview'):
                near = [q for q in native if q[0] not in ('Edit', 'ComboBox', 'Button') and q[4] > 25 and q[5] > 14 and abs(q[2] - x) < 30]
            else: continue
            near = [q for q in near if abs(q[3] - y) < 14 and abs(q[2] - x) < 40]
            if not near:
                if label or kind == 'field': total[kind]['not in Vertex'] += 1
                if verbose: print(n, kind, repr(label), 'not in Vertex', x, y, w, h)
                continue
            q = min(near, key=lambda q: abs(q[3] - y) + abs(q[2] - x) + (0 if q[0] != 'Edit' else .5))
            if kind == 'field': kind += '-' + q[0]
            d = tuple(round(v, 1) for v in (x - q[2], y - q[3], w - q[4], h - q[5]))
            if kind in ('text', 'check'): d = (round(d[0]), d[1], round(d[2]), d[3])
            total[kind][d] += 1
            if verbose: print(n, kind, repr(label), d)
    if not total: sys.exit('nothing captured by both native.py and preview.js')
    for kind, c in total.items(): print(kind, dict(c.most_common(7)))


if __name__ == '__main__':
    args = sys.argv[1:]
    names = [a for a in args if not a.startswith('-')]
    if '--geo' in args: geometry(names[0] if names else '', '-v' in args)
    else: pictures(names, '--save' in args)
