// All fixtures below are synthetic. The suite sends no personal notes anywhere.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { chromium, devices } = require('playwright');
const { createServer } = require('node:http');
const { readFile, mkdir } = require('node:fs/promises');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const transfer = require('../notes-transfer.js');
const root = path.resolve(__dirname, '..');
const note = (changes = {}) => ({ id: 'fixture1', book: 'phedre', b0: 7, s: 0, b1: 7, e: 0,
  quote: '', text: 'Тестовая заметка «Федра» 📖\nВторая строка', label: 'Акт I', pct: .01,
  created: 1000, updated: 2000, ...changes });
const initial = () => ({ notes: { fixture1: note() }, progress: { phedre: { a: 30, r: 45, pct: .2, t: 4000 } },
  last: 'phedre', lastT: 4000, fs: 19, splash: false, read: { gulliver: { t: 3000 } },
  del: [], cm: {}, bookmarks: { phedre: [7, 30] }, ink: { phedre: { t: 1, s: [] } } });
const json = notes => JSON.stringify({ format: 'polka-notes', version: 1,
  exportedAt: '2026-11-06T12:00:00Z', notes });
const books = { phedre: 100000, barthes: 100000, gulliver: 100000 };
let server, browser, base, previous = false, interruptUpdate = false, previousTheory = false;
const oldFiles = new Map(), oldTheoryFiles = new Map();
before(async () => {
  for (const name of ['index.html', 'pwa.js', 'pwa.css', 'sw.js']) {
    oldFiles.set(name, execFileSync('git', ['show', '99f7fd9:' + name], { cwd: root, maxBuffer: 8 * 1024 * 1024 }));
  }
  for (const name of ['index.html','pwa.js','pwa.css','theory-map.js','sw.js']) {
    oldTheoryFiles.set(name,execFileSync('git',['show','c4e6ac0:'+name],{cwd:root,maxBuffer:8*1024*1024}));
  }
  server = createServer(async (request, response) => {
    const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    const ssl = pathname.startsWith('/SSL/');
    const name = pathname.replace(ssl ? /^\/SSL\// : /^\/book-mixa-3\//, '') || 'index.html';
    const assetName = ssl && name.startsWith('icons/') ? name.slice(6) : name;
    const file = path.resolve(ssl ? path.join(root,'tests/fixtures/ssl') : root, assetName);
    if ((!ssl && !pathname.startsWith('/book-mixa-3/')) || !file.startsWith(root + path.sep)) {
      response.writeHead(404).end(); return;
    }
    if (interruptUpdate && name === 'notes-transfer.js') { response.writeHead(503).end(); return; }
    try {
      const data = !ssl && previousTheory && oldTheoryFiles.has(name) ? oldTheoryFiles.get(name) : !ssl && previous && oldFiles.has(name) ? oldFiles.get(name) : await readFile(file);
      const type = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
        '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml' }[path.extname(name)] || 'application/octet-stream';
      response.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' }).end(data);
    } catch (_) { response.writeHead(404).end(); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}/book-mixa-3/`;
  browser = await chromium.launch({ executablePath: process.env.POLKA_CHROMIUM_PATH || undefined,
    headless: true, args: ['--no-sandbox'] });
});
after(async () => {
  if (browser) await browser.close();
  if (server) await new Promise(resolve => server.close(resolve));
});
async function contextFor(options, state = initial()) {
  const context = await browser.newContext({ ...options, acceptDownloads: true });
  // Avoid font requests in tests and catch any attempt to initialise cloud APIs.
  await context.route(/^https?:\/\/(?!127\.0\.0\.1:)/, route => route.abort());
  await context.addInitScript(({ key, state }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(state));
    window.__cloudCalls = 0;
    window.claude = { use() { window.__cloudCalls++; throw new Error('Cloud access must stay disabled'); } };
  }, { key: transfer.STORAGE_KEY, state });
  return context;
}
async function ready(page) {
  await page.goto(base);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.reload();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
}
const saved = page => page.evaluate(key => JSON.parse(localStorage.getItem(key)), transfer.STORAGE_KEY);
const rawSaved = page => page.evaluate(key => localStorage.getItem(key), transfer.STORAGE_KEY);
async function openSettings(page) {
  if (!await page.locator('#app-settings').count()) return;
  if (!await page.locator('#app-settings').evaluate(el => el.open)) {
    const gear = page.locator('[data-settings-open]:visible');
    if (await gear.count()) await gear.first().click();
    else await page.locator('#btn-aa').click();
  }
}
async function choose(page, text, filename = 'polka-notes.json') {
  await openSettings(page);
  const picker = page.waitForEvent('filechooser');
  await page.locator('[data-notes-import]').click();
  await (await picker).setFiles({ name: filename, mimeType: 'application/json', buffer: Buffer.from(text) });
}
async function apply(page, mode = 'merge', accept = true) {
  await page.locator('#notes-import-dialog[open]').waitFor();
  await page.locator(`input[name="notes-import-mode"][value="${mode}"]`).check();
  page.once('dialog', dialog => accept ? dialog.accept() : dialog.dismiss());
  await page.locator('#notes-import-apply').click();
}
async function download(page, selector) {
  await openSettings(page);
  const waiting = page.waitForEvent('download');
  await page.locator(selector).click();
  const file = await waiting;
  assert.match(file.suggestedFilename(), /^polka-notes-.*\.json$/);
  const text = await readFile(await file.path(), 'utf8');
  await page.evaluate(() => document.querySelector('#app-settings')?.close());
  return text;
}

for (const [name, options] of [
  ['Windows Chrome/Edge viewport', { viewport: { width: 1365, height: 900 },
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Safari/537.36' }],
  ['Android Chrome touch viewport', devices['Pixel 7']]
]) test(name + ': export/import, confirmation, recovery and offline reading', { timeout: 120000 }, async () => {
  previous = false; interruptUpdate = false;
  const context = await contextFor(options);
  try {
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await ready(page);
    const original = await saved(page);
    const exported = await download(page, '[data-notes-export]');
    assert.deepEqual(transfer.parseBackup(exported, books), [note()]);
    assert.equal(await page.evaluate(() => window.__cloudCalls), 0);
    // Every following file operation must work with the network disconnected.
    await context.setOffline(true);
    const initialRaw = await rawSaved(page);
    await choose(page, '{broken');
    await page.waitForFunction(() => document.querySelector('#notes-transfer-status').textContent.includes('JSON.'));
    assert.equal(await rawSaved(page), initialRaw);
    await choose(page, json([note({ id: 'bad"id' })]));
    await page.waitForFunction(() => document.querySelector('#notes-transfer-status').textContent.includes('идентификатор'));
    assert.equal(await rawSaved(page), initialRaw);
    const incoming = json([note({ text: 'Изменено на другом устройстве' }), note({ id: 'fixture2', text: 'Новая заметка' })]);
    await choose(page, incoming);
    await page.locator('#notes-import-dialog[open]').waitFor();
    await page.locator('#notes-import-cancel').click();
    assert.equal(await rawSaved(page), initialRaw);
    assert.equal(await page.evaluate(key => localStorage.getItem(key), transfer.BACKUP_KEY), null);
    await choose(page, incoming);
    await apply(page, 'replace', false);
    assert.equal(await rawSaved(page), initialRaw);
    await apply(page);
    await page.locator('#notes-import-dialog[open]').waitFor({ state: 'hidden' });
    const merged = await saved(page);
    assert.equal(Object.keys(merged.notes).length, 3);
    assert.equal(merged.notes.fixture1.text, note().text);
    const { notes: ignored1, ...other1 } = original;
    const { notes: ignored2, ...other2 } = merged;
    assert.deepEqual(other2, other1, 'progress, bookmarks, comments and preferences are unchanged');
    await choose(page, incoming);
    await apply(page);
    assert.equal(Object.keys((await saved(page)).notes).length, 3);
    await page.reload();
    await openSettings(page);
    await page.locator('[data-notes-backup]:visible').waitFor();
    assert.equal(transfer.parseBackup(await download(page, '[data-notes-export]'), books).length, 3);
    await choose(page, json([note({ id: 'replacement', text: 'Замена' })]));
    await apply(page, 'replace');
    assert.deepEqual(Object.keys((await saved(page)).notes), ['replacement']);
    const recovery = await download(page, '[data-notes-backup]');
    assert.equal(transfer.parseBackup(recovery, books).length, 3);
    await choose(page, recovery);
    await apply(page, 'replace');
    assert.equal(Object.keys((await saved(page)).notes).length, 3);
    // Malformed or unreadable storage must not silently erase existing notes.
    await choose(page, exported);
    await page.evaluate(key => {
      const setItem = Storage.prototype.setItem;
      window.__restoreStorage = () => { Storage.prototype.setItem = setItem; };
      Storage.prototype.setItem = function(k, v) { if (k === key) throw new DOMException('full', 'QuotaExceededError'); return setItem.call(this, k, v); };
    }, transfer.BACKUP_KEY);
    const beforeQuota = await rawSaved(page);
    await apply(page);
    await page.waitForFunction(() => document.querySelector('#notes-import-error').textContent.includes('резервную копию'));
    assert.equal(await rawSaved(page), beforeQuota);
    await page.evaluate(() => window.__restoreStorage());
    await page.locator('#notes-import-cancel').click();
    await page.locator('[data-go="notes"]').first().click();
    await page.locator('#nlist .ncard').first().waitFor();
    assert.equal(await page.locator('#nlist .ncard').count(), 3);
    await page.locator('[data-na="open"]').first().click();
    await page.locator('#book .page').first().waitFor({ state: 'attached' });
    await page.locator('#btn-bnotes').click();
    await page.locator('#bn-list .bn-item').first().waitFor();
    assert.equal(await page.locator('#bn-list .bn-item').count(), 3);
    assert.equal(await page.evaluate(() => window.__cloudCalls), 0);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('update from the original PWA: interrupted install, confirmation, activation and offline files', { timeout: 120000 }, async () => {
  previous = true;
  const context = await contextFor({ viewport: { width: 1280, height: 900 } });
  try {
    const page = await context.newPage();
    await ready(page);
    assert.equal(await page.locator('[data-notes-export]').count(), 0);
    const originalRaw = await rawSaved(page);
    previous = false; interruptUpdate = true;
    await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.getRegistration();
      window.__failedInstall = new Promise(resolve => reg.addEventListener('updatefound', () => {
        const worker = reg.installing;
        worker.addEventListener('statechange', () => { if (worker.state === 'redundant') resolve(true); });
      }, { once: true }));
      await reg.update();
      await window.__failedInstall;
    });
    await context.setOffline(true);
    await page.reload();
    assert.equal(await page.locator('[data-notes-export]').count(), 0);
    assert.equal(await rawSaved(page), originalRaw);
    interruptUpdate = false;
    await context.setOffline(false);
    await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
    await page.waitForFunction(async () => !!(await navigator.serviceWorker.getRegistration()).waiting);
    page.once('dialog', dialog => dialog.accept());
    await page.getByRole('button', { name: 'Обновить', exact: true }).click();
    await page.locator('[data-notes-export]').waitFor({state:'attached'});
    await page.waitForFunction(() => !!window.__BOOKS?.barthes);
    assert.equal(await rawSaved(page), originalRaw);
    await context.setOffline(true);
    await page.reload();
    assert.deepEqual(transfer.parseBackup(await download(page, '[data-notes-export]'), books), [note()]);
    await choose(page, json([note({ id: 'afterUpdate' })]));
    await apply(page);
    assert.equal(Object.keys((await saved(page)).notes).length, 2);
    const caches = await page.evaluate(() => window.caches.keys());
    assert.equal(caches.filter(name => name.startsWith('polka-offline-')).length, 1);
  } finally { previous = false; interruptUpdate = false; await context.close(); }
});

test('fresh device imports an exported file without progress or bookmarks from the source device', { timeout: 60000 }, async () => {
  const context = await contextFor({ viewport: { width: 1280, height: 900 } }, { notes: {}, splash: false });
  try {
    const page = await context.newPage();
    await ready(page);
    await context.setOffline(true);
    await choose(page, json([note()]));
    await apply(page);
    const data = await saved(page);
    assert.deepEqual(data.notes.fixture1, note());
    assert.deepEqual(data.progress, {});
    assert.equal(data.bookmarks, undefined);
  } finally { await context.close(); }
});

test('desktop restores and highlights a quoted note with reversed offsets in the backup', { timeout: 60000 }, async () => {
  const context = await contextFor({ viewport: { width: 1365, height: 900 } });
  try {
    const page = await context.newPage();
    await ready(page);
    await context.setOffline(true);
    const corrected = note({ id: 'reversed', b0: 1, b1: 1, s: 4, e: 12, quote: 'еще одна' });
    const backup = JSON.parse(json([{ ...corrected, s: corrected.e, e: corrected.s }]));
    await choose(page, JSON.stringify({ ...backup, version: 2, read: {}, quoteRatings: {} }));
    await page.waitForFunction(() => document.querySelector('#notes-import-dialog').open ||
      document.querySelector('#notes-transfer-status').textContent.includes('Некорректный диапазон'));
    assert.ok(await page.locator('#notes-import-dialog').evaluate(dialog => dialog.open),
      await page.locator('#notes-transfer-status').textContent());
    await apply(page);
    assert.deepEqual((await saved(page)).notes, { fixture1: note(), reversed: corrected });
    await page.goto(`${base}#phedre@1`);
    const highlight = page.locator('#book mark[data-note="reversed"]');
    await highlight.waitFor({ state: 'attached' });
    assert.equal(await highlight.textContent(), corrected.quote);
  } finally { await context.close(); }
});

test('desktop import keeps progress saved by the reader while the preview is open', { timeout: 60000 }, async () => {
  const context = await contextFor({ viewport: { width: 1365, height: 900 } });
  try {
    const page = await context.newPage();
    await ready(page);
    await page.goto(`${base}#phedre`);
    await page.locator('#book .page').first().waitFor({ state: 'attached' });
    await choose(page, json([note({ id: 'portable' })]));
    await page.locator('#notes-import-dialog[open]').waitFor();
    await page.locator('#notes-import-apply').focus();
    const beforeResize = (await saved(page)).progress.phedre.t;
    await page.setViewportSize({ width: 1050, height: 760 });
    await page.waitForFunction(({ key, beforeResize }) =>
      JSON.parse(localStorage.getItem(key)).progress.phedre.t > beforeResize,
    { key: transfer.STORAGE_KEY, beforeResize });
    const latestProgress = (await saved(page)).progress;
    await apply(page);
    assert.equal(await page.locator('#notes-import-error').textContent(), '');
    const result = await saved(page);
    assert.deepEqual(result.notes.portable, note({ id: 'portable' }));
    assert.deepEqual(result.progress, latestProgress);
  } finally { await context.close(); }
});

for (const [name, options] of [
  ['desktop', { viewport: { width: 1365, height: 900 } }],
  ['android', devices['Pixel 7']]
]) test(`Barthes on ${name}: full anthology, navigation, table, notes and offline persistence`, { timeout: 180000 }, async () => {
  const context = await contextFor(options);
  try {
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const screenshot = async suffix => {
      if (!process.env.POLKA_SCREENSHOT_DIR) return;
      await mkdir(process.env.POLKA_SCREENSHOT_DIR, { recursive: true });
      await page.screenshot({ path: path.join(process.env.POLKA_SCREENSHOT_DIR, `barthes-${name}-${suffix}.png`) });
    };
    await ready(page);
    const original = await saved(page);
    await page.locator('#home nav [data-go="theory"]').click();
    const card = page.locator('#theory-slot [data-go="barthes"]');
    await card.waitFor();
    assert.equal(await card.count(), 1);
    await card.scrollIntoViewIfNeeded();
    await screenshot('shelf');
    await context.setOffline(true);
    await card.click();
    await page.locator('#book .page').first().waitFor({ state: 'attached' });
    assert.ok(await page.locator('#book .page').count() > 50);
    assert.equal(await page.locator('#toc-list .toc-i').count(), 36);
    await screenshot('title');
    await page.locator('#btn-toc').click();
    await page.locator('#toc-list .toc-i').filter({ hasText: 'Смерть автора' }).click();
    const visibleText = await page.locator('#book .page:not([hidden])').allTextContents();
    assert.ok(visibleText.join('\n').includes('Смерть автора'));
    await page.locator('#btn-search').click();
    await page.locator('#sr-q').fill('рождение читателя');
    await page.locator('#sr-list .sr-hit').first().waitFor();
    await page.locator('#sr-list .sr-hit').first().click();
    await page.locator('#btn-pnote').click();
    await page.locator('#ed-text').fill('Синтетическая заметка к Барту');
    await page.locator('#ed-save').click();
    const annotated = await saved(page);
    assert.equal(Object.values(annotated.notes).filter(n => n.book === 'barthes').length, 1);
    assert.deepEqual(annotated.progress.phedre, original.progress.phedre);
    assert.deepEqual(annotated.bookmarks, original.bookmarks);
    assert.deepEqual(annotated.notes.fixture1, original.notes.fixture1);
    const tableIndex = await page.evaluate(() => window.__BOOKS.barthes.b.findIndex(b => b[0] === 'table'));
    await page.evaluate(i => { location.hash = 'barthes@' + i; }, tableIndex);
    const table = page.locator(`#book [data-i="${tableIndex}"] table:visible`);
    await table.waitFor();
    assert.equal(await table.locator('tr').count(), 3);
    const fits = await table.evaluate(el => {
      const r = el.getBoundingClientRect(), body = el.closest('.pg-body').getBoundingClientRect();
      return r.left >= body.left - 1 && r.right <= body.right + 1;
    });
    assert.equal(fits, true, 'the original diagram must fit the reader column');
    await screenshot('table');
    await page.evaluate(() => { location.hash = ''; });
    const exported = await download(page, '[data-notes-export]');
    assert.equal(transfer.parseBackup(exported, books).filter(n => n.book === 'barthes').length, 1);
    await choose(page, exported);
    await apply(page);
    assert.equal(Object.keys((await saved(page)).notes).length, 2);
    await page.reload();
    const restored = await saved(page);
    assert.equal(Object.values(restored.notes).filter(n => n.book === 'barthes').length, 1);
    assert.ok(restored.progress.barthes.a > 0);
    assert.deepEqual(restored.progress.phedre, original.progress.phedre);
    assert.equal(await page.evaluate(() => window.__cloudCalls), 0);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

for (const [name, options] of [
  ['desktop', {viewport:{width:1365,height:900}}],
  ['android', devices['Pixel 7']]
]) test(`Shelf selection and settings on ${name}: routes, history, keyboard and offline use`, {timeout:120000}, async () => {
  const context = await contextFor(options);
  try {
    const page = await context.newPage();
    const errors=[]; page.on('pageerror', e=>errors.push(e.message));
    await ready(page);
    const before=await saved(page);
    assert.equal(await page.locator('.shelf-choice').count(),8);
    assert.equal(await page.locator('#home .book').count(),0);
    assert.equal(await page.locator('#home [data-notes-export]').count(),0);
    await context.setOffline(true);
    for(const [id,slot] of [['classic','classic-slot'],['goethe','goethe-slot'],['gozzi','gz-slot'],['xx','xx-slot'],['euripides','eur-slot'],['pushkin','pushkin-slot'],['homer','homer-slot']]) {
      await page.locator(`[data-go="shelf/${id}"]`).click();
      await page.waitForURL(`**/#shelf/${id}`);
      await page.locator('#'+slot).waitFor();
      assert.equal(await page.locator('#shelf-picker').isVisible(),false);
      assert.equal(await page.locator('#'+slot).isVisible(),true);
      assert.equal(await page.locator('#home .shelf-choice').count(),0);
      await page.reload();
      assert.equal(await page.locator('#'+slot).isVisible(),true);
      await page.locator('#shelf-navigation [data-go="home"]').click();
      await page.locator('.shelf-choice').first().waitFor();
    }
    await page.locator('#home nav [data-go="theory"]').click();
    await page.locator('#theory-slot').waitFor();
    assert.equal(await page.locator('#shelf-picker').isVisible(),false);
    assert.equal(await page.locator('#home .home-tools').isVisible(),false);
    await page.locator('#theory-slot [data-go="barthes"]').click();
    await page.locator('#book .page').first().waitFor({state:'attached'});
    await page.locator('#btn-aa').click();
    assert.equal(await page.locator('#app-settings').isVisible(),true);
    assert.equal(await page.locator('#aa-panel').isVisible(),true);
    await page.locator('#fs-inc').click();
    assert.equal((await saved(page)).fs,before.fs+1);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#app-settings').isVisible(),false);
    await page.locator('#reader [data-go="home"]').click();
    await page.waitForURL('**/#theory');
    await page.goBack();
    await page.waitForURL('**/#barthes');
    await page.goForward();
    await page.waitForURL('**/#theory');
    await openSettings(page);
    await page.locator('[data-splash-tog]').click();
    assert.equal((await saved(page)).splash,true);
    await page.locator('[data-splash-tog]').click();
    await page.locator('[data-settings-close]').click();
    assert.deepEqual((await saved(page)).notes,before.notes);
    assert.deepEqual((await saved(page)).progress.phedre,before.progress.phedre);
    assert.deepEqual(errors,[]);
    if(process.env.POLKA_SCREENSHOT_DIR) {
      await page.locator('#home .tabs [data-go="home"]').click();
      await mkdir(process.env.POLKA_SCREENSHOT_DIR,{recursive:true});
      await page.screenshot({path:path.join(process.env.POLKA_SCREENSHOT_DIR,`shelves-${name}.png`)});
      await openSettings(page);
      await page.screenshot({path:path.join(process.env.POLKA_SCREENSHOT_DIR,`settings-${name}.png`)});
    }
  } finally { await context.close(); }
});

for (const [name, options] of [
  ['desktop', {viewport:{width:1365,height:900}}],
  ['android', devices['Pixel 7']]
]) test(`Manual day/night theme on ${name}: system override, shelf and reader, offline persistence`, {timeout:120000}, async () => {
  const context = await contextFor({...options, colorScheme:'dark'});
  try {
    const page = await context.newPage();
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await ready(page);
    const rootTheme = () => page.locator('html').getAttribute('data-theme');
    const paper = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--parchment').trim());
    assert.equal(await rootTheme(), null);
    assert.equal(await paper(), '#1d1712');
    const before = await rawSaved(page);
    await openSettings(page);
    const day = page.locator('[data-theme-choice="light"]');
    const night = page.locator('[data-theme-choice="dark"]');
    const auto = page.locator('[data-theme-choice="auto"]');
    assert.equal(await auto.getAttribute('aria-pressed'), 'true');
    assert.ok(await day.isVisible());
    await day.click();
    assert.equal(await rootTheme(), 'light');
    assert.equal(await paper(), '#e6d8b8');
    assert.equal(await day.getAttribute('aria-pressed'), 'true');
    assert.equal(await auto.getAttribute('aria-pressed'), 'false');
    assert.equal(await rawSaved(page), before);
    await page.locator('[data-settings-close]').click();
    await context.setOffline(true);
    await page.reload();
    assert.equal(await paper(), '#e6d8b8');
    assert.equal(await rootTheme(), 'light');
    await page.goto(`${base}#phedre`);
    await page.locator('#book .page').first().waitFor({state:'attached'});
    await page.locator('#btn-aa').click();
    assert.ok(await night.isVisible());
    assert.equal(await day.getAttribute('aria-pressed'), 'true');
    await page.emulateMedia({colorScheme:'light'});
    const beforeReaderChange = await rawSaved(page);
    await night.click();
    assert.equal(await paper(), '#1d1712');
    assert.equal(await night.getAttribute('aria-pressed'), 'true');
    assert.equal(await rawSaved(page), beforeReaderChange);
    await page.reload();
    assert.equal(await rootTheme(), 'dark');
    assert.equal(await paper(), '#1d1712');
    await page.locator('#btn-aa').click();
    await auto.click();
    assert.equal(await rootTheme(), null);
    assert.equal(await paper(), '#e6d8b8');
    await page.emulateMedia({colorScheme:'dark'});
    assert.equal(await paper(), '#1d1712');
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('Remembered export folder: actual filesystem writes, reload, revoked permission and reset', {timeout:90000}, async () => {
  const context=await contextFor({viewport:{width:1280,height:900}});
  await context.addInitScript(() => {
    window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('polka-test-exports',{create:true});
  });
  try {
    const page=await context.newPage(); await ready(page); await context.setOffline(true);
    const original=await saved(page);
    await openSettings(page);
    await page.locator('#notes-folder-choose').click();
    await page.waitForFunction(()=>document.querySelector('#notes-folder-status').textContent.includes('polka-test-exports'));
    await page.locator('[data-notes-export]').click();
    await page.waitForFunction(()=>document.querySelector('#notes-transfer-status').textContent.includes('JSON-копия сохранена'));
    const files=await page.evaluate(async()=>{
      const dir=await (await navigator.storage.getDirectory()).getDirectoryHandle('polka-test-exports');
      const result=[];for await(const [name,handle] of dir.entries()) result.push({name,text:await (await handle.getFile()).text()});return result;
    });
    assert.equal(files.length,1);assert.deepEqual(transfer.parseBackup(files[0].text,books),[note()]);
    await page.reload();await openSettings(page);
    await page.waitForFunction(()=>document.querySelector('#notes-folder-status').textContent.includes('polka-test-exports'));
    await page.evaluate(()=>{FileSystemDirectoryHandle.prototype.queryPermission=async()=> 'denied';});
    await page.locator('[data-notes-export]').click();
    await page.waitForFunction(()=>document.querySelector('#notes-transfer-status').textContent.includes('Доступ к папке не разрешён'));
    assert.deepEqual((await saved(page)).notes,original.notes);
    await page.reload();await openSettings(page);
    await page.waitForFunction(()=>document.querySelector('#notes-folder-status').textContent.includes('polka-test-exports'));
    await page.evaluate(()=>{FileSystemDirectoryHandle.prototype.getFileHandle=async()=>{throw new DOMException('full','QuotaExceededError');};});
    await page.locator('[data-notes-export]').click();
    await page.waitForFunction(()=>document.querySelector('#notes-transfer-status').textContent.includes('Не удалось записать JSON'));
    assert.deepEqual((await saved(page)).notes,original.notes);
    await page.locator('#notes-folder-reset').click();
    await page.waitForFunction(()=>document.querySelector('#notes-folder-reset').hidden);
    assert.deepEqual(transfer.parseBackup(await download(page,'[data-notes-export]'),books),[note()]);
    await page.reload();await openSettings(page);
    assert.equal(await page.locator('#notes-folder-reset').isVisible(),false);
  }finally{await context.close();}
});

test('Unsupported folder selection keeps ordinary JSON downloads available', {timeout:60000},async()=>{
  const context=await contextFor(devices['Pixel 7']);
  await context.addInitScript(()=>{window.showDirectoryPicker=undefined;});
  try{
    const page=await context.newPage();await ready(page);await context.setOffline(true);await openSettings(page);
    assert.equal(await page.locator('#notes-folder-choose').isVisible(),false);
    assert.match(await page.locator('#notes-folder-status').innerText(),/не поддерживает закрепление/);
    assert.deepEqual(transfer.parseBackup(await download(page,'[data-notes-export]'),books),[note()]);
  }finally{await context.close();}
});

test('Two installed-app identities on one origin stay separate, including offline caches and stored data', {timeout:90000},async()=>{
 const context=await contextFor({viewport:{width:1280,height:900}});
 try {
  const polka=await context.newPage();await ready(polka);
  const ssl=await context.newPage();await ssl.goto(base.replace('/book-mixa-3/','/SSL/'));
  await ssl.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));await ssl.reload();
  const polkaSession=await context.newCDPSession(polka),sslSession=await context.newCDPSession(ssl);
  const a=await polkaSession.send('Page.getAppManifest'),b=await sslSession.send('Page.getAppManifest');
  const ma=JSON.parse(a.data),mb=JSON.parse(b.data);
  assert.equal(ma.id,'/book-mixa-3/');assert.equal(mb.id,'/SSL/');
  assert.notEqual(new URL(ma.id,base).href,new URL(mb.id,base).href);
  if(a.manifest?.id && b.manifest?.id) assert.notEqual(a.manifest.id,b.manifest.id);
  const scopeA=await polka.evaluate(()=>navigator.serviceWorker.controller.scriptURL);
  const scopeB=await ssl.evaluate(()=>navigator.serviceWorker.controller.scriptURL);
  assert.match(scopeA,/\/book-mixa-3\/sw.js$/);assert.match(scopeB,/\/SSL\/sw.js$/);
  await ssl.evaluate(()=>localStorage.setItem('noun-v2',JSON.stringify({test:'keep-ssl-progress'})));
  const before=await saved(polka);
  // Simulate an existing SSL installation with its old cached identity.
  await ssl.evaluate(async()=>{
   const names=await caches.keys();const cache=await caches.open(names.find(n=>n.startsWith('ssl-study:')));
   const url=new URL('manifest.webmanifest',location.href);
   const old=await (await cache.match(url)).json();old.id='./';
   await cache.put(url,new Response(JSON.stringify(old),{headers:{'Content-Type':'application/manifest+json'}}));
   const reg=await navigator.serviceWorker.register('./sw.js?identity-update',{scope:'./'});
   if(reg.waiting) return;
   await new Promise(resolve=>{
    const watch=()=>{const w=reg.installing;if(!w)return;const check=()=>{if(w.state==='installed'||w.state==='activated')resolve();};w.addEventListener('statechange',check);check();};
    reg.addEventListener('updatefound',watch);watch();
   });
  });
  await context.setOffline(true);await polka.reload();await ssl.reload();
  assert.equal(await ssl.locator('h1').innerText(),'Старославянский язык');
  assert.equal(await polka.locator('.shelf-choice').count(),8);
  assert.deepEqual((await saved(polka)).notes,before.notes);
  assert.equal(await ssl.evaluate(()=>JSON.parse(localStorage.getItem('noun-v2')).test),'keep-ssl-progress');
  const names=await polka.evaluate(()=>caches.keys());
  assert.ok(names.some(n=>n.startsWith('polka-offline-')));
  assert.ok(names.some(n=>n.startsWith('ssl-study:')));
  const cached=await ssl.evaluate(async()=>{
   const names=await caches.keys();const cache=await caches.open(names.find(n=>n.startsWith('ssl-study:')));
   return (await (await cache.match(new URL('manifest.webmanifest',location.href))).json()).id;
  });
  assert.equal(cached,'/SSL/');
 }finally{await context.close();}
});

test('theory SVG maps: fullscreen, four modes, sources and offline use', { timeout: 120000 }, async () => {
  previous = false; interruptUpdate = false;
  const context = await contextFor(devices['Pixel 7'], { notes: {}, splash: false });
  try {
    const page = await context.newPage(); const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await ready(page); await context.setOffline(true);
    for (const [id, group] of [['frye','F1'],['ne','A1'],['barthes','B3']]) {
      await page.evaluate(id => { location.hash = id; }, id);
      await page.waitForFunction(id => document.body.dataset.book === id, id);
      await page.locator('.theory-open').click();
      const dialog=page.locator('.tm');await dialog.waitFor({state:'visible'});
      const bounds=await dialog.boundingBox();
      assert.equal(Math.round(bounds.width),page.viewportSize().width);
      assert.equal(Math.round(bounds.height),page.viewportSize().height);
      assert.equal(await dialog.locator('.tm-card').isVisible(),false);
      assert.ok(await dialog.locator('.tm-svg circle.outer').count());
      await dialog.locator('[data-group]').selectOption(group);
      await dialog.locator('[data-mode="topics"]').click();
      assert.ok(await dialog.locator('.tm-svg [data-kind="topic"]').count());
      assert.ok(await dialog.locator('.tm-svg .edge-hit').count());
      await dialog.locator('[data-list]').first().click();
      await dialog.locator('.tm-list button[data-kind="relation"]').first().click();
      assert.ok(await dialog.locator('.tm-card [data-source]').count());
      await dialog.locator('.tm-list [data-list]').click();
      await dialog.locator('[data-mode="works"]').click();
      await dialog.locator('[data-mode="claims"]').click();
      assert.ok(await dialog.locator('.tm-svg .tm-structural').count());
      await dialog.locator('[data-close]').click();
    }
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('theory SVG ink: world coordinates, pan, zoom, eraser, undo and legacy preservation', {timeout:120000}, async()=>{
  previous=false;interruptUpdate=false;
  const context=await contextFor({viewport:{width:1440,height:960}},initial());
  try{
    const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await ready(page);await context.setOffline(true);
    const legacy=JSON.stringify({'frye:thoughts:overview':[{color:'cin',width:3,points:[[200,200],[1000,1000]]}]});
    await page.evaluate(value=>{localStorage.setItem('polka-theory-ink-v1',value);location.hash='frye';},legacy);
    await page.locator('.theory-open').click();const dialog=page.locator('.tm');await dialog.waitFor({state:'visible'});
    const notesBefore=(await saved(page)).notes;
    const canvas=dialog.locator('.tm-svg');const r=await canvas.boundingBox();
    await dialog.locator('[data-tool="pen"]').click();await dialog.locator('[data-color="cin"]').click();
    await page.mouse.move(r.x+100,r.y+100);await page.mouse.down();await page.mouse.move(r.x+180,r.y+160,{steps:8});await page.mouse.up();
    const key='polka-theory-ink-v2',scene='frye:thoughts:overview';
    const ink=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
    assert.equal(ink[scene].length,1);assert.equal(ink[scene][0].color,'cin');
    const points=await dialog.locator('.tm-ink polyline').getAttribute('points');
    await dialog.locator('[data-tool="view"]').click();
    const before=await canvas.getAttribute('viewBox');
    await page.mouse.move(r.x+40,r.y+40);await page.mouse.down();await page.mouse.move(r.x+150,r.y+90,{steps:5});await page.mouse.up();
    assert.notEqual(await canvas.getAttribute('viewBox'),before);
    await dialog.locator('[data-zoom="+"]').click();
    assert.equal(await dialog.locator('.tm-ink polyline').getAttribute('points'),points);
    await page.setViewportSize({width:1000,height:720});
    assert.equal(await dialog.locator('.tm-ink polyline').getAttribute('points'),points);
    await dialog.locator('[data-close]').click();await page.reload();
    await page.locator('.theory-open').click();await dialog.waitFor({state:'visible'});
    assert.equal(await dialog.locator('.tm-ink polyline').getAttribute('points'),points);
    await dialog.locator('[data-mode="topics"]').click();assert.equal(await dialog.locator('.tm-ink polyline').count(),0);
    await dialog.locator('[data-mode="thoughts"]').click();assert.equal(await dialog.locator('.tm-ink polyline').count(),1);
    await dialog.locator('[data-tool="erase"]').click();
    const target=await canvas.evaluate((s,p)=>{const point=new DOMPoint(p[0],p[1]).matrixTransform(s.getScreenCTM());return {x:point.x,y:point.y};},ink[scene][0].points[4]);
    await page.mouse.click(target.x,target.y);
    assert.equal(await dialog.locator('.tm-ink polyline').count(),0);
    await dialog.locator('[data-undo]').click();assert.equal(await dialog.locator('.tm-ink polyline').count(),1);
    page.once('dialog',d=>d.accept());await dialog.locator('[data-clear]').click();
    assert.equal(await dialog.locator('.tm-ink polyline').count(),0);
    await dialog.locator('[data-undo]').click();assert.equal(await dialog.locator('.tm-ink polyline').count(),1);
    assert.deepEqual((await saved(page)).notes,notesBefore);
    assert.equal(await page.evaluate(()=>localStorage.getItem('polka-theory-ink-v1')),legacy);
    await dialog.locator('[data-legacy]').click();
    await page.locator('.theory-dialog').waitFor({state:'visible'});
    assert.equal(await page.locator('.theory-dialog .theory-ink polyline').count(),1);
    assert.equal(await page.evaluate(()=>localStorage.getItem('polka-theory-ink-v1')),legacy);
    assert.deepEqual(errors,[]);
  }finally{await context.close();}
});

test('theory layout keeps every title inside its circle in all 25 groups', {timeout:120000}, async()=>{
  const data=JSON.parse(await readFile(path.join(root,'data/theory-map.json'),'utf8'));
  const context=await contextFor({viewport:{width:1920,height:1000}},{notes:{},splash:false});
  try{
    const page=await context.newPage();await ready(page);await context.setOffline(true);
    for(const book of ['frye','ne','barthes']){
      await page.evaluate(book=>location.hash=book,book);
      await page.waitForFunction(book=>document.body.dataset.book===book,book);
      await page.locator('.theory-open').click();
      for(const group of data.clusters.filter(g=>g.book===book)){
        await page.locator('.tm [data-group]').selectOption(group.id);
        for(const mode of ['thoughts','topics','works','claims']){
          await page.locator(`.tm [data-mode="${mode}"]`).click();
          const overflow=await page.locator('.tm-svg').evaluate(svg=>[...svg.querySelectorAll('.tm-node')].flatMap(node=>{
            const r=+node.querySelector('circle').getAttribute('r');
            return [...node.querySelectorAll('tspan')].flatMap(line=>{
              const b=line.getBBox();const extent=Math.max(...[b.x,b.x+b.width].flatMap(x=>[b.y,b.y+b.height].map(y=>Math.hypot(x,y))));
              return extent>r-3?[node.getAttribute('aria-label')]:[];
            });
          }));
          assert.deepEqual(overflow,[],`${book}/${group.id}/${mode}: titles must fit circles`);
          const overlaps=await page.locator('.tm-svg').evaluate(svg=>{
            const nodes=[...svg.querySelectorAll('.tm-node')].map(n=>({id:n.dataset.id,r:+n.querySelector('circle').getAttribute('r'),m:n.transform.baseVal.consolidate().matrix}));
            return nodes.flatMap((a,i)=>nodes.slice(i+1).filter(b=>Math.hypot(a.m.e-b.m.e,a.m.f-b.m.f)<a.r+b.r+2).map(b=>[a.id,b.id]));
          });
          assert.deepEqual(overlaps,[],`${book}/${group.id}/${mode}: circles must not overlap`);
        }
      }
      await page.locator('.tm [data-close]').click();
    }
  }finally{await context.close();}
});

test('theory pen and touch: pinch, palm rejection, cancelled strokes and failed saving', {timeout:120000}, async()=>{
  const context=await contextFor(devices['Pixel 7']);
  try{
    const page=await context.newPage();await ready(page);await context.setOffline(true);
    await page.evaluate(()=>location.hash='frye');await page.locator('.theory-open').click();
    const canvas=page.locator('.tm-svg'),r=await canvas.boundingBox();
    const client=await context.newCDPSession(page);
    const touch=(type,points)=>client.send('Input.dispatchTouchEvent',{type,touchPoints:points.map(([x,y],id)=>({x,y,id}))});
    const before=await canvas.getAttribute('viewBox');
    await touch('touchStart',[[130,r.y+190],[230,r.y+190]]);
    await touch('touchMove',[[100,r.y+190],[260,r.y+190]]);
    await touch('touchEnd',[]);
    assert.notEqual(await canvas.getAttribute('viewBox'),before);
    assert.equal(await canvas.locator('.tm-ink polyline').count(),0);
    await page.locator('.tm [data-tool="pen"]').click();
    const pen=(type,x,y)=>client.send('Input.dispatchMouseEvent',{type,x,y,pointerType:'pen',button:'left',buttons:type==='mouseReleased'?0:1,clickCount:1,force:.7});
    await pen('mousePressed',120,r.y+160);await pen('mouseMoved',150,r.y+190);
    await touch('touchStart',[[270,r.y+200]]);await touch('touchMove',[[280,r.y+210]]);await touch('touchEnd',[]);
    await pen('mouseMoved',170,r.y+210);await pen('mouseReleased',170,r.y+210);
    assert.equal(await canvas.locator('.tm-ink polyline').count(),1);
    const original=await page.evaluate(()=>localStorage.getItem('polka-theory-ink-v2'));
    assert.ok(Object.values(JSON.parse(original)).flat()[0].points.some(p=>p[2]>.6));
    // Browser cancellation must never turn a partial stroke into a saved drawing.
    await canvas.evaluate(s=>s.addEventListener('pointerdown',e=>{window.__testPenID=e.pointerId;},{once:true}));
    await pen('mousePressed',100,r.y+250);await pen('mouseMoved',120,r.y+270);
    await canvas.evaluate(s=>s.dispatchEvent(new PointerEvent('pointercancel',{pointerId:window.__testPenID,pointerType:'pen',bubbles:true})));
    await pen('mouseReleased',120,r.y+270);
    assert.equal(await page.evaluate(()=>localStorage.getItem('polka-theory-ink-v2')),original);
    // A quota failure must keep the last persisted drawing and explain the failure.
    await page.evaluate(()=>{window.__setItem=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k==='polka-theory-ink-v2')throw new DOMException('quota','QuotaExceededError');return window.__setItem.call(this,k,v);};});
    await pen('mousePressed',100,r.y+280);await pen('mouseMoved',140,r.y+300);await pen('mouseReleased',140,r.y+300);
    assert.equal(await page.evaluate(()=>localStorage.getItem('polka-theory-ink-v2')),original);
    assert.match(await page.locator('.tm [data-status]').textContent(),/Не удалось сохранить/);
  }finally{await context.close();}
});

test('upgrade from the previous theory map preserves old ink and opens it offline', {timeout:120000},async()=>{
  previousTheory=true;
  const context=await contextFor({viewport:{width:1440,height:960}});
  try{
    const page=await context.newPage();
    const oldInk=JSON.stringify({'frye:thoughts:overview':[{color:'az',width:2,points:[[200,200],[1000,1000]]}]});
    await page.addInitScript(ink=>{if(!localStorage.getItem('polka-theory-ink-v1'))localStorage.setItem('polka-theory-ink-v1',ink);},oldInk);
    await ready(page);await page.evaluate(()=>location.hash='frye');
    await page.locator('.theory-open').click();await page.locator('.theory-dialog').waitFor({state:'visible'});
    assert.equal(await page.locator('.theory-ink polyline').count(),1);
    await page.keyboard.press('Escape');
    const original=await saved(page);
    previousTheory=false;
    await page.evaluate(async()=>(await navigator.serviceWorker.getRegistration()).update());
    await page.waitForFunction(async()=>!!(await navigator.serviceWorker.getRegistration()).waiting);
    page.once('dialog',dialog=>dialog.accept());
    await page.getByRole('button',{name:'Обновить',exact:true}).click();
    await page.locator('.tm').waitFor({state:'attached'});
    await context.setOffline(true);await page.reload();
    assert.equal(await page.evaluate(()=>localStorage.getItem('polka-theory-ink-v1')),oldInk);
    const after=await saved(page);
    for(const field of ['notes','bookmarks','ink'])assert.deepEqual(after[field],original[field]);
    assert.deepEqual(after.progress.phedre,original.progress.phedre);
    await page.locator('.theory-open').click();await page.locator('.tm').waitFor({state:'visible'});
    await page.locator('.tm [data-legacy]').click();await page.locator('.theory-dialog').waitFor({state:'visible'});
    assert.equal(await page.locator('.theory-ink polyline').count(),1);
    assert.equal(await page.evaluate(()=>localStorage.getItem('polka-theory-ink-v1')),oldInk);
  }finally{previousTheory=false;await context.close();}
});

async function assertReadableRelations(page) {
  await page.locator('#sch-svg .nodes .sn').first().waitFor();
  const collisions = await page.locator('#sch-svg').evaluate(svg => {
    const boxes = [...svg.querySelectorAll('.sn, .sz text')].map(el => el.getBBox());
    const errors = [];
    for (const label of svg.querySelectorAll('.edge-labels text')) {
      const r = label.getBBox();
      if (boxes.some(b => r.x < b.x + b.width && r.x + r.width > b.x && r.y < b.y + b.height && r.y + r.height > b.y)) errors.push(label.textContent);
      boxes.push(r);
    }
    return errors;
  });
  assert.deepEqual(collisions, []);
}

test('Pushkin: 16 volume entries and a separate scene, character timelines and illustrated plates offline', {timeout:180000}, async()=>{
  const context=await contextFor({viewport:{width:1440,height:900}});
  try {
    const page=await context.newPage(),errors=[];
    page.on('pageerror',err=>errors.push(err.message));
    await ready(page);await context.setOffline(true);
    await page.locator('[data-go="shelf/pushkin"]').click();
    await page.locator('#pushkin-slot .book').first().waitFor();
    const ids=await page.locator('#pushkin-slot .book[data-go^="push_"]').evaluateAll(nodes=>nodes.map(n=>n.dataset.go));
    assert.equal(ids.length,17);
    assert.ok(ids.includes('push_faust'));
    for(const id of ids){
      await page.locator(`#pushkin-slot [data-go="${id}"]`).click();
      await page.locator('#book .page').first().waitFor({state:'attached'});
      await page.locator('#btn-sch').click();
      await assertReadableRelations(page);
      await page.locator('#scheme .sn.card').first().click();
      await page.locator('[data-sca="char"]').click();
      await page.locator('[data-cact="spoil"]').click();
      assert.ok(await page.locator('#pop [data-goi]').count());
      await page.locator('#pop [data-goi]').last().click();
      await page.locator('#scheme').waitFor({state:'hidden'});
      if(id==='push_s001'){
        assert.equal(await page.locator('#book .milton-plate').count(),5);
        const src=await page.locator('#book .milton-plate img').first().getAttribute('src');
        assert.equal(await page.evaluate(async url=>(await fetch(url)).ok,src),true);
      }
      await page.evaluate(()=>location.hash='shelf/pushkin');
      await page.locator('#pushkin-slot .book').first().waitFor();
    }
    assert.deepEqual(errors,[]);
  }finally{await context.close();}
});

test('Pushkin on a phone: shelf, cover, source notes and character scheme offline', {timeout:90000}, async()=>{
  const context=await contextFor(devices['Pixel 7']);
  try {
    const page=await context.newPage();
    await ready(page);await context.setOffline(true);
    await page.locator('[data-go="shelf/pushkin"]').click();
    await page.locator('#pushkin-slot .book').first().waitFor();
    const banner=page.locator('.push-frieze img');
    await banner.evaluate(img=>img.decode());
    assert.ok(await banner.evaluate(img=>img.getBoundingClientRect().right<=innerWidth));
    await page.locator('#pushkin-slot [data-go="push_s002003"]').click();
    await page.locator('#btn-chars').click();
    await page.locator('#ch-sch').click();
    await assertReadableRelations(page);
    await page.locator('#scheme .sn.card').first().click();
    const card = await page.locator('#sch-card').boundingBox(), svg = await page.locator('#sch-svg').boundingBox();
    assert.ok(card.y >= svg.y + svg.height - 1);
    await page.locator('[data-sca="char"]').click();
    await page.locator('[data-cact="spoil"]').click();
    await page.locator('#pop [data-goi]').last().click();
    const note=await page.evaluate(()=>window.__BOOKS.push_s002003.b.findIndex(b=>b[1].includes('class="nr"')));
    assert.ok(note>=0);
    await page.evaluate(note=>location.hash='push_s002003@'+note,note);
    await page.locator('#book .page:not([hidden]) a.nr').first().click();
    await page.locator('#pop').waitFor({state:'visible'});
    assert.ok((await page.locator('#pop').innerText()).length>12);
  }finally{await context.close();}
});

test('Boris Godunov studies: four works in one reader with offline contents and search', {timeout:90000}, async()=>{
  const context = await contextFor(devices['Pixel 7']);
  try {
    const page = await context.newPage(), errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await ready(page);
    await context.setOffline(true);
    await page.locator('[data-go="shelf/pushkin"]').click();
    const studies = page.locator('#pushkin-slot .book[data-go="boris_studies"]');
    await studies.waitFor();
    assert.equal(await studies.count(), 1);
    await page.locator('#pushkin-slot .book[data-go="push_s002001"]').click();
    await page.locator('#book .page:not([hidden]) a[href="#boris_studies"]').click();
    await page.locator('#book .page:not([hidden]) a[href="#push_s002001"]').waitFor();
    await page.locator('#btn-toc').click();
    const headings = page.locator('#toc-list .toc-i.l0 .toc-t');
    assert.deepEqual(await headings.allTextContents(), [
      'Титульный лист',
      'А. А. Карпов. «Борис Годунов» А. С. Пушкина',
      'Ст. Рассадин. Драматург Пушкин',
      'Г. А. Гуковский. Пушкин и проблемы реалистического стиля',
      'В. Е. Хализев. «Борис Годунов»: власть и народ',
    ]);
    await headings.last().click();
    const visible = page.locator('#book .page:not([hidden])');
    await visible.getByRole('heading', {name:'В. Е. Хализев. «Борис Годунов»: власть и народ', exact:true}).waitFor();
    assert.match(await visible.locator('.ed').first().textContent(), /Ценностные ориентации русской классики/);
    await page.locator('#btn-search').click();
    await page.locator('#sr-q').fill('объективности');
    await page.locator('#sr-list [data-sh]').first().click();
    await visible.locator('mark').filter({hasText:/объективности/i}).first().waitFor();
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('Boris Godunov: names in verse, speaker timelines, editorial reference and clean resume title offline', {timeout:90000}, async () => {
  const id = 'push_s002001';
  const state = {...initial(), last:id, progress:{[id]:{a:1,r:1,pct:.001,t:1234}}};
  const context = await contextFor({viewport:{width:1280,height:800}}, state);
  try {
    const page = await context.newPage();
    await ready(page); await context.setOffline(true);
    assert.doesNotMatch(await page.locator('#cont-slot').innerText(), /\*/);
    const jump = async i => { await page.evaluate(hash => {location.hash = hash;}, id + '@' + i); };
    await jump(136);
    for (const [i, name] of [[136,'Борис'],[138,'Годунова'],[12,'Воротынский']]) {
      await jump(i);
      const mention = page.locator(`#book .page:not([hidden]) [data-i="${i}"] .ch`).first();
      await mention.waitFor(); assert.equal(await mention.innerText(), name);
      if (i === 138) await mention.press('Enter'); else await mention.click();
      const title = page.locator('#pop .cp-name');
      await title.waitFor();
      assert.equal(await title.innerText(), i === 12 ? name : 'Борис Годунов');
      await page.locator('[data-cact="spoil"]').click();
      assert.ok(await page.locator('#pop [data-goi]').count() >= 8);
      await page.locator('#pop .pop-x').click();
    }
    assert.equal(await page.locator('#book .tp-title').textContent(), 'Борис Годунов');
    assert.equal(await page.locator('#book .h1[data-i="0"] h2').textContent(), 'Борис Годунов');
    const ref = page.locator('#book .titlepage a.ed-ref');
    assert.match(await ref.getAttribute('href'), /^#push_s002001@\d+$/);
    assert.equal(await ref.evaluate(a => {
      const swatch = document.createElement('span');
      a.after(swatch); swatch.style.color = 'var(--cinnabar)';
      const ok = getComputedStyle(a).color === getComputedStyle(swatch).color;
      swatch.remove(); return ok;
    }), true);
    await page.locator('#btn-sch').click();
    await assertReadableRelations(page);
    await page.locator('#sch-fit').click();
    await page.locator('#scheme .sn[aria-label="Воротынский"]').click();
    await page.locator('#sch-card').waitFor();
    assert.ok((await page.locator('#sch-card').innerText()).includes('Шуйский'));
    const card = await page.locator('#sch-card').boundingBox(), diagram = await page.locator('#sch-svg').boundingBox();
    assert.ok(diagram.x + diagram.width <= card.x + 1 || diagram.y + diagram.height <= card.y + 1);
    const invalid = await page.evaluate(() => Object.entries(window.__PUSHKIN).flatMap(([key]) => {
      const b = window.__BOOKS[key], ids = new Set(b.c.map(c => c.id));
      return b.b.slice(0,b.mainEnd).filter(([kind,h]) =>
        kind === 'sp' && !h.includes('data-ch=') ||
        [...h.matchAll(/data-ch="([^"]+)"/g)].some(m => !ids.has(m[1]))
      );
    }));
    assert.deepEqual(invalid, []);
  } finally { await context.close(); }
});

for (const [platform, options] of [['desktop', {viewport:{width:1360,height:820}}], ['Android', devices['Pixel 7']]]) {
  test('Random quotations, notes and persistent ratings offline on ' + platform, {timeout:90000}, async () => {
    const context = await contextFor({...options, reducedMotion:'reduce'});
    try {
      const page = await context.newPage();
      await ready(page); await context.setOffline(true);
      const draw = page.locator('#home-quote'), card = page.locator('#home-quotation');
      await draw.click();
      const first = await card.locator('blockquote').innerText();
      await draw.click();
      const text = await card.locator('blockquote').innerText();
      const source = await card.locator('figcaption').textContent();
      assert.notEqual(first, text);
      const up = card.getByRole('button', {name:'Нравится',exact:true});
      const down = card.getByRole('button', {name:'Не нравится',exact:true});
      await up.click();
      assert.equal(await up.getAttribute('aria-pressed'), 'true');
      await down.click();
      assert.equal(await up.getAttribute('aria-pressed'), 'false');
      await card.getByRole('button',{name:'В заметки',exact:true}).click();
      assert.equal(await card.getByRole('button',{name:'В заметках'}).isDisabled(), true);
      const state = await saved(page);
      const entries = Object.values(state.notes);
      assert.equal(entries.length, 2);
      const n = entries.find(n => n.label === source && n.quote === text);
      assert.ok(n);
      await page.locator('#home [data-go="notes"]').click();
      await page.reload();
      const noteCard = page.locator('.ncard').filter({has:page.getByText('«' + text + '»', {exact:true})});
      assert.equal(await noteCard.getByRole('button',{name:'Не нравится',exact:true}).getAttribute('aria-pressed'),'true');
      await noteCard.getByRole('button',{name:'Не нравится',exact:true}).click();
      assert.equal(await noteCard.locator('[aria-pressed="true"]').count(),0);

      // Barthes has a single attributed quotation, so a repeat visit must show the same rating.
      await page.locator('[data-settings-open]:visible').first().click();
      await page.locator('[data-splash-tog]').click();
      await page.locator('[data-settings-close]').click();
      await page.evaluate(() => {location.hash = 'barthes';});
      const splash = page.locator('#splash');
      await splash.waitFor();
      await page.keyboard.press('Tab');
      assert.equal(await splash.locator('[data-vote="up"]').evaluate(b => b === document.activeElement),true);
      await page.keyboard.press('Enter');
      assert.equal(await splash.locator('[data-vote="up"]').getAttribute('aria-pressed'),'true');
      const add = splash.locator('[data-quote-save]');
      if (await add.isEnabled()) await add.click();
      assert.equal(await add.isDisabled(), true);
      await splash.getByRole('button',{name:'Продолжить'}).click();
      await splash.waitFor({state:'hidden'});
      await page.reload(); await splash.waitFor();
      assert.equal(await splash.locator('[data-vote="up"]').getAttribute('aria-pressed'),'true');
      assert.equal(await splash.locator('[data-quote-save]').isDisabled(),true);
      const final = await saved(page);
      assert.deepEqual(final.notes.fixture1,state.notes.fixture1);
      assert.equal(Object.values(final.notes).filter(x=>x.quote.startsWith('Рождение читателя')).length,1);
      assert.equal(await page.evaluate(()=>window.__cloudCalls),0);
    } finally { await context.close(); }
  });
}

test('A verse quotation keeps its complete passage, attribution and reading anchors in a JSON backup', async () => {
  const context = await contextFor({reducedMotion:'reduce'}, {...initial(),splash:true});
  try {
    const page = await context.newPage();
    await ready(page); await context.setOffline(true);
    await page.evaluate(() => { location.hash = 'push_s002005'; });
    const card = page.locator('#splash');
    await card.locator('[data-quote-save]').click();
    const n = Object.values((await saved(page)).notes).find(n => n.book === 'push_s002005');
    assert.equal(n.b0,204); assert.equal(n.b1,209);
    assert.ok(n.quote.startsWith('Есть упоение в бою,\n'));
    assert.ok(n.quote.endsWith('И в дуновении Чумы.'));
    assert.equal(n.e,'И в дуновении Чумы.'.length);
    const bookSizes = {push_s002005:1000};
    const [roundTrip] = transfer.parseBackup(transfer.serializeBackup([n],bookSizes),bookSizes);
    assert.equal(roundTrip.quote,n.quote);
    assert.equal(roundTrip.label,'А. С. Пушкин · Пир во время чумы');
  } finally { await context.close(); }
});

test('Download on desktop and restore ratings, notes and completed books on an offline phone', {timeout:90000}, async () => {
  const source = await contextFor({viewport:{width:1280,height:800}}, {...initial(), read:{}});
  const target = await contextFor(devices['Pixel 7'], {notes:{},splash:false});
  try {
    const desktop = await source.newPage(), phone = await target.newPage();
    const key = JSON.stringify(['general','Цитата из предыдущей версии']);
    await desktop.goto(base);
    await desktop.evaluate(k=>localStorage.setItem('polka-quote-rating-v1:'+k,'down'),key);
    await ready(desktop); await ready(phone);
    await source.setOffline(true); await target.setOffline(true);
    await desktop.locator('[data-go="shelf/classic"]').click();
    await desktop.locator('#shelf [data-rd="phedre"]').click();
    const cele = desktop.locator('#cele');
    await cele.locator('[data-vote="up"]').click();
    const rated = await cele.locator('[data-vote-key]').getAttribute('data-vote-key');
    await cele.locator('[data-cele]').click();
    const file = await download(desktop,'[data-notes-export]');
    const data = JSON.parse(file);
    assert.equal(data.version,2); assert.equal(data.read.phedre.on,true);
    assert.equal(data.quoteRatings[key].vote,'down');
    assert.equal(data.quoteRatings[rated].vote,'up');
    assert.equal(data.notes.length,1,'a rating transfers without adding a note');
    await choose(phone,file); await apply(phone);
    await phone.reload();
    await phone.locator('[data-go="shelf/classic"]').click();
    assert.equal(await phone.locator('#shelf [data-rd="phedre"]').getAttribute('aria-pressed'),'true');
    const roundTrip = JSON.parse(await download(phone,'[data-notes-export]'));
    assert.deepEqual(roundTrip.quoteRatings,data.quoteRatings);
    assert.deepEqual(roundTrip.notes,data.notes);
    assert.deepEqual(roundTrip.read,data.read);
  } finally { await source.close(); await target.close(); }
});

test('Boris cast expands with zoom, pins manually and opens a minor character from the reader',async()=>{
  const ctx=await contextFor({viewport:{width:1200,height:850}});
  try {
    const p=await ctx.newPage(); await ready(p);
    await p.evaluate(()=>location.hash='push_s002001@692');
    await p.locator('#btn-sch').click();
    const nodes=p.locator('#sch-svg .sn:visible');
    await nodes.first().waitFor();
    assert.equal(await nodes.count(),10);
    await p.locator('#sch-zo').click();
    assert.equal(await nodes.count(),27);
    await p.locator('#sch-zo').click();
    assert.equal(await nodes.count(),59);
    await p.locator('#sch-levels [data-level="3"]').click();
    await p.locator('#sch-zi').click();
    assert.equal(await nodes.count(),59);
    await p.locator('#sch-x').click();
    await p.locator('#book .page:not([hidden]) [data-i="692"] .ch').first().click();
    await p.locator('[data-cact="scheme"]').click();
    await p.locator('#sch-card h3').waitFor();
    assert.equal(await p.locator('#sch-card h3').innerText(),'Мисаил');
    assert.equal(await nodes.count(),27);
  } finally {await ctx.close();}
});

test('Homer offline: two epics, songs, notes, illustrated plates, three cast levels and one dictionary', {timeout:180000}, async()=>{
  const ctx=await contextFor({viewport:{width:1300,height:840}});
  try {
    const p=await ctx.newPage(); await ready(p); await ctx.setOffline(true);
    await p.locator('[data-go="shelf/homer"]').click();
    const dict=p.locator('#homer-slot a');
    await dict.click();
    assert.equal(await p.locator('main section h2').count(),2);
    assert.equal(await p.locator('details[open]').count(),0);
    const query=p.getByRole('searchbox');
    await query.fill('полифем');
    const entry=p.locator('details:visible').filter({has:p.locator('summary',{hasText:/полифем/i})}).first();
    await entry.locator('summary').click();
    await entry.locator('p').first().waitFor();
    assert.match(await entry.locator('p').first().innerText(),/полифем/i);
    await query.fill('ыыыыы');
    assert.equal(await p.locator('details:visible').count(),0);
    await query.fill('');
    assert.ok(await p.locator('details:visible').count()>250);
    await p.goBack();
    for(const id of ['iliad','odyssey']){
      await p.locator('#homer-slot [data-go="'+id+'"]').click();
      await p.locator('#book .milton-plate img[src*="'+(id==='iliad'?'il04':'illus-176')+'"]').waitFor({state:'attached'});
      const plates=p.locator('#book .milton-plate');
      const count=await plates.count();
      const loaded=await plates.locator('img').evaluateAll(async images=>{
        for(const img of images) {
          const response=await fetch(img.src);
          if(!response.ok) return false;
          const bitmap=await createImageBitmap(await response.blob());
          bitmap.close();
        }
        return true;
      });
      assert.ok(loaded,'Every illustration opens from the offline cache');
      if(id==='iliad') {
        assert.equal(count,31);
        assert.equal(await plates.locator('img[src*="pikov-"]').count(),28);
      } else {
        assert.equal(count,31);
        assert.equal(await plates.locator('img[src*="flaxman-odyssey-"]').count(),29);
      }
      await p.locator('#btn-toc').click();
      await p.locator('.toc-plates summary').click();
      const links=p.locator('.toc-plates button');
      assert.equal(await links.count(),count);
      const src=await links.last().getAttribute('data-plate');
      await links.last().click();
      const pic=p.locator('#book .page:visible img[src="'+src+'"]');
      await pic.waitFor();
      await pic.evaluate(img=>img.decode());
      assert.ok(await pic.evaluate(img=>img.naturalWidth>0));
      const data=await p.evaluate(id=>{const b=window.__BOOKS[id];return [b.b.slice(0,b.mainEnd).filter(([k,t])=>k==='h1'&&t.includes('ПЕСНЬ')).length,b.c.every(c=>c.st.length>0),Object.keys(b.n).length]},id);
      assert.deepEqual(data,[24,true,id==='iliad'?186:1781]);
      await p.locator('#btn-sch').click();
      const total=await p.evaluate(id=>window.__BOOKS[id].c.length,id);
      const nodes=p.locator('#sch-svg .sn:visible');
      await nodes.first().waitFor();
      assert.equal(await nodes.count(),6);
      await p.locator('#sch-zo').click();
      assert.equal(await nodes.count(),13);
      await p.locator('#sch-zo').click();
      assert.equal(await nodes.count(),total);
      assert.ok(total>=25);
      await p.locator('#sch-levels [data-level="3"]').click();
      await nodes.last().click();
      await p.locator('[data-sca="char"]').click();
      await p.locator('[data-cact="spoil"]').click();
      const event=p.locator('#pop [data-goi]').last();
      const anchor=await event.getAttribute('data-goi');
      await event.click();
      await p.locator('#book .page:not([hidden]) [data-i="'+anchor+'"]').first().waitFor({state:'visible'});
      await p.evaluate(()=>location.hash='shelf/homer');
    }
  } finally {await ctx.close();}
});

test('Bakhtin offline: author, volumes, individual readers, maps and notes', {timeout:180000}, async()=>{
  const ctx=await contextFor(devices['Pixel 7'], {notes:{},splash:false});
  try {
    const p=await ctx.newPage(); await ready(p); await ctx.setOffline(true);
    await p.locator('#home nav [data-go="theory"]').click();
    await p.locator('#theory-slot [data-go="theory/bakhtin"]').click();
    for(const volume of ['3','4']) {
      await p.locator('#theory-slot [data-go="theory/bakhtin/'+volume+'"]').click();
      const works=await p.evaluate(volume=>Object.entries(window.__BAKHTIN)
        .filter(([,m])=>String(m.volume)===volume).map(([id,m])=>({id,...m})),volume);
      await p.locator('#theory-slot [data-go="'+works[0].id+'"]').waitFor();
      assert.ok(works.length>2);
      assert.equal(await p.locator('#theory-slot .eur-extra button').count(),works.length);
      if(volume==='4') assert.deepEqual(await p.locator('#theory-slot h3').allTextContents(),['Книга 1','Книга 2']);
      const work=works.find(w=>!w.kind || w.kind!=='Материалы издания');
      await p.locator('#theory-slot [data-go="'+work.id+'"]').click();
      await p.waitForFunction(id=>document.body.dataset.book===id,work.id);
      await p.locator('#book .page').first().waitFor({state:'attached'});
      assert.equal(await p.locator('#rtitle').innerText(),work.title);
      await p.locator('.theory-open').click();
      const dialog=p.locator('.tm');
      await dialog.locator('.tm-svg circle.outer').first().waitFor({state:'attached'});
      const svg=dialog.locator('.tm-svg');
      await dialog.locator('[data-tool="pen"]').click();
      const canvas=await svg.boundingBox();
      await p.mouse.move(canvas.x+50,canvas.y+55);await p.mouse.down();
      await p.mouse.move(canvas.x+100,canvas.y+75,{steps:4});await p.mouse.up();
      assert.equal(await svg.locator('.tm-ink polyline').count(),1);
      await dialog.locator('[data-tool="view"]').click();
      await dialog.locator('[data-group]').selectOption({index:1});
      for(const mode of ['topics','works','claims']) {
        await dialog.locator('[data-mode="'+mode+'"]').click();
        if(mode!=='works')assert.ok(await svg.locator('.tm-node').count()>0);
      }
      await dialog.locator('[data-mode="thoughts"]').click();
      assert.equal(await svg.locator('.tm-ink polyline').count(),1);
      await svg.locator('[data-kind="cluster"]').first().focus();
      await p.keyboard.press('Enter');
      await dialog.locator('.tm-sources summary').click();
      const source=dialog.locator('.tm-sources a[data-source]').first();
      const target=(await source.getAttribute('href')).split('@')[1];
      await source.click();
      await p.locator('#book .page:not([hidden]) [data-i="'+target+'"]').first().waitFor();

      await p.locator('#btn-pnote').click();
      await p.locator('#ed-text').fill('Заметка к тому '+volume);
      await p.locator('#ed-save').click();
      assert.ok(Object.values((await saved(p)).notes).some(n=>n.book===work.id));
      await p.reload();
      await p.locator('#reader [data-go="home"]').click();
      await p.waitForURL('**/#theory/bakhtin/'+volume);
      await p.locator('#theory-slot [data-go="theory/bakhtin"]').click();
    }
  } finally { await ctx.close(); }
});

test('Bakhtin contents and alphabetical indexes link offline to works and printed pages', async()=>{
  const ctx=await contextFor(devices['Pixel 7'], {notes:{},splash:false});
  try {
    const p=await ctx.newPage(); await ready(p); await ctx.setOffline(true);
    await p.evaluate(()=>location.hash='theory/bakhtin');
    await p.locator('#theory-slot [data-go="theory/bakhtin/contents"]').click();
    await p.locator('[data-alpha-jump]').click();
    const alpha=p.locator('#bakhtin-alpha').locator('..');
    assert.equal(await alpha.locator('a').count(),32);
    await alpha.getByRole('link',{name:'Проблемы стилистики романа',exact:true}).click();
    await p.waitForFunction(()=>document.body.dataset.book==='bakhtin3_stylistics');
    await p.goBack();
    await p.locator('.bakhtin-contents a[href="#bakhtin42_index"]').click();
    await p.waitForFunction(()=>document.body.dataset.book==='bakhtin42_index');
    await p.locator('#book .page').first().waitFor({state:'attached'});
    await p.evaluate(()=>location.hash='bakhtin42_index@3');
    const entry=p.locator('#book .page:not([hidden]) [data-i="3"]').filter({hasText:'Август Октавиан'}).first();
    const ref=entry.getByRole('link',{name:'Страница 43 печатного издания',exact:true});
    await ref.waitFor();
    assert.match(await entry.getByRole('link',{name:'Страница 703 печатного издания',exact:true}).getAttribute('href'),/^#bakhtin41_/);
    const href=await ref.getAttribute('href');
    assert.match(href,/^#bakhtin42_rabelais@/);
    await ref.click();
    await p.waitForFunction(()=>document.body.dataset.book==='bakhtin42_rabelais');
    await p.locator('#book .page:not([hidden]) [data-i="'+href.split('@')[1]+'"]').first().waitFor();
  } finally {await ctx.close();}
});

for (const [platform, options] of [['desktop', {viewport:{width:1360,height:820}}], ['Android', devices['Pixel 7']]]) {
  test('Publication comments keep the reading position offline on ' + platform, {timeout:120000}, async () => {
    const context = await contextFor(options);
    try {
      const page = await context.newPage();
      await ready(page);
      await context.setOffline(true);
      const pop = page.locator('#pop');
      const range = page.locator('#pg-range');
      for (const [source, target, first, last] of [
        [55, 6105, 'Писано в Бессарабии.', 'Писано в Бессарабии.'],
        [89, 8477, 'Строфа V.', 'Геснер'],
        [322, 6109, 'Дидло', 'французской литературе.'],
      ]) {
        await page.evaluate(i => {location.hash = 'push_s001@' + i;}, source);
        const link = page.locator(`#book .page:visible [data-i="${source}"] a[href="#push_s001@${target}"]`).first();
        await link.waitFor();
        const position = await range.inputValue(), url = page.url();
        if (platform === 'Android') await link.tap(); else await link.press('Enter');
        await pop.waitFor();
        assert.ok((await pop.innerText()).includes(first));
        assert.ok((await pop.innerText()).includes(last));
        assert.doesNotMatch(await pop.innerText(), /Строфа VI\.|Dandy, франт\./);
        if (source === 322) {
          await pop.locator('a.ed-ref').click();
          assert.match(await pop.innerText(), /сам Пушкин/);
        }
        await pop.locator('.pop-x').click();
        assert.equal(await range.inputValue(), position);
        assert.equal(page.url(), url);
        assert.ok(await link.isVisible());
      }

      await page.evaluate(() => {location.hash = 'push_s002001';});
      const titleLink = page.locator('#book .titlepage a.ed-ref:visible');
      await titleLink.click();
      assert.match(await pop.innerText(), /Борис Годунов/);
      assert.doesNotMatch(await pop.innerText(), /Выходные данные/);
      await pop.locator('.pop-x').click();

      await page.goto(base + 'data/homer-dictionary.html#odyssey');
      const footnote = page.locator('a[href="#odyssey-n1774"]');
      await footnote.locator('xpath=ancestor::details').locator('summary').click();
      await footnote.scrollIntoViewIfNeeded();
      const url = page.url(), scroll = await page.evaluate(() => scrollY);
      await footnote.click();
      const dialog = page.locator('#dictionary-note[open]');
      assert.equal(await dialog.locator('.note-text').innerText(), await page.locator('#odyssey-n1774').innerText());
      await dialog.getByRole('button', {name:'Закрыть'}).click();
      assert.equal(page.url(), url);
      assert.ok(Math.abs(await page.evaluate(() => scrollY) - scroll) < 2);
    } finally { await context.close(); }
  });
}

for (const [platform,options] of [['desktop',{viewport:{width:1360,height:820}}],['Android',devices['Pixel 7']]]) {
  test('Goethe shelf, reader, source comments and character timelines offline on '+platform, {timeout:180000}, async () => {
    const state = initial();
    state.progress.werther = {a:55,r:60,pct:.04,t:100};
    state.read.werther = {on:true,t:100};
    state.notes.oldWerther = note({id:'oldWerther',book:'werther'});
    const context = await contextFor(options,state);
    try {
      const page = await context.newPage(), errors = [];
      page.on('pageerror',error => errors.push(error.message));
      await ready(page); await context.setOffline(true);
      await page.locator('[data-go="shelf/classic"]').click();
      assert.equal(await page.locator('#classic-slot [data-go="werther"]').count(),0);
      await page.locator('#shelf-navigation [data-go="home"]').click();
      await page.locator('[data-go="shelf/goethe"]').click();
      const shelf = page.locator('#goethe-slot');
      await shelf.waitFor();
      assert.equal(await shelf.locator('.book').count(),6);
      assert.ok(await shelf.locator('.book.is-read[data-go="werther"]').isVisible());
      const savedState = await saved(page);
      assert.deepEqual(savedState.progress.werther,state.progress.werther);
      assert.deepEqual(savedState.notes.oldWerther,state.notes.oldWerther);
      const ids = await shelf.locator('[data-go^="goethe_"]').evaluateAll(els=>els.map(e=>e.dataset.go));
      for (const id of ids) {
        await shelf.locator(`[data-go="${id}"]`).click();
        await page.locator('#book .tp-title').waitFor();
        if(platform === 'Android') {
          await page.locator('#btn-chars').click();
          await page.locator('#ch-sch').click();
        } else await page.locator('#btn-sch').click();
        await assertReadableRelations(page);
        if (['goethe_faust','goethe_travels','goethe_apprentice'].includes(id)) {
          assert.equal(await page.locator('#scheme .sn:visible').count(),6);
          await page.locator('#sch-levels [data-level="3"]').click();
          assert.ok(await page.locator('#scheme .sn:visible').count()>13);
        }
        await page.locator('#scheme .sn.card').first().click();
        await page.locator('[data-sca="char"]').click();
        await page.locator('[data-cact="spoil"]').click();
        const event = page.locator('#pop [data-goi]').last();
        assert.ok(await page.locator('#pop [data-goi]').count() >= 5);
        const anchor = await event.getAttribute('data-goi'); await event.click();
        await page.locator(`#book .page:visible [data-i="${anchor}"]`).first().waitFor();
        // Jump to a short source passage: a long paragraph can span several pages.
        const ref = {goethe_faust:9572, goethe_tasso:560, goethe_iphigenia:985,
          goethe_apprentice:1293, goethe_travels:273}[id];
        await page.evaluate(([id,i])=>{location.hash=id+'@'+i;},[id,ref]);
        const marker = page.locator(`#book .page:visible [data-i="${ref}"] a.nr`).first();
        await marker.click(); await page.locator('#pop .pop-b').waitFor();
        assert.ok((await page.locator('#pop .pop-b').innerText()).length>3);
        await page.locator('#pop .pop-x').click();
        if (id === 'goethe_faust') {
          const print = page.locator('#book img[src$="goethe_faust-i_003.jpg"]').first();
          await print.evaluate(im=>im.decode());
          assert.ok(await print.evaluate(im=>im.naturalWidth>0));
          assert.equal(await page.locator('#book .fig img[src*="goethe_faust"]').count(),13);
        }
        await page.locator('#reader [data-go="home"]').first().click(); await shelf.waitFor();
      }
      assert.deepEqual(errors,[]);
    } finally {await context.close();}
  });
}

test('Poetry shelf: all 161 texts and the Pushkin scene are independent, searchable and available offline', {timeout:90000},async()=>{
  const context=await contextFor(devices['Pixel 7']);
  try {
    const page=await context.newPage(), errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await ready(page);
    await context.setOffline(true);
    await page.locator('[data-go="shelf/poetry"]').click();
    const rows=page.locator('#poetry-slot .poem-row');
    await rows.first().waitFor();
    assert.equal(await rows.count(),161);
    const ids=await rows.evaluateAll(els=>els.map(el=>el.dataset.book));
    assert.equal(new Set(ids).size,161);
    const original=ids.filter(id=>!id.startsWith("irl_"));
    assert.equal(original.length,62);
    const aids=await page.evaluate(ids=>ids.map(id=>{
      const s=window.__VERSE_STUDY[id];
      if (!s.ref || !s.notes.length) throw Error(id);
      return [s.gloss.length,s.parallel?.stanzas.length || 0];
    }),original);
    assert.equal(aids.reduce((n,x)=>n+x[0],0),426);
    assert.deepEqual(aids.map(x=>x[1]).filter(Boolean).sort((a,b)=>a-b),[3,8,12,32]);
    await page.locator('#verse-find').fill('Как сладко пела ты');
    assert.equal(await page.locator('.poem-row:visible').count(),1);
    await page.locator('#verse-find').fill('');
    await page.locator('#verse-author').selectOption('zhukovsky');
    await page.locator('#poetry-slot [href="#lyr_zhukovsky_churchyard"]').click();
    await page.locator('#poem-nav .study-open').click();
    await page.locator('#toc.open .study-parallel[open]').waitFor();
    assert.equal(await page.locator('#toc .stanza-pair').count(),32);
    await page.locator('#toc .stanza-select select').selectOption('29');
    await page.locator('#toc .stanza-pair').nth(29).waitFor();
    await page.locator('#toc-close').click();
    await page.locator('#reader [data-go=home]').click();
    await page.locator('#poetry-slot:visible').waitFor();
    for(const [poet,count] of [
      ['griboedov',1],['lermontov',1],['vyazemsky',5],['krylov',9],
      ['zhukovsky',16],['kozlov',2],['batyushkov',15],['baratynsky',7],['davydov',4],
      ['delvig',3],['venevitinov',1],['yazykov',5],['ryleev',38],['kuchelbecker',5],['odoevsky',5],['pushkin',44]
    ]) {
      await page.locator('#verse-author').selectOption(poet);
      assert.equal(await page.locator('.poem-row:visible').count(),count);
    }
    await page.locator('#poetry-slot [href="#lyr_pushkin_sea"]').click();
    await page.locator('#book .v:visible').first().waitFor();
    assert.match(await page.locator('#book').textContent(),/Прощай, свободная стихия/);
    assert.equal(await page.locator('#book .titlepage').count(),0);
    await page.locator('#poem-nav .study-open').click();
    await page.locator('#toc.open .study-edition[open]').waitFor();
    await page.locator('#toc-close').click();
    await page.locator('#btn-pnote').click();
    await page.locator('#ed-text').fill('Заметка к стихотворению');
    await page.locator('#ed-save').click();
    await page.locator('#poem-nav a').last().click();
    await page.locator('[data-book=lyr_pushkin_glory] #book .v:visible').first().waitFor();
    await page.locator('#poem-nav button').first().click();
    await page.locator('#toc .poem-contents a[href="#lyr_pushkin_sea"]').click();
    await page.locator('[data-book=lyr_pushkin_sea] #book .v:visible').first().waitFor();
    await page.locator('#reader [data-go=home]').click();
    await page.locator('#poetry-slot:visible').waitFor();
    await page.evaluate(()=>location.hash='shelf/pushkin');
    await page.locator('#pushkin-slot [data-part="1"]').click();
    await page.locator('#pushkin-slot [href="#lyr_pushkin_sea"]').click();
    await page.locator('#book .v:visible').first().waitFor();
    assert.equal(await page.locator('#bn-count').textContent(),'1');
    await page.locator('#reader [data-go=home]').click();
    await page.locator('#pushkin-slot:visible').waitFor();
    await page.locator('#home-search').click();
    await page.locator('#sr-q').fill('Мне скучно, бес');
    await page.locator('#sr-list .sr-hit').first().click();
    await page.locator('[data-book=push_faust] #book .v:visible').first().waitFor();
    assert.equal(await page.locator('#book .sp').count(),16);
    assert.equal(await page.locator('#book .v').count(),121);
    assert.equal(await page.locator('#book .sd').last().textContent(),'(Исчезает.)');
    const lengths=await page.evaluate(ids=>ids.map(id=>{
      const {b,n}=window.__BOOKS[id];
      if(!n||!window.__LYRICS[id].ed||b[0][0]!=='h1') throw Error(id);
      return b.filter(([t])=>t==='v').length;
    }),original);
    assert.equal(lengths.reduce((a,b)=>a+b),2812);
    assert.deepEqual(errors,[]);
  } finally {await context.close();}
});

test('ИРЛ: все билеты, думы и оглавление комедии доступны без сети', {timeout:90000}, async()=>{
  const context=await contextFor(devices['Pixel 7']);
  try {
    const page=await context.newPage(), errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await ready(page);
    await context.setOffline(true);
    await page.locator('[data-go="shelf/poetry"]').click();
    await page.locator('.exam-link').click();
    await page.locator('#ticket').waitFor();
    assert.equal(await page.locator('#ticket option').count(),20);
    const counts=await page.evaluate(()=>{
      const {groups,intro}=window.__IRL;
      const ids=[...new Set(groups.flatMap(g=>g.ids))];
      for(const id of ids) {
        const book=window.__BOOKS[id];
        if(!book?.b?.length || !document.querySelector('#exam-results [href="#'+id+'"]')) throw Error(id);
      }
      const added=ids.filter(id=>id.startsWith('irl_'));
      const blocks=(id,kind)=>window.__BOOKS[id].b.filter(b=>b[0]===kind).length;
      return [added.length,added.filter(id=>window.__LYRICS[id].genre==='Дума').length,
        Object.keys(intro).length,blocks('irl_griboedov_gore','act'),blocks('irl_griboedov_gore','scene'),
        blocks('irl_pushkin_captain','h2'),blocks('irl_ryleev_voynarovsky','h2')];
    });
    assert.deepEqual(counts,[99,25,21,4,60,15,6]);
    assert.equal(await page.locator('#poetry-slot a[href^="http"]').count(),0);
    await page.selectOption('#ticket','5');
    await page.fill('#verse-find','Войнаровский');
    assert.equal(await page.locator('#exam-results .poem-row').count(),1);
    await page.locator('[href="#irl_ryleev_voynarovsky"]').click();
    await page.locator('#btn-toc').click();
    await page.locator('#toc.open .toc-i').filter({hasText:'Часть вторая'}).click();
    await page.locator('#book .page:visible .h2').filter({hasText:'Часть вторая'}).first().waitFor();
    await page.locator('#reader [data-go=home]').click();
    await page.locator('#ticket').waitFor();
    assert.equal(await page.inputValue('#ticket'),'5');
    assert.equal(await page.inputValue('#verse-find'),'Войнаровский');
    await page.fill('#verse-find','');
    await page.selectOption('#ticket','9');
    await page.locator('[href="#irl_griboedov_gore"]').click();
    await page.locator('#btn-toc').click();
    await page.locator('#toc.open .toc-i').last().click();
    await page.locator('#book .page:visible .scene').first().waitFor();
    assert.match(await page.locator('#book').textContent(),/Княгиня Марья Алексевна/);
    assert.equal(await page.locator('#reader a[href^="http"], #toc a[href^="http"]').count(),0);
    assert.deepEqual(errors,[]);
  } finally {await context.close();}
});
