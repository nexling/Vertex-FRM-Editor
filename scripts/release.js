// Tests, packages and publishes a GitHub release with the .vsix, on this machine.
//   npm run release -- patch             (or minor, major, 1.2.3)
//   npm run release -- patch --dry-run   build and test, publish nothing
//
// Works in its own checkout (scratch/release, reused), so the .vsix can only
// hold committed files. Nothing is committed, tagged or pushed until the build
// and tests pass.
const { execFileSync, execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const REPO = path.resolve(__dirname, '..');
const WORK = path.join(REPO, 'scratch', 'release');

function fail(message) {
    console.error(`release: ${message}`);
    process.exit(1);
}

const read = (file, args, cwd = REPO) => execFileSync(file, args, { cwd, encoding: 'utf8' }).trim();
const run = (file, args, cwd = REPO) => execFileSync(file, args, { cwd, stdio: 'inherit' });

function shell(command) {
    console.log(`\n> ${command}`);
    execSync(command, { cwd: WORK, stdio: 'inherit' });
}

function checkRepo() {
    if (read('git', ['branch', '--show-current']) !== 'main') {
        fail('switch to main first');
    }
    if (read('git', ['status', '--porcelain'])) {
        fail('commit or stash your changes first');
    }
    run('gh', ['auth', 'status', '--active']);
    run('git', ['fetch', '--tags', 'origin', 'main']);
    if (read('git', ['rev-list', '--count', 'HEAD..origin/main']) !== '0') {
        fail('origin/main has commits you do not have; pull first');
    }
}

function prepareCheckout() {
    run('git', ['worktree', 'prune']);
    if (fs.existsSync(path.join(WORK, '.git'))) {
        const head = read('git', ['rev-parse', 'HEAD']);
        run('git', ['checkout', '--quiet', '--force', '--detach', head], WORK);
        run('git', ['clean', '-fdq'], WORK); // keeps ignored files; npm ci replaces node_modules
        // An old out/ could ship files whose source is gone.
        fs.rmSync(path.join(WORK, 'out'), { recursive: true, force: true });
        for (const name of fs.readdirSync(WORK).filter((name) => name.endsWith('.vsix'))) {
            fs.rmSync(path.join(WORK, name));
        }
    } else {
        run('git', ['worktree', 'add', '--quiet', '--detach', WORK, 'HEAD']);
    }
}

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const [bump, ...extra] = args.filter((arg) => arg !== '--dry-run');
if (extra.length || !/^(patch|minor|major|\d+\.\d+\.\d+)$/.test(bump || '')) {
    fail('usage: npm run release -- <patch|minor|major|x.y.z> [--dry-run]');
}

checkRepo();
prepareCheckout();

shell(`npm version ${bump} --no-git-tag-version`);
const { version } = JSON.parse(fs.readFileSync(path.join(WORK, 'package.json'), 'utf8'));
const tag = `v${version}`;
if (read('git', ['tag', '--list', tag])) {
    fail(`${tag} already exists`);
}

shell('npm ci');
shell('npm test');
shell('npm run package');

const vsix = fs.readdirSync(WORK).filter((name) => name.endsWith('.vsix'));
if (vsix.length !== 1) {
    fail(`expected one .vsix in ${WORK}, found ${vsix.length}`);
}
const vsixPath = path.join(WORK, vsix[0]);
if (dryRun) {
    console.log(`\nDry run: ${tag} built and tested, nothing published.\n${vsixPath}`);
    process.exit(0);
}

run('git', ['commit', '--quiet', '-m', tag, '--', 'package.json', 'package-lock.json'], WORK);
const commit = read('git', ['rev-parse', 'HEAD'], WORK);
run('git', ['merge', '--quiet', '--ff-only', commit]); // stops here if main moved meanwhile
run('git', ['tag', '-a', tag, '-m', tag, commit]);
const notes = path.join(REPO, 'scratch', 'release-notes.md');
fs.writeFileSync(notes, read('node', ['scripts/release-notes.js'], WORK));

const publish = ['release', 'create', tag, vsixPath, '--verify-tag', '--title', `Vertex FRM ${tag}`, '--notes-file', notes];
const push = ['push', '--atomic', 'origin', 'main', tag];
try {
    run('git', push);
    run('gh', publish);
} catch {
    const quote = (parts) => parts.map((part) => (part.includes(' ') ? `"${part}"` : part)).join(' ');
    fail(`${tag} is built, committed and tagged, but publishing failed. Finish with (skip the push if it went through):\n`
        + `  git ${quote(push)}\n  gh ${quote(publish)}`);
}
