"""Opens a form in a real Vertex database dialog, on a table that exists only in memory, and works it as a user does.
For what the form preview (native.py) cannot show: saving, triggers, F3, right-click menus, unique and required fields, list views.

  python scripts/vertex/dbform.py          a small demonstration
  python scripts/vertex/dbform.py --close  closes dialogs an interrupted test left open

As a library, from a script in scratch/vertex:
  import sys; sys.path.insert(0, 'scripts/vertex')
  from dbform import *
  h, out = run('uniq', form_text, [('A', 'T 20 x')], [['one'], ['two']])
  type_in(h, edits(h)[0], 'two'); click(h, 'OK'); print(boxes(h)); print(result(out)); close_all()

Vertex must be running, and nobody else may be working in it meanwhile. Every dialog is titled "TEST name", and close_all()
only touches those and the boxes that belong to them or appeared after this script started.
"""
import csv, ctypes, os, subprocess, sys, time
import win32com.client, win32con, win32gui, win32process
from native import WORK, children, info, picture, text

DB = WORK + '/db'
u32 = ctypes.windll.user32
STYLES = {'only': 'vxdbase_winstyle= only\n', 'vxui': 'vxdbase_winstyle= VXUI\n', 'rev2': 'vxdbase_winstyle= VXUI\nrevision= 2\n'}


def _vertex_pid():
    o = subprocess.run(['tasklist', '/fi', 'imagename eq VXBD64.exe', '/fo', 'csv', '/nh'], capture_output=True, text=True).stdout
    rows = [r for r in csv.reader(o.splitlines()) if len(r) > 1]
    if not rows: sys.exit('Vertex BD (VXBD64.exe) is not running')
    return int(rows[0][1])


PID = _vertex_pid()
VX = win32com.client.Dispatch('VertexBD.Application')
VX.Connect()
os.makedirs(DB, exist_ok=True)


# ---- Windows

def windows():
    """Vertex's visible top windows."""
    out = []
    def add(h, _):
        if win32gui.IsWindowVisible(h) and win32process.GetWindowThreadProcessId(h)[1] == PID: out.append(h)
        return True
    win32gui.EnumWindows(add, None)
    return out


def dialogs(): return [h for h in windows() if win32gui.GetClassName(h) == '#32770']


def title(h):
    try: return win32gui.GetWindowText(h)
    except win32gui.error: return ''


_before = set(windows())


def is_ours(h):
    """A test dialog, or a window owned by one."""
    while h:
        if title(h).startswith('TEST '): return True
        try: h = win32gui.GetWindow(h, win32con.GW_OWNER)
        except win32gui.error: return False
    return False


def boxes(h=0):
    """Message boxes over the dialog h: (hwnd, title, texts, buttons)."""
    out = []
    for t in dialogs():
        if t == h: continue
        cs = [info(t, c) for c in children(t)]
        buttons = [c['text'] for c in cs if c['cls'] == 'Button' and c['text']]
        if buttons: out.append((t, title(t), [c['text'] for c in cs if c['cls'] == 'Static' and c['text']], buttons))
    return out


# ---- Running a form

def _q(s): return '"' + str(s).replace('"', '""') + '"'


