'use strict';
// Shared by browser-smoke.cjs and browser-phone.cjs: serves the repo and drives an installed Chromium browser over
// DevTools with Node 22+ built-ins. No npm packages or downloads. BROWSER can point at Chrome/Edge on other
// machines. Artifacts stay in .artifacts/.
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { spawn } = require('node:child_process');
const assert = require('node:assert/strict');
const ROOT = path.resolve(__dirname, '..');
const out = path.join(ROOT, '.artifacts');
fs.mkdirSync(out, { recursive: true });
const playwrightRoot = process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'ms-playwright');
const headless = playwrightRoot && fs.existsSync(playwrightRoot) ? fs.readdirSync(playwrightRoot)
  .filter(n => n.startsWith('chromium_headless_shell-')).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))
  .map(n => path.join(playwrightRoot, n, 'chrome-headless-shell-win64', 'chrome-headless-shell.exe')).find(p => fs.existsSync(p)) : null;
const browser = process.env.BROWSER || [
  headless,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/chromium', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].find(p => p && fs.existsSync(p));
assert.ok(browser, 'Set BROWSER to an installed Chromium executable');
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  const p = path.resolve(ROOT, '.' + decodeURIComponent(new URL(req.url, 'http://localhost').pathname));
  if (p !== ROOT && !p.startsWith(ROOT + path.sep)) { res.writeHead(403).end(); return; }
  fs.readFile(p === ROOT ? path.join(ROOT, 'index.html') : p, (err, data) => {
    if (err) { res.writeHead(404).end(); return; }
    res.setHeader('Content-Type', mime[path.extname(p)] || 'application/octet-stream'); res.end(data);
  });
});

async function connect(url) {
  const ws = new WebSocket(url), requests = new Map(), events = [], on = {};
  let id = 0;
  ws.addEventListener('message', e => {
    const x = JSON.parse(e.data);
    if (x.id) { const p = requests.get(x.id); requests.delete(x.id); if (x.error) p.reject(new Error(JSON.stringify(x.error))); else p.resolve(x.result); }
    else if (x.method === 'Runtime.exceptionThrown') events.push(x.params.exceptionDetails);
    else on[x.method]?.(x.params);
  });
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  return { events, on, close: () => ws.close(), send: (method, params = {}) => new Promise((resolve, reject) => {
    requests.set(++id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params }));
  }) };
}

// Runs test({ base, tab, evaluate, ready, sleep, out }) on a page opened at start; name keeps parallel runs apart.
// The Poki SDK never comes from the network: sdk is the script to serve instead, without it the request is refused, as
// an ad blocker would do.
module.exports = async function withBrowser(name, start, test, { sdk } = {}) {
  let child, tab;
  const killTimer = setTimeout(() => {
    console.error('FAIL: timed out after 5 minutes'); if (child) child.kill(); server.close(); process.exitCode = 1;
  }, 300000);
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    child = spawn(browser, ['--headless=new', '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
      '--autoplay-policy=no-user-gesture-required', '--enable-unsafe-swiftshader', '--use-angle=swiftshader',
      ...(process.getuid?.() === 0 ? ['--no-sandbox'] : []), // Chromium refuses to sandbox itself as root (containers)
      '--remote-debugging-port=0', `--user-data-dir=${path.join(out, 'profile-' + name)}`, 'about:blank'], { windowsHide: true });
    const endpoint = await new Promise((resolve, reject) => {
      let text = '';
      child.on('error', reject); child.on('exit', code => reject(new Error('Browser exited: ' + code + '\n' + text)));
      child.stderr.on('data', b => { text += b.toString(); const m = text.match(/DevTools listening on (ws:\/\/[^\s]+)/); if (m) resolve(m[1]); });
    });
    const origin = endpoint.replace(/^ws:/, 'http:').split('/devtools/')[0];
    const target = await (await fetch(origin + '/json/new?about:blank', { method: 'PUT' })).json();
    tab = await connect(target.webSocketDebuggerUrl);
    tab.outside = []; // адреса, к которым игра обращалась в сеть
    tab.on['Fetch.requestPaused'] = ({ requestId, request: { url } }) => tab.outside.push(url) && (sdk && url.startsWith('https://game-cdn.poki.com/')
      ? tab.send('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'text/javascript' }], body: Buffer.from(sdk).toString('base64') })
      : tab.send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' })).catch(() => { /* страница уже ушла */ });
    await tab.send('Runtime.enable'); await tab.send('Page.enable');
    await tab.send('Fetch.enable', { patterns: [{ urlPattern: 'https://*' }] });
    await tab.send('Page.navigate', { url: base + start });
    async function evaluate(expression) {
      const r = await tab.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
      return r.result.value;
    }
    async function ready(urlPath) {
      for (let tries = 0; tries < 100; tries++) {
        try { if (await evaluate(`location.pathname === ${JSON.stringify(urlPath)} && document.readyState === 'complete'`)) return; }
        catch (e) { if (!/context|navigat/i.test(e.message)) throw e; }
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      throw new Error('Page did not load: ' + urlPath);
    }
    const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
    await test({ base, tab, evaluate, ready, sleep, out });
  } finally {
    clearTimeout(killTimer); if (tab) tab.close(); if (child) child.kill(); server.close();
  }
};
