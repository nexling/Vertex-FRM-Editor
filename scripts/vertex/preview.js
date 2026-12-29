// How the extension's preview shows a form, without VS Code: the built code (out/) draws the page, headless Edge takes the picture.
//   node scripts/vertex/preview.js            every form in scratch/vertex/forms
//   node scripts/vertex/preview.js NAME...    scratch/vertex/forms/NAME.vxf
//   node scripts/vertex/preview.js path.vxf   any form
// Writes scratch/vertex/ours/NAME.html, .png (form area only, field names blanked, as native fields are empty) and
// .txt (element positions, counted as in native.py's). Run `npm run compile` first.
const fs = require('fs'), path = require('path'), Module = require('module'), { spawn } = require('child_process');

const root = path.resolve(__dirname, '../..').replace(/\\/g, '/');
const work = root + '/scratch/vertex';
const vertex = (process.env.VERTEX_ROOT || 'C:/vxbd320').replace(/\\/g, '/');
const EDGE = process.env.EDGE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const PORT = 9377;
// A native window's frame at 100% scaling; compare.py crops it off again
const FRAME = { x: 8, y: 31 };

/** Folders to look for images in: the custom folders of the Vertex installation, then its system folder. */
function imageBases() {
  if (!fs.existsSync(vertex)) return [];
  return [...fs.readdirSync(vertex).filter(d => /^custom/i.test(d)).map(d => `${vertex}/${d}`), `${vertex}/system`];
}

/** The internal functions of out/extension.js, loaded with a stand-in for the vscode module. */
function loadExtension(names) {
  const any = () => new Proxy(function () {}, { get: (_, k) => k === Symbol.toPrimitive ? () => '' : any(), apply: () => any(), construct: () => any() });
  const vscode = new Proxy({}, {
    get: (_, k) => k === 'workspace' ? { workspaceFolders: [], getConfiguration: () => any() }
      : k === 'Uri' ? { file: p => ({ fsPath: p }), joinPath: (b, n) => ({ fsPath: path.join(b.fsPath, n) }) } : any(),
  });
  const load = Module._load;
  Module._load = function (id, ...rest) { return id === 'vscode' ? vscode : load.call(this, id, ...rest); };
  const file = path.join(root, 'out/extension.js');
  const m = new Module(file);
  m.filename = file;
  m.paths = Module._nodeModulePaths(path.dirname(file));
  m._compile(`${fs.readFileSync(file, 'utf8')}\n;exports.__internals={${names.join(',')}};`, file);
  return m.exports.__internals;
}

const { parseFrm, renderPreview, renderPreviewPage, findImage, imageDataUri } =
  loadExtension(['parseFrm', 'renderPreview', 'renderPreviewPage', 'findImage', 'imageDataUri']);
const bases = imageBases();

function page(file) {
  const model = parseFrm(fs.readFileSync(file, 'utf8'));
  for (const image of [...model.images, ...model.backgrounds]) {
    const hit = image.file && findImage(image.file, bases);
    image.resolvedSrc = hit ? imageDataUri(hit) : undefined;
  }
  const parts = renderPreview(model, {
    initialZoom: 1, initialActiveTab: undefined, initialGridOn: false, availableTriggerPrograms: [], showZoomControls: true,
    unindexed: { texts: 0, buttons: 0, fields: 0 }, mixedButtons: false, props: {},
  });
  return renderPreviewPage({ cspSource: "'self'" }, { fsPath: path.join(root, 'media') }, parts)
    .replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, '')
    .replace('<head>', '<head><script>window.acquireVsCodeApi=()=>({postMessage(){},getState(){},setState(){}});</script>');
}

