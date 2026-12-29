// What Problems reports on the forms of the Vertex installation, to find false alarms after changing a check.
//   node scripts/vertex/problems.js             each kind of message: count, number of forms, text
//   node scripts/vertex/problems.js "row 0"     also every line whose message contains this
// Vertex's own forms (system) should have next to no errors. Run `npm run compile` first.
const fs = require('fs'), path = require('path');
const { findProblems } = require('../../out/diagnostics.js');

const root = process.env.VERTEX_ROOT || 'C:/vxbd320';
const filter = process.argv[2];

/** Every form in a folder. Forms often have no extension, so the content decides; setup and format files look alike. */
function* forms(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true, recursive: true })) {
    if (!e.isFile() || /\.(png|bmp|jpg|db2|prg|mac|vx|dll|exe|ico)$/i.test(e.name)) continue;
    const file = path.join(e.parentPath, e.name);
    if (fs.statSync(file).size > 300000) continue;
    const text = fs.readFileSync(file, 'latin1');
    if (text.includes('\0') || /#(SETUP|FORMAT)#/i.test(text)
      || !/^\s*(port_size|header|vxdbase_winstyle)\s*=/im.test(text)
      || !/^\s*(text|field|button|pushbutton)\s*(\(\d*\))?\s*=\s*\S/im.test(text)) continue;
    yield { file, lines: text.split(/\r?\n/) };
  }
}

for (const set of fs.readdirSync(root).filter(d => /^(custom|system$)/i.test(d))) {
  const dirs = ['forms', 'complibs'].map(d => path.join(root, set, d)).filter(d => fs.existsSync(d));
  const kinds = new Map();
  let count = 0;
  for (const dir of dirs) for (const { file, lines } of forms(dir)) {
    count++;
    for (const p of findProblems(lines)) {
      const kind = `${p.severity} ${p.message.replace(/"[^"]*"/g, '"_"').replace(/\d+(, \d+)*/g, '#').slice(0, 150)}`;
      const k = kinds.get(kind) ?? { n: 0, files: new Set() };
      k.n++;
      k.files.add(file);
      kinds.set(kind, k);
      if (filter && p.message.includes(filter)) console.log(`${file}:${p.startLine + 1}  ${lines[p.startLine].trim().slice(0, 130)}  => ${p.message.slice(0, 120)}`);
    }
  }
  if (!count) continue;
  console.log(`\n### ${set}: ${count} forms`);
  for (const [kind, k] of [...kinds].sort((a, b) => b[1].n - a[1].n)) console.log(String(k.n).padStart(5), String(k.files.size).padStart(4), kind);
}
