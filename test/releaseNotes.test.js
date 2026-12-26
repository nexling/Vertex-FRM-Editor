const test = require('node:test');
const assert = require('node:assert');
const { newEntries } = require('../scripts/release-notes.js');

const released = '# Changelog\n\n## 2026-01-01\n\n### Added\n\n- Old.\n\n### Fixed\n\n- Old fix.\n';

test('new entries keep their headings, also in a released date section', () => {
    const current = '# Changelog\r\n\r\n## 2026-01-02\r\n\r\n### Added\r\n\r\n- New.\r\n- Newer.\r\n\r\n'
        + '## 2026-01-01\r\n\r\n### Added\r\n\r\n- Old.\r\n\r\n### Fixed\r\n\r\n- Late fix.\r\n- Old fix.\r\n';
    assert.strictEqual(newEntries(current, released),
        '## 2026-01-02\n\n### Added\n\n- New.\n- Newer.\n\n## 2026-01-01\n\n### Fixed\n\n- Late fix.');
});

test('nothing new gives no notes', () => {
    assert.strictEqual(newEntries(released, released), '');
});