/* global document, addEventListener, scrollX, scrollY */
/** Runs in the page: hides what only the editor shows, returns the form area and its elements. */
async function measure(frame) {
  if (document.readyState !== 'complete') await new Promise(r => addEventListener('load', r));
  await new Promise(r => setTimeout(r, 250));
  const style = document.createElement('style');
  style.textContent = '.field :is(input,select,textarea){color:transparent!important}.field ::placeholder{color:transparent!important}'
    + '[data-unindexed]{opacity:1!important;outline:0!important}.resize-handle{display:none!important}.not-drawn{opacity:0!important}';
  document.head.append(style);
  const area = document.querySelector('.form-area').getBoundingClientRect();
  const elements = [...document.querySelectorAll('.form-area :is(.text,.field,.push,.image,.preview,.box,.listview)')].map(e => {
    const r = e.getBoundingClientRect();
    const label = (e.innerText || '').replace(/\s+/g, ' ').replace('× ', '').slice(0, 30);
    const at = [r.x - area.x + frame.x, r.y - area.y + frame.y, r.width, r.height].map(v => Math.round(v * 10) / 10);
    return `${e.className.split(' ')[0]} "${label}" ${at.join(' ')}`;
  });
  return { clip: { x: area.x + scrollX, y: area.y + scrollY, width: area.width, height: area.height }, elements };
}

/** One headless Edge, driven over the DevTools protocol. */
async function startEdge() {
  const edge = spawn(EDGE, ['--headless', '--disable-gpu', '--allow-file-access-from-files', `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${work}/edge`, 'about:blank'], { stdio: 'ignore' });
  let version;
  for (let i = 0; i < 60 && !version; i++) {
    try { version = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json(); }
    catch { await new Promise(r => setTimeout(r, 200)); }
  }
  if (!version) { edge.kill(); throw new Error('Edge did not start'); }
  const ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise(r => { ws.onopen = r; });
  let id = 0;
  const waiting = new Map();
  ws.onmessage = e => {
    const d = JSON.parse(e.data), w = waiting.get(d.id);
    if (!w) return;
    waiting.delete(d.id);
    if (d.error) w.reject(new Error(d.error.message)); else w.resolve(d.result);
  };
  const send = (method, params = {}, sessionId = undefined) => new Promise((resolve, reject) => {
    waiting.set(++id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params, sessionId }));
  });
  return { send, stop: async () => { await send('Browser.close').catch(() => {}); edge.kill(); } };
}

async function shoot(send, file) {
  const base = `${work}/ours/${path.parse(file).name}`;
  fs.writeFileSync(base + '.html', page(file));
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  try {
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 1900, height: 1200, deviceScaleFactor: 1, mobile: false }, sessionId);
    await send('Page.navigate', { url: `file:///${base}.html` }, sessionId);
    await new Promise(r => setTimeout(r, 300));
    const r = await send('Runtime.evaluate', { expression: `(${measure})(${JSON.stringify(FRAME)})`, awaitPromise: true, returnByValue: true }, sessionId);
    if (!r.result.value) throw new Error(JSON.stringify(r).slice(0, 300));
    const { clip, elements } = r.result.value;
    const shot = await send('Page.captureScreenshot', { clip: { ...clip, scale: 1 }, captureBeyondViewport: true }, sessionId);
    fs.writeFileSync(base + '.png', Buffer.from(shot.data, 'base64'));
    fs.writeFileSync(base + '.txt', elements.join('\n') + '\n');
  } finally {
    await send('Target.closeTarget', { targetId });
  }
}

async function main() {
  fs.mkdirSync(work + '/ours', { recursive: true });
  const forms = work + '/forms', args = process.argv.slice(2);
  const files = args.length ? args.map(a => /\.\w+$/.test(a) ? path.resolve(a) : `${forms}/${a}.vxf`)
    : fs.existsSync(forms) ? fs.readdirSync(forms).filter(f => /\.vxf$/i.test(f)).map(f => `${forms}/${f}`) : [];
  if (!files.length) throw new Error('no forms in ' + forms);
  const { send, stop } = await startEdge();
  const queue = [...files];
  let failed = 0;
  await Promise.all(Array.from({ length: 8 }, async () => {
    for (let file; (file = queue.shift());) {
      try { await shoot(send, file); }
      catch (e) { failed++; console.log(path.basename(file), 'FAILED', e.message); }
    }
  }));
  await stop();
  console.log(`${files.length - failed} of ${files.length} drawn to ${work}/ours`);
  process.exit(failed ? 1 : 0);
}

main().catch(e => { console.error(e.message); process.exit(1); });
