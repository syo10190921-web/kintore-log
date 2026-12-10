// 今日の食事チェックの編集（名前・数値の変更、追加、並べ替え、削除）
// サーバー起動後に node tests/checklist-edit.cjs [スクショ保存先]
const { chromium, devices } = require('playwright');
const assert = require('assert');
const BASE = process.env.BASE || 'http://localhost:8080/';
(async () => {
  const b = await chromium.launch();
  const c = await b.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1, timezoneId: 'Asia/Tokyo' });
  const p = await c.newPage();
  p.on('dialog', d => d.accept());
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  const CARD = 'section[aria-label="今日の食事チェック"]';
  const labels = () => p.$$eval(`${CARD} .check .lbl`, els => els.map(e => e.textContent));
  await p.goto(BASE); await p.waitForSelector(`${CARD} [data-act=cl-edit]`);
  await p.click(`${CARD} [data-act=cl-edit]`); await p.waitForSelector(`${CARD} .cl-edit`);
  // 名前とたんぱく質を変える（ナッツ → アーモンド20粒・4.9g）
  const nutsRow = `${CARD} .cl-edit-row >> nth=2`;
  await p.fill(`${nutsRow} >> input[data-k=label]`, 'アーモンド20粒'); await p.press(`${nutsRow} >> input[data-k=label]`, 'Tab');
  await p.fill(`${nutsRow} >> input[data-k=protein]`, '4.9'); await p.press(`${nutsRow} >> input[data-k=protein]`, 'Tab');
  await p.waitForTimeout(200);
  // 追加
  await p.fill(`${CARD} .cl-edit input[placeholder^="追加する項目"]`, 'オートミール30g');
  await p.click(`${CARD} .cl-edit [data-act=cl-add]`); await p.waitForTimeout(300);
  // 並べ替え（2番目を上へ）
  await p.click(`${CARD} .cl-edit-row >> nth=1 >> [data-act=cl-move][data-dir="-1"]`); await p.waitForTimeout(300);
  // 削除（味噌汁）
  const miso = await p.$$eval(`${CARD} .cl-edit-row input[data-k=label]`, els => els.findIndex(e => e.value === '味噌汁'));
  await p.click(`${CARD} .cl-edit-row >> nth=${miso} >> [data-act=cl-del]`); await p.waitForTimeout(300);
  if (process.argv[2]) await p.screenshot({ path: process.argv[2], fullPage: true });
  await p.click(`${CARD} .cl-edit > [data-act=cl-edit]`); await p.waitForTimeout(300);
  const l = await labels();
  console.log(l.join(' / '));
  assert.equal(l[0], 'クレアチン'); assert.equal(l[1], 'プロテイン1杯');
  assert.ok(l.includes('アーモンド20粒')); assert.ok(l.includes('オートミール30g')); assert.ok(!l.includes('味噌汁'));
  // 変更が集計に効く
  await p.click(`${CARD} .check:has-text("アーモンド20粒")`); await p.waitForTimeout(300);
  assert.match(await p.textContent('[aria-label="今日のPFC"]'), /4\.9/);
  // 再読み込みしても残る
  await p.reload(); await p.waitForSelector(`${CARD} .check`);
  assert.deepEqual(await labels(), l);
  console.log('✔ 名前・たんぱく質の変更、追加、並べ替え、削除が保存され、集計にも反映');
  assert.deepEqual(errs, []);
  await b.close(); console.log('ALL OK');
})().catch(e => { console.error(e); process.exit(1); });