def run(name, form, cols, rows, mode=0, sets=(), wait=8, search=None):
    """Opens the form text on a table with these columns and rows. -> (hwnd or None, file the result is written to).

    cols: [(name, 'T 20 x')]; rows: lists of strings; sets: [(variable, value)] set before the dialog opens;
    search: a title, to open the form as a search form instead. No hwnd: read result(file), then boxes()."""
    form_file, program, out = (f'{DB}/{name}.{e}' for e in ('vxf', 'prg', 'txt'))
    if os.path.exists(out): os.remove(out)
    with open(form_file, 'w', encoding='latin-1', newline='\r\n') as f: f.write(form)
    lines = ['charset= latin1', 'Id=1', 'Lid=11', 'D$=' + _q(' '.join(c + ' ' + t for c, t in cols)), 'Cid = dbcreate(Id,"",1,0,D$)']
    for r in rows:
        lines.append('Rid = dbaddrow(Id,0)')
        lines += ['Ok = dbputf(Id,Rid,%s,%s)' % (_q(c), _q(v)) for (c, _), v in zip(cols, r) if v != '']
    lines += ['set %s %s' % (_q(k), _q(v)) for k, v in sets]
    lines += ['Form$=' + _q(form_file), 'Ret = dbedit(Id,Form$,%d,%s)' % (mode if search else mode | 64, _q('TEST ' + (search or name))),
              'Len = dbfind(Lid,Id,0)', 'open(1) ' + _q(out), 'write(1) "ret="&Ret&" rows="&Len',
              'I=0', 'loop Len', '  I=I+1', '  Rid=dblist(Lid,I)']
    for c, _ in cols: lines += ['  V$ = dbgetf(Id,Rid,%s)' % _q(c), '  write(1) "%s="&V$' % c]
    lines += ['endloop', 'close(1)', 'dblclose(Lid)', 'dbclose(Id)']
    with open(program, 'w', encoding='latin-1', newline='\r\n') as f: f.write('\n'.join(lines) + '\n')
    before = set(dialogs())
    VX.RunProgram(program, '', False)
    end = time.time() + wait
    while time.time() < end:
        new = [h for h in dialogs() if h not in before]
        if new:
            time.sleep(0.5)
            return new[0], out
        if os.path.exists(out): break
        time.sleep(0.1)
    return None, out


def result(out, wait=5):
    """What the table holds once the dialog has closed ("ret=.. rows=.." and a line per value), or None."""
    end = time.time() + wait
    while time.time() < end:
        if os.path.exists(out):
            time.sleep(0.2)
            with open(out, encoding='latin-1') as f: return f.read()
        time.sleep(0.1)
    return None


def trigger(name='trigger'):
    """A trigger program that leaves a file behind when it runs. -> (program for the trigger= line, that file)"""
    program, log = f'{DB}/{name}.prg', f'{DB}/{name}-ran.txt'
    if os.path.exists(log): os.remove(log)
    with open(program, 'w', newline='\r\n') as f: f.write('charset= latin1\nopen(1) "%s"\nwrite(1) "ran"\nclose(1)\n' % log)
    return program, log


# ---- Working the dialog as a user

def edits(h): return [i for i in (info(h, c) for c in children(h)) if i['cls'] == 'Edit' and i['vis']]


def click(h, label=None, id=None):
    for c in children(h):
        i = info(h, c)
        if i['cls'] != 'Button' or not i['vis']: continue
        if i['id'] == id if id is not None else i['text'].replace('&', '').lower() == label.lower():
            win32gui.PostMessage(c, win32con.BM_CLICK, 0, 0)
            time.sleep(0.4)
            return True
    return False


def focus(c):
    me, them = ctypes.windll.kernel32.GetCurrentThreadId(), win32process.GetWindowThreadProcessId(c)[0]
    u32.AttachThreadInput(me, them, True)
    try: u32.SetFocus(ctypes.c_void_p(c))
    finally: u32.AttachThreadInput(me, them, False)
    time.sleep(0.12)


def type_in(h, edit, s):
    """Replaces the text of an edit (from edits()). The value counts when the focus leaves it: key(e['h'], 9) or click()."""
    c = edit['h']
    focus(c)
    win32gui.SendMessageTimeout(c, win32con.EM_SETSEL, 0, -1, 2, 1000)
    for ch in s: win32gui.PostMessage(c, win32con.WM_CHAR, ord(ch), 1)
    time.sleep(0.15)


def key(c, vk):
    """9 Tab, 0x1B Esc, 0x72 F3, 0x74 F5"""
    win32gui.PostMessage(c, win32con.WM_KEYDOWN, vk, 1)
    win32gui.PostMessage(c, win32con.WM_KEYUP, vk, 0xC0000001 - (1 << 32))
    time.sleep(0.25)


