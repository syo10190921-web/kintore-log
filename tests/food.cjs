// ブルーベリー追加・食品の説明表示（サーバー起動後に node tests/food.cjs [スクショ保存先]）
const { chromium, devices } = require('playwright');
const assert = require('assert');
const BASE = process.env.BASE || 'http://localhost:8080/';
(async () => {
  const b = await chromium.launch();
  const c = await b.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1, timezoneId: 'Asia/Tokyo' });
  const p = await c.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(BASE); await p.waitForSelector('.menu-item');
  // 旧版の利用者を再現：チェックリストからブルーベリーを消して版を戻す → 再読み込みで追加される
  await p.evaluate(() => new Promise(res => {
    const q = indexedDB.open('kintore-log');
    q.onsuccess = () => { const t = q.result.transaction('kv', 'readwrite'); const kv = t.objectStore('kv');
      kv.get('settings').onsuccess = (ev) => { const v = ev.target.result; v.value.checklist = v.value.checklist.filter(x => x.id !== 'blueberry'); v.value.checklist = v.value.checklist.filter(x => !/^egg/.test(x.id)); delete v.value.checklistVersion; kv.put(v); };
      t.oncomplete = res; };
  }));
  await p.reload(); await p.waitForSelector('.check');
  const labels = await p.$$eval('section[aria-label="今日の食事チェック"] .check .lbl', els => els.map(e => e.textContent));
  assert.ok(labels.includes('ブルーベリー（50g）')); assert.equal(labels.filter(l => l === 'たまご1個').length, 2); assert.equal(labels.length, 11);
  console.log('✔ 既存の利用者にもブルーベリーとたまご1個×2が追加される');
  await p.click('section[aria-label="今日の食事チェック"] .check[data-id=blueberry] .info');
  await p.waitForSelector('.sheet');
  const sheet = await p.textContent('.sheet');
  assert.match(sheet, /効能・効果/); assert.match(sheet, /1日50〜100g/);
  assert.equal(await p.$eval('.check[data-id=blueberry]', e => e.classList.contains('on')), false);
  console.log('✔ ⓘで説明が出る（チェックは付かない）');
  if (process.argv[2]) await p.screenshot({ path: process.argv[2] });
  await p.click('.sheet [data-close]');
  assert.equal(await p.$('.sheet'), null);
  for (const id of ['protein1', 'creatine', 'nuts', 'yogurt', 'miso', 'natto', 'broccoli', 'protein2', 'egg1', 'egg2']) {
    await p.click(`section[aria-label="今日の食事チェック"] .check[data-id=${id}] .info`);
    assert.match(await p.textContent('.sheet'), /効能・効果/, id);
    await p.click('.sheet [data-close]');
  }
  console.log('✔ 11項目すべてに説明がある');
  await p.click('section[aria-label="今日の食事チェック"] .check[data-id=blueberry]'); await p.waitForTimeout(300);
  assert.equal(await p.$eval('.check[data-id=blueberry]', e => e.classList.contains('on')), true);
  console.log('✔ 行のタップでチェックできる');
  assert.deepEqual(errs, []);
  await b.close(); console.log('ALL OK');
})().catch(e => { console.error(e); process.exit(1); });
