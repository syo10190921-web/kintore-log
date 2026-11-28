// 次のメニュー：目標表示・チェックで記録・取り消し（サーバー起動後に node tests/menu.cjs [スクショ保存先]）
const { chromium, devices } = require('playwright');
const assert = require('assert');
const BASE = process.env.BASE || 'http://localhost:8080/';
(async () => {
  const b = await chromium.launch();
  const c = await b.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1, timezoneId: 'Asia/Tokyo' });
  const p = await c.newPage();
  await p.clock.setFixedTime(new Date('2026-11-29T09:00:00+09:00'));
  p.on('dialog', d => d.accept());
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(BASE); await p.waitForSelector('.menu-item');
  await p.click('[data-act=target-part][data-part=胸]'); await p.waitForTimeout(200);
  const items = await p.$$eval('section[aria-label="次のメニュー"] > .menu-item', els => els.map(e => e.querySelector('.name').textContent + '｜' + e.querySelector('.sets').textContent.trim()));
  console.log(items.join('\n'));
  assert.ok(items.some(t => t === 'マシンチェストプレス｜47kg × 10回、55kg × 6回 × 3'));
  assert.ok(items.some(t => t === 'マルチプレス｜25kg × 10回、40kg × 10回、55kg × 10回 × 3、62kg × 10回'));
  if (process.argv[2]) await p.screenshot({ path: process.argv[2], fullPage: true });
  // チェック → 記録される
  const first = await p.$eval('.menu-item .name', e => e.textContent);
  await p.click('.menu-item >> nth=0 >> .menu-check'); await p.waitForTimeout(300);
  assert.match(await p.textContent('.menu-item.done'), /✓/);
  await p.evaluate(() => { location.hash = '#/history?f=lift'; }); await p.waitForTimeout(300);
  const hist = await p.textContent('main');
  assert.ok(hist.includes(first));
  console.log('✔ チェックで記録:', first);
  // 取り消し
  await p.evaluate(() => { location.hash = '#/'; }); await p.waitForTimeout(300);
  await p.click('.menu-item.done .menu-check'); await p.waitForTimeout(300);
  assert.equal(await p.$('.menu-item.done'), null);
  console.log('✔ もう一度タップで取り消し');
  // 並べ替え
  const before = await p.$$eval('.menu-item .name', els => els.map(e => e.textContent));
  await p.click('.menu-item >> nth=0 >> [data-dir="1"]'); await p.waitForTimeout(300);
  const after = await p.$$eval('.menu-item .name', els => els.map(e => e.textContent));
  assert.equal(after[0], before[1]); assert.equal(after[1], before[0]);
  console.log('✔ 並べ替え');
  assert.deepEqual(errs, []);
  await b.close();
  console.log('ALL OK');
})().catch(e => { console.error(e); process.exit(1); });