def right_click(h, c):
    """Opens Vertex's menu on a control, closes it again. -> its items; greyed ones end with (grey).
    The VXUI styles draw their own items, without a text to read: those come as #command-id (#-1: a submenu)."""
    focus(c)
    win32gui.PostMessage(c, win32con.WM_RBUTTONDOWN, 2, 0x50005)
    win32gui.PostMessage(c, win32con.WM_RBUTTONUP, 0, 0x50005)
    time.sleep(0.45)
    out = []
    for m in [w for w in windows() if win32gui.GetClassName(w) == '#32768']:
        r = ctypes.c_size_t()
        u32.SendMessageTimeoutW(ctypes.c_void_p(m), 0x1E1, 0, 0, 2, 1000, ctypes.byref(r))  # MN_GETHMENU
        menu = ctypes.c_void_p(r.value)
        for i in range(u32.GetMenuItemCount(menu)):
            b = ctypes.create_unicode_buffer(200)
            u32.GetMenuStringW(menu, i, b, 200, 0x400)
            state = u32.GetMenuState(menu, i, 0x400)
            if state & win32con.MF_SEPARATOR: out.append('--')
            else: out.append((b.value.replace('\t', ' | ') or f'#{u32.GetMenuItemID(menu, i)}') + (' (grey)' if state & 3 else ''))
        win32gui.PostMessage(m, win32con.WM_KEYDOWN, 0x1B, 1)
    u32.PostMessageW(ctypes.c_void_p(h), win32con.WM_CANCELMODE, 0, 0)
    time.sleep(0.2)
    return out


def menu_command(h, label):
    """Runs the command of a window's own menu bar that starts with this label."""
    def find(menu):
        for i in range(win32gui.GetMenuItemCount(menu)):
            sub = win32gui.GetSubMenu(menu, i)
            if sub:
                hit = find(sub)
                if hit: return hit
                continue
            b = ctypes.create_unicode_buffer(200)
            u32.GetMenuStringW(ctypes.c_void_p(menu), i, b, 200, 0x400)
            if b.value.startswith(label): return win32gui.GetMenuItemID(menu, i)
    menu = win32gui.GetMenu(h)
    command = find(menu) if menu else None
    if command:
        win32gui.PostMessage(h, win32con.WM_COMMAND, command, 0)
        time.sleep(0.6)
    return bool(command)


# ---- Cleaning up

def _answer_boxes():
    n = 0
    for h in dialogs():
        if title(h) in ('Vertex BD Pro', 'Database has been changed!') and (is_ours(h) or h not in _before):
            if click(h, 'No') or click(h, 'OK'): n += 1
    return n


def close_all(rounds=20):
    """Closes the test dialogs and what they opened; "save?" is answered No. -> the test windows still open (should be [])"""
    for _ in range(rounds):
        if _answer_boxes(): continue
        ws = windows()
        owners = {win32gui.GetWindow(h, win32con.GW_OWNER) for h in ws}
        # The innermost first: a dialog that owns another window does not react
        top = [h for h in ws if is_ours(h) and h not in owners and win32gui.IsWindowEnabled(h)]
        if not top: break
        h = top[0]
        # A text window (F3) ignores WM_CLOSE but has a Close command
        if win32gui.GetClassName(h) == 'VxTextWindow' and menu_command(h, 'Close'): continue
        if not click(h, 'Cancel'): win32gui.PostMessage(h, win32con.WM_CLOSE, 0, 0)
        time.sleep(0.6)
    return [(h, title(h)) for h in windows() if is_ours(h)]


def demo():
    program, log = trigger()
    for style, head in STYLES.items():
        form = head + 'port_size= 4 40\nheader= "demo"\ntext(1)= 1 2 "Name"\nfield(1)= "A" 1 1 14 10 7 0\nfield(2)= "B" 1 2 14 10 7 0\n'
        form += 'group(1)= 3 1 %s1 2\ntrigger= 1 %s P\n' % ('0 ' if style == 'rev2' else '', program)
        try:
            h, out = run('demo', form, [('A', 'T 20 x'), ('B', 'T 20 x')], [['one', '1']])
            if not h:
                print(style, 'did not open:', result(out, 1), boxes())
                continue
            picture(h, f'{DB}/demo-{style}.png')
            type_in(h, edits(h)[0], 'new')
            key(edits(h)[0]['h'], 0x74)  # F5 runs the field's trigger; sending Tab did not
            click(h, 'OK')
            print(style, boxes(h), repr(result(out)), 'trigger ran' if os.path.exists(log) else 'trigger did not run')
            if os.path.exists(log): os.remove(log)
        finally:
            left = close_all()
            if left: print('STILL OPEN in Vertex:', left)


if __name__ == '__main__':
    if '--close' in sys.argv: print('left open:', close_all())
    else: demo()
