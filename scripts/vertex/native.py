"""How Vertex BD itself shows a form: opens it in Vertex's own form preview, saves a picture and its child windows, closes it.

  python scripts/vertex/native.py            every form in scratch/vertex/forms
  python scripts/vertex/native.py NAME...    scratch/vertex/forms/NAME.vxf
  python scripts/vertex/native.py path.vxf   any form

Writes scratch/vertex/native/NAME.png, .txt (visible child windows) and .out (state and the error boxes Vertex showed).
Vertex must be running. Dialog fields must be exo (+4096): the form preview has no database. For the rest, see dbform.py.
"""
import ctypes, glob, os, subprocess, sys, time
import win32con, win32gui, win32ui
from PIL import Image

ctypes.windll.user32.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))
CLI = os.environ.get('VERTEX_CLI', 'C:/VSCode_Coding/VertexBDCOM_API/gui/build/VertexCli.exe')
REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))).replace('\\', '/')
WORK = REPO + '/scratch/vertex'


def open_form(path):
    """-> (hwnd or None, state, texts of the error boxes). A form can open and still have error boxes."""
    r = subprocess.run([CLI, '--open-form', os.path.abspath(path)], capture_output=True, text=True, errors='replace', timeout=120)
    lines = [l.split('\t', 1) for l in r.stdout.splitlines() if '\t' in l]
    known = {k: v for k, v in lines if k in ('state', 'hwnd', 'title')}
    boxes = [v for k, v in lines if k not in ('state', 'hwnd', 'title')]
    if not lines: boxes = [(r.stdout + r.stderr).strip()]
    return (int(known['hwnd']) if known.get('hwnd') else None), known.get('state'), boxes


def close_form():
    """Vertex runs no other command while a form preview is open, so always close it."""
    subprocess.run([CLI, '--close-form'], capture_output=True, timeout=120)


def children(h):
    out = []
    def add(c, _):
        out.append(c)
        return True
    try: win32gui.EnumChildWindows(h, add, None)
    except win32gui.error: pass
    return out


def text(h):
    b = ctypes.create_unicode_buffer(512)
    r = ctypes.c_size_t()
    ctypes.windll.user32.SendMessageTimeoutW(ctypes.c_void_p(h), win32con.WM_GETTEXT, 512, b, 2, 1000, ctypes.byref(r))
    return b.value


def info(h, c):
    """A child window of h; x and y are in h's client area."""
    l, t, r, b = win32gui.GetWindowRect(c)
    x, y = win32gui.ScreenToClient(h, (l, t))
    return dict(h=c, cls=win32gui.GetClassName(c), id=win32gui.GetDlgCtrlID(c), x=x, y=y, w=r - l, ht=b - t,
                style=win32gui.GetWindowLong(c, win32con.GWL_STYLE) & 0xffffffff,
                ex=win32gui.GetWindowLong(c, win32con.GWL_EXSTYLE) & 0xffffffff,
                vis=bool(win32gui.IsWindowVisible(c)), en=bool(win32gui.IsWindowEnabled(c)), text=text(c))


def listing(h):
    """The visible child windows as compare.py reads them; x and y count from the window's outer corner, as in the picture."""
    left, top, *_ = win32gui.GetWindowRect(h)
    out = []
    for c in children(h):
        if not win32gui.IsWindowVisible(c): continue
        l, t, r, b = win32gui.GetWindowRect(c)
        caption = ' '.join(text(c).split())
        style = win32gui.GetWindowLong(c, win32con.GWL_STYLE) & 0xffffffff
        out.append(f"{win32gui.GetClassName(c)} '{caption}' x={l - left} y={t - top} w={r - l} h={b - t} st={style:x}")
    return '\n'.join(out) + '\n'


def picture(h, out):
    l, t, r, b = win32gui.GetWindowRect(h)
    w, ht = r - l, b - t
    dc = win32gui.GetWindowDC(h)
    src = win32ui.CreateDCFromHandle(dc)
    mem = src.CreateCompatibleDC()
    bmp = win32ui.CreateBitmap()
    bmp.CreateCompatibleBitmap(src, w, ht)
    mem.SelectObject(bmp)
    ctypes.windll.user32.PrintWindow(ctypes.c_void_p(h), ctypes.c_void_p(mem.GetSafeHdc()), 2)
    im = Image.frombuffer('RGB', (w, ht), bmp.GetBitmapBits(True), 'raw', 'BGRX', 0, 1)
    mem.DeleteDC(); src.DeleteDC()
    win32gui.DeleteObject(bmp.GetHandle())
    win32gui.ReleaseDC(h, dc)
    im.save(out)
    return im.size


def capture(path):
    name = os.path.splitext(os.path.basename(path))[0]
    base = f'{WORK}/native/{name}'
    for ext in ('png', 'txt'):
        if os.path.exists(f'{base}.{ext}'): os.remove(f'{base}.{ext}')
    try:
        h, state, boxes = open_form(path)
        with open(base + '.out', 'w', encoding='utf8') as f: f.write('\n'.join([f'state {state}', *boxes]) + '\n')
        size = ''
        if h:
            time.sleep(0.4)
            size = '%dx%d' % picture(h, base + '.png')
            with open(base + '.txt', 'w', encoding='utf8') as f: f.write(listing(h))
            dpi = ctypes.windll.user32.GetDpiForWindow(ctypes.c_void_p(h))
            if dpi != 96: size += f' WARNING: {dpi} dpi, compare.py expects 96 (100% scaling)'
        print(name, state, size, *(' | ' + ' '.join(b.split()) for b in boxes))
    finally:
        close_form()


if __name__ == '__main__':
    os.makedirs(WORK + '/native', exist_ok=True)
    forms = [a if a.lower().endswith('.vxf') else f'{WORK}/forms/{a}.vxf' for a in sys.argv[1:]] or sorted(glob.glob(WORK + '/forms/*.vxf'))
    if not forms: sys.exit('no forms in ' + WORK + '/forms')
    for form in forms: capture(form)
