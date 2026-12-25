/*
  Tests for open.cjs. Needs Playwright with Chromium, like the script itself.

    node --test .claude/skills/verify/open.test.cjs
*/
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');

// Serves each page body from its own folder and expects open.cjs to find the text on it.
// `pictures` says which screenshots are there afterwards: "old" is one left by an earlier run.
function open(pages, text = 'Hello', nodeArgs = []) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-test-'));
  const shots = path.join(dir, 'shots');
  try {
    fs.mkdirSync(shots);
    fs.mkdirSync(path.join(dir, 'site-private'));
    fs.writeFileSync(path.join(dir, 'site-private', 'note.txt'), 'NOTFORYOU');
    const targets = Object.entries(pages).map(([name, body]) => {
      fs.mkdirSync(path.join(dir, name));
      fs.writeFileSync(path.join(dir, name, 'index.html'), `<!doctype html>${body}`);
      fs.writeFileSync(path.join(shots, `${name}.png`), 'old');
      return `${name}=${path.join(dir, name)}::${text}`;
    });
    const script = path.join(__dirname, 'open.cjs');
    const run = spawnSync(process.execPath, [...nodeArgs, script, shots, ...targets], { encoding: 'utf8' });
    const pictures = {};
    for (const file of fs.readdirSync(shots)) {
      const old = fs.readFileSync(path.join(shots, file), 'latin1') === 'old';
      pictures[path.basename(file, '.png')] = old ? 'old' : 'new';
    }
    return { status: run.status, stdout: run.stdout, pictures };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('fails a page that freezes after it paints, and leaves no old picture of it', () => {
  const freeze = '<script>setTimeout(() => { for (;;); }, 1500);</script>';
  const { status, stdout, pictures } = open({ frozen: `<h1>Hello</h1>${freeze}` });
  assert.match(stdout, /^FAIL {2}frozen/m);
  assert.equal(status, 1);
  assert.deepEqual(pictures, {});
});

test('finds visible text when an earlier match is hidden', () => {
  const { status, stdout, pictures } = open({ menu: '<p hidden>Hello</p><h1>Hello</h1>' });
  assert.match(stdout, /^ok {4}menu/m);
  assert.equal(status, 0);
  assert.deepEqual(pictures, { menu: 'new' });
});

test('fails a page with a malformed URL and still reports the others', () => {
  const { status, stdout } = open({
    malformed: '<h1>Hello</h1><img src="100%.png">',
    good: '<h1>Hello</h1>',
  });
  assert.match(stdout, /^FAIL {2}malformed/m);
  assert.match(stdout, /^ok {4}good/m);
  assert.equal(status, 1);
});

test('serves only files inside the folder, not a neighbor whose name starts the same', () => {
  const ask = `<script>fetch('/..%2fsite-private/note.txt').then((r) => r.text()).then((t) => {
    document.body.innerHTML = t.includes('NOTFOR' + 'YOU') ? '<h1>Leaked</h1>' : '<h1>Hello</h1>';
  });</script>`;
  const { status, stdout } = open({ site: `<body></body>${ask}` });
  assert.match(stdout, /^ok {4}site/m);
  assert.equal(status, 0);
});

test('needs all of the text when it contains "::"', () => {
  const { status, stdout } = open({ part: '<h1>Hello</h1>', whole: '<h1>Hello::World</h1>' }, 'Hello::World');
  assert.match(stdout, /^FAIL {2}part/m);
  assert.match(stdout, /^ok {4}whole/m);
  assert.equal(status, 1);
});

test('closes each page, so a later batch does not share the CPU with an earlier one', () => {
  // Reports how many pages the browser still has when open.cjs closes it.
  const hook = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'open-hook-')), 'count.cjs');
  fs.writeFileSync(hook, `
    const { chromium } = require('playwright');
    const launch = chromium.launch.bind(chromium);
    chromium.launch = async (...args) => {
      const browser = await launch(...args);
      const close = browser.close.bind(browser);
      browser.close = () => {
        console.log('still open:', browser.contexts().flatMap((c) => c.pages()).length);
        return close();
      };
      return browser;
    };`);
  try {
    const page = '<h1>Hello</h1>';
    const { status, stdout } = open({ a: page, b: page, c: page, d: page }, 'Hello', ['--require', hook]);
    assert.match(stdout, /^still open: 0$/m);
    assert.equal(status, 0);
  } finally {
    fs.rmSync(path.dirname(hook), { recursive: true, force: true });
  }
});
