// 次のメニュー：2〜3種目の選抜・チェックで記録・取り消し・入れ替え（サーバー起動後に node tests/menu.cjs [スクショ保存先]）
const { chromium, devices } = require('playwright');
const assert = require('assert');
const BASE = process.env.BASE || 'http://localhost:8080/';
const MENU = 'section[aria-label="次のメニュー"] > .menu-item';
(async () => {
  const b = await chromium.launch();
  const c = await b.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1, timezoneId: 'Asia/Tokyo' });
  const p = await c.newPage();
  await p.clock.setFixedTime(new Date('2026-11-29T09:00:00+09:00'));
  p.on('dialog', d => d.accept());
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  const names = () => p.$$eval(MENU + ' .name', els => els.map(e => e.textContent.replace(/\s*部位 ›$/, '')));
  await p.goto(BASE); await p.waitForSelector('.menu-item');
  assert.match(await p.textContent('section[aria-label="次のメニュー"] h2'), /次のメニュー：脚/);
  console.log('✔ 最初に出る部位：脚（大きい部位のうち一番空いている）');
  await p.click('[data-act=target-part][data-part=胸]'); await p.waitForTimeout(200);
  const items = await p.$$eval(MENU, els => els.map(e => e.querySelector('.name').textContent.replace(/\s*部位 ›$/, '') + '｜' + e.querySelector('.sets').textContent.trim()));
  console.log(items.join('\n'));
  assert.equal(items.length, 3);
  assert.equal(items[0], 'マルチプレス｜25kg × 10回、40kg × 10回、55kg × 10回 × 3、62kg × 10回');
  if (process.argv[2]) await p.screenshot({ path: process.argv[2], fullPage: true });

  await p.click('[data-act=menu-size][data-n="2"]'); await p.waitForTimeout(200);
  assert.equal((await names()).length, 2);
  await p.click('[data-act=menu-size][data-n="3"]'); await p.waitForTimeout(200);
  await p.click('section[aria-label="次のメニュー"] details summary');
  await p.click('[data-act=menu-pin][data-ex=マシンチェストプレス]'); await p.waitForTimeout(200);
  const n2 = await names();
  assert.ok(n2.includes('マシンチェストプレス')); assert.equal(n2.length, 3);
  console.log('✔ 種目数の切り替え・候補から入れる:', n2.join(' → '));

  const last = n2[n2.length - 1];
  await p.click(`${MENU} >> nth=${n2.length - 1} >> [data-act=menu-hide]`); await p.waitForTimeout(300);
  const n3 = await names();
  assert.ok(!n3.includes(last)); assert.equal(n3.length, 3);
  console.log('✔ 別の種目にする:', last, '→', n3.join(' → '));

  const first = n3[0];
  await p.click(`${MENU} >> nth=0 >> .menu-check`); await p.waitForTimeout(300);
  assert.match(await p.textContent('.menu-item.done'), /✓/);
  await p.evaluate(() => { location.hash = '#/history?f=lift'; }); await p.waitForTimeout(300);
  assert.ok((await p.textContent('main')).includes(first));
  console.log('✔ ○タップで記録:', first);
  await p.evaluate(() => { location.hash = '#/'; }); await p.waitForTimeout(300);
  await p.click('.menu-item.done .menu-check'); await p.waitForTimeout(300);
  assert.equal(await p.$('.menu-item.done'), null);
  console.log('✔ もう一度タップで取り消し');

  assert.deepEqual(errs, []);
  await b.close();
  console.log('ALL OK');
})().catch(e => { console.error(e); process.exit(1); });
