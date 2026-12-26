// Prints the GitHub release notes for HEAD: install steps, then the
// CHANGELOG_PREVIEW.md entries added since the previous v* tag.
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const REPO = path.resolve(__dirname, '..');
const CHANGELOG = 'CHANGELOG_PREVIEW.md';

const git = (...args) =>
    execFileSync('git', args, { cwd: REPO, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });

function previousTag() {
    try {
        return git('describe', '--tags', '--abbrev=0', '--match', 'v*', 'HEAD^').trim();
    } catch {
        return null; // first release
    }
}

// Every entry is one line, so entries added to an already released date
// section are found too. The date (##) and kind (###) headings are printed
// only above new entries.
function newEntries(current, previous) {
    const released = new Set(previous.split(/\r?\n/));
    const out = [];
    let date = null;
    let kind = null;
    for (const line of current.split(/\r?\n/)) {
        if (line.startsWith('## ')) {
            date = line;
            kind = null;
        } else if (line.startsWith('### ')) {
            kind = line;
        } else if (line.trim() && !line.startsWith('# ') && !released.has(line)) {
            if (date) {
                out.push('', date);
                date = null;
            }
            if (kind) {
                out.push('', kind, '');
                kind = null;
            }
            out.push(line);
        }
    }
    return out.join('\n').trim();
}

function main() {
    const tag = previousTag();
    const entries = tag
        ? newEntries(fs.readFileSync(path.join(REPO, CHANGELOG), 'utf8'), git('show', `${tag}:${CHANGELOG}`))
        : '';

    console.log(`**Install:** download the \`.vsix\` below. In VS Code or Cursor, open the Command Palette (Ctrl+Shift+P), run **Extensions: Install from VSIX...** and pick the file. Install a newer version the same way.

${entries || `See \`${CHANGELOG}\` for the changes.`}`);
}

if (require.main === module) {
    main();
}

module.exports = { newEntries };
