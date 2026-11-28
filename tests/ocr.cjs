// スクショ読み取りの動作確認（サーバー起動後に node tests/ocr.cjs 画像...）
const { chromium, devices } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8080/';
(async () => {
  const b = await chromium.launch();
  const c = await b.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1, timezoneId: 'Asia/Tokyo' });
  const p = await c.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(BASE); await p.waitForSelector('[data-change=home-ocr]', { state: 'attached' });
  for (const img of process.argv.slice(2)) {
    await p.evaluate(() => { location.hash = '#/'; }); await p.waitForTimeout(200);
    const t0 = Date.now();
    await p.setInputFiles('input[data-change=home-ocr]', img);
    await p.waitForFunction(() => location.hash === '#/saved', null, { timeout: 180000 });
    console.log(`--- ${img} (${Date.now() - t0}ms)`);
    console.log('[saved]', (await p.textContent('main')).replace(/\s+/g, ' ').slice(0, 700));
    await p.click('text=この日の記録を見る'); await p.waitForTimeout(500);
    console.log('[day]', (await p.textContent('main')).replace(/\s+/g, ' ').slice(0, 300), '| photos:', (await p.$$('img.thumb')).length);
  }
  console.log(errs.length ? errs : 'no errors');
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
