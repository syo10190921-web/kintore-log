// 栄養成分表示の写真 → 自動でPFC記録、歩数の取り込み（URL・クリップボード）
// サーバー起動後に node tests/auto-pfc-steps.cjs 成分表示の写真... [--shot 保存先]
const { chromium, devices } = require('playwright');
const assert = require('assert');
const BASE = process.env.BASE || 'http://localhost:8080/';
(async () => {
  const args = process.argv.slice(2);
  const si = args.indexOf('--shot'); const shot = si >= 0 ? args.splice(si, 2)[1] : null;
  const b = await chromium.launch();
  const c = await b.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1, timezoneId: 'Asia/Tokyo', permissions: ['clipboard-read', 'clipboard-write'] });
  const p = await c.newPage();
  await p.clock.setFixedTime(new Date('2026-12-04T12:30:00+09:00'));
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(BASE); await p.waitForSelector('[data-change=food-photo]', { state: 'attached' });

  for (const img of args) {
    await p.evaluate(() => { location.hash = '#/'; }); await p.waitForTimeout(300);
    await p.setInputFiles('section[aria-label="今日の食事チェック"] input[data-change=food-photo]', img);
    await p.waitForSelector('.sheet .auto .notice, .sheet .ocr-raw', { timeout: 120000, state: 'attached' });
    await p.waitForTimeout(300);
    const auto = await p.textContent('.sheet .auto');
    console.log(`--- ${img}\n自動記録:`, auto.replace(/\s+/g, ' ').trim() || '(なし)');
    if (shot) { await p.screenshot({ path: shot }); }
    assert.match(auto, /自動で記録しました/);
    await p.click('.sheet [data-close]'); await p.waitForTimeout(300);
  }
  await p.evaluate(() => { location.hash = '#/day/2026-12-04'; }); await p.waitForTimeout(400);
  const pfc = await p.textContent('[data-testid=pfc]');
  console.log('昼食のPFC:', pfc.trim());

  // 取り消し
  await p.evaluate(() => { location.hash = '#/'; }); await p.waitForTimeout(300);
  await p.setInputFiles('section[aria-label="今日の食事チェック"] input[data-change=food-photo]', args[0]);
  await p.waitForSelector('.sheet .auto .notice', { timeout: 120000 });
  await p.click('.sheet [data-undo-auto]'); await p.waitForTimeout(300);
  await p.click('.sheet [data-close]'); await p.waitForTimeout(300);
  await p.evaluate(() => { location.hash = '#/day/2026-12-04'; }); await p.waitForTimeout(400);
  assert.equal((await p.textContent('[data-testid=pfc]')).trim(), pfc.trim());
  console.log('✔ 取り消すと記録が消える');

  // 歩数：ショートカットのURLで開く
  await p.evaluate(() => { location.hash = '#/steps?d=2026-12-03&n=8234'; }); await p.waitForTimeout(800);
  assert.match(await p.textContent('#stepsres'), /8,234歩/);
  await p.evaluate(() => { location.hash = '#/day/2026-12-03'; }); await p.waitForTimeout(400);
  assert.equal(await p.inputValue('input[data-f=steps]'), '8234');
  assert.match(await p.textContent('main'), /ヘルスケアから取り込み/);
  console.log('✔ ショートカットのURLで歩数（12/3 8,234歩）を記録');
  // 歩数：クリップボードから
  await p.evaluate(() => navigator.clipboard.writeText('https://syo10190921-web.github.io/kintore-log/#/steps?d=2026-12-02&n=10021'));
  await p.evaluate(() => { location.hash = '#/day/2026-12-02'; }); await p.waitForTimeout(400);
  await p.click('[data-act=steps-clip]'); await p.waitForTimeout(500);
  assert.equal(await p.inputValue('input[data-f=steps]'), '10021');
  console.log('✔ クリップボードから歩数（12/2 10,021歩）を記録');
  assert.deepEqual(errs, []);
  await b.close(); console.log('ALL OK');
})().catch(e => { console.error(e); process.exit(1); });
