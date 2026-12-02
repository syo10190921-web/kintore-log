// 写真添付 → バックアップ書き出し → 別ブラウザで復元（サーバー起動後に node tests/backup.cjs）
const { chromium, devices } = require('playwright');
const assert = require('assert');
const path = require('path');
const BASE = process.env.BASE || 'http://localhost:8080/';
(async () => {
  const b = await chromium.launch();
  const opts = { ...devices['iPhone 13'], deviceScaleFactor: 1, timezoneId: 'Asia/Tokyo', acceptDownloads: true };
  const c1 = await b.newContext(opts); const p = await c1.newPage();
  await p.goto(BASE + '#/day/2026-11-22'); await p.waitForSelector('[data-slot=lunch][data-change=photo-add]');
  await p.setInputFiles('input[data-change=photo-add][data-slot=lunch]', path.join(__dirname, '..', 'icons', 'icon-512.png'));
  await p.waitForSelector('img.thumb[src^=blob]');
  await p.click('img.thumb');
  await p.fill('#ov-v', '32');
  await p.click('#ov-save');
  await p.waitForTimeout(300);
  assert.match(await p.textContent('main'), /32g|記録済み分の合計/);
  await p.evaluate(() => { location.hash = '#/settings'; }); await p.waitForTimeout(300);
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('text=バックアップを書き出す')]);
  const file = await dl.path();
  const data = JSON.parse(require('fs').readFileSync(file, 'utf8'));
  assert.equal(data.photos.length, 1); assert.match(data.photos[0].dataUrl, /^data:image/);
  console.log('✔ バックアップに写真を含む', { workouts: data.workouts.length, photos: data.photos.length });

  const c2 = await b.newContext(opts); const q = await c2.newPage();
  q.on('dialog', d => d.accept());
  await q.goto(BASE + '#/settings'); await q.waitForSelector('input[data-change=restore]');
  await q.setInputFiles('input[data-change=restore]', file);
  await q.waitForTimeout(800);
  await q.evaluate(() => { location.hash = '#/day/2026-11-22'; }); await q.waitForTimeout(500);
  assert.ok(await q.$('img.thumb[src^=blob]'));
  assert.equal(await q.inputValue('input[data-slot=lunch][data-k=protein]'), '32');
  console.log('✔ 別ブラウザで復元：写真・昼のたんぱく質32gが戻った');
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
