// Temporary measurement: does a packed (store-like) extension come back by itself after runtime.reload()?
import { execFileSync } from 'node:child_process';
import { createHash, createPrivateKey, createPublicKey } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium } from '@playwright/test';

const root = mkdtempSync(path.join(tmpdir(), 'packed-'));
const ext = path.join(root, 'ext');
mkdirSync(ext);
writeFileSync(
  path.join(ext, 'manifest.json'),
  JSON.stringify({
    manifest_version: 3,
    name: 'Reload measurement',
    version: '1.0',
    permissions: ['storage'],
    background: { service_worker: 'sw.js' },
  }),
);
writeFileSync(path.join(ext, 'page.html'), '<title>page</title>');
writeFileSync(
  path.join(ext, 'sw.js'),
  `chrome.runtime.onInstalled.addListener((d) => log('onInstalled ' + d.reason));
   async function log(text) {
     const { lines = [] } = await chrome.storage.local.get('lines');
     await chrome.storage.local.set({ lines: [...lines, Date.now() + ' ' + text] });
   }
   (async () => {
     const { reopen } = await chrome.storage.local.get('reopen');
     if (!reopen) return;
     await chrome.storage.local.remove('reopen');
     await chrome.tabs.create({ url: 'page.html?reopened=' + (Date.now() - reopen) });
   })();`,
);
const exe = chromium.executablePath();
try {
  execFileSync(exe, ['--no-sandbox', `--pack-extension=${ext}`], { stdio: 'inherit' });
} catch (e) {
  console.log('pack exit', e.status);
}
const der = createPublicKey(createPrivateKey(readFileSync(`${ext}.pem`))).export({
  type: 'spki',
  format: 'der',
});
const id = [...createHash('sha256').update(der).digest('hex').slice(0, 32)]
  .map((c) => String.fromCharCode(97 + parseInt(c, 16)))
  .join('');
const server = createServer((req, res) => {
  console.log('server:', req.url.split('?')[0]);
  if (req.url.startsWith('/ext.crx')) {
    res.setHeader('content-type', 'application/x-chrome-extension');
    res.end(readFileSync(`${ext}.crx`));
  } else {
    res.setHeader('content-type', 'text/xml');
    res.end(
      `<?xml version='1.0'?><gupdate xmlns='http://www.google.com/update2/response' protocol='2.0'><app appid='${id}'><updatecheck codebase='http://127.0.0.1:8123/ext.crx' version='1.0'/></app></gupdate>`,
    );
  }
}).listen(8123);
const policy = path.join(root, 'policy.json');
writeFileSync(
  policy,
  JSON.stringify({ ExtensionInstallForcelist: [`${id};http://127.0.0.1:8123/update.xml`] }),
);
for (const dir of ['/etc/chromium', '/etc/opt/chrome', '/etc/opt/chrome_for_testing']) {
  execFileSync('sudo', ['mkdir', '-p', `${dir}/policies/managed`]);
  execFileSync('sudo', ['install', '-m', '644', policy, `${dir}/policies/managed/measure.json`]);
}
const ctx = await chromium.launchPersistentContext(path.join(root, 'profile'), {
  channel: 'chromium',
  headless: false,
  ignoreDefaultArgs: [
    '--disable-extensions',
    '--disable-background-networking',
    '--disable-component-update',
  ],
});
const page = await ctx.newPage();
let ok = false;
for (let i = 0; i < 40 && !ok; i++) {
  ok = await page.goto(`chrome-extension://${id}/page.html`).then(
    () => true,
    () => false,
  );
  if (!ok) await new Promise((r) => setTimeout(r, 1000));
}
console.log('installed:', ok, ctx.browser()?.version());
if (!ok) {
  console.log(
    'goto:',
    await page.goto(`chrome-extension://${id}/page.html`).catch((e) => e.message),
  );
  console.log(
    'expected id:',
    id,
    'workers:',
    ctx.serviceWorkers().map((w) => w.url()),
  );
  const admin = await ctx.newPage();
  await admin.goto('chrome://extensions');
  console.log(
    JSON.stringify(
      await admin.evaluate(() =>
        chrome.developerPrivate.getExtensionsInfo({ includeDisabled: true }),
      ),
    ).slice(0, 3000),
  );
  await admin.goto('chrome://policy');
  await admin.waitForTimeout(1500);
  console.log(
    await admin.evaluate(() => {
      const text = (n) =>
        (n.shadowRoot ? text(n.shadowRoot) : '') +
        [...n.childNodes]
          .map((c) =>
            c.nodeType === 3
              ? c.data.trim() + ' '
              : ['STYLE', 'SCRIPT'].includes(c.nodeName)
                ? ''
                : text(c),
          )
          .join('');
      return text(document.body).replace(/\s+/g, ' ').slice(0, 2500);
    }),
  );
}
if (ok) {
  console.log('location:', await page.evaluate(() => chrome.runtime.getManifest().version));
  await page.evaluate(() => chrome.storage.local.set({ reopen: Date.now() }));
  await page.evaluate(() => chrome.runtime.reload()).catch(() => null);
  for (const wait of [1000, 4000, 10000]) {
    await new Promise((r) => setTimeout(r, wait));
    console.log(
      `after ${wait} ms more:`,
      ctx.pages().map((p) => p.url()),
    );
  }
  const last = ctx.pages().find((p) => p.url().includes('reopened'));
  if (last) console.log(await last.evaluate(() => chrome.storage.local.get('lines')));
}
await ctx.close();
server.close();
