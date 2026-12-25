/*
  Open pages in headless Chromium at phone size, screenshot each, and fail on an
  uncaught error, a console error, or missing text.

    node open.cjs [--allow=<regex>] <outDir> <name>=<dir, file or URL>[::<text that must appear>] ...

  A directory is served over HTTP with index.html as the fallback (single-page apps).
  Look at the screenshots too: "ok" means no errors and the text was found, not
  that the page looks right.
*/
const { chromium } = require('playwright');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const args = process.argv.slice(2);
const allowArg = args.find((a) => a.startsWith('--allow='));
const allow = allowArg ? new RegExp(allowArg.slice('--allow='.length)) : null;
const [outDir, ...targets] = args.filter((a) => a !== allowArg);
if (!outDir || !targets.length) {
  console.error('usage: node open.cjs [--allow=<regex>] <outDir> <name>=<dir, file or URL>[::<text>] ...');
  process.exit(2);
}
fs.mkdirSync(outDir, { recursive: true });

const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.wasm': 'application/wasm',
};

function serve(dir) {
  const root = path.resolve(dir);
  const index = path.join(root, 'index.html');
  if (!fs.existsSync(index)) throw new Error(`${index} does not exist; build it first`);
  const server = http.createServer((req, res) => {
    let file = path.join(root, decodeURIComponent(req.url.split('?')[0]));
    if (!file.startsWith(root)) file = index;
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!fs.existsSync(file)) {
      if (path.extname(file)) { res.writeHead(404).end(); return; }
      file = index;
    }
    res.setHeader('content-type', TYPES[path.extname(file)] || 'application/octet-stream');
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((done) => server.listen(0, '127.0.0.1', () => done(`http://127.0.0.1:${server.address().port}/`)));
}

async function open(browser, target) {
  const cut = target.indexOf('=');
  const name = target.slice(0, cut);
  const [where, ...rest] = target.slice(cut + 1).split('::');
  const text = rest.join('::'); // the text itself may contain "::"
  const errors = [];
  let page;
  try {
    let url = where;
    if (!/^https?:/.test(where)) {
      url = fs.statSync(where).isDirectory() ? await serve(where) : `file://${path.resolve(where)}`;
    }
    page = await browser.newPage({ viewport: { width: 402, height: 874 } });
    const note = (message) => { if (!allow || !allow.test(message)) errors.push(message); };
    page.on('pageerror', (e) => note(e.message));
    page.on('console', (m) => { if (m.type() === 'error') note(`console: ${m.text()}`); });
    await page.goto(url, { timeout: 60000 });
    if (text) await page.getByText(text).first().waitFor({ timeout: 30000 });
    await page.waitForTimeout(3000);
  } catch (e) {
    errors.push(e.message.split('\n')[0]);
  }
  if (page) await page.screenshot({ path: path.join(outDir, `${name}.png`) }).catch(() => {});
  console.log(errors.length ? `FAIL  ${name}\n      ${[...new Set(errors)].slice(0, 5).join('\n      ')}` : `ok    ${name}`);
  return errors.length === 0;
}

(async () => {
  const browser = await chromium.launch();
  const results = [];
  // Three at a time: more than that starves WebGL and .NET pages of CPU.
  for (let i = 0; i < targets.length; i += 3) {
    results.push(...await Promise.all(targets.slice(i, i + 3).map((t) => open(browser, t))));
  }
  await browser.close();
  process.exit(results.every(Boolean) ? 0 : 1);
})();
