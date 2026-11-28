// 画面操作での動作確認（サーバー起動後に node tests/e2e.cjs）
const { chromium, devices } = require('playwright');
const assert = require('assert');
const BASE = process.env.BASE || 'http://localhost:8080/';
const ok = (m) => console.log('✔', m);
(async () => {
  const b = await chromium.launch();
  const c = await b.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1, timezoneId: 'Asia/Tokyo' });
  const p = await c.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  const nav = async (h) => { await p.evaluate(h => { location.hash = h; }, h); await p.waitForTimeout(250); };
  const countAll = () => p.evaluate(() => new Promise(r => {
    const q = indexedDB.open('kintore-log');
    q.onsuccess = () => {
      const names = ['workouts', 'cardio', 'days'];
      const t = q.result.transaction(names); const out = {}; let n = 0;
      for (const s of names) { const rq = t.objectStore(s).count(); rq.onsuccess = () => { out[s] = rq.result; if (++n === names.length) r(out); }; }
    };
  }));
  await p.goto(BASE);
  await p.waitForSelector('[data-testid=latest-weight]');

  // 1
  assert.equal(await p.textContent('[data-testid=latest-weight]'), '63.1kg');
  assert.match(await p.textContent('[data-testid=to-target]'), /あと 9\.9kg/);
  assert.match(await p.textContent('main'), /2026\/11\/23\(月\) 計測/);
  ok('1. 最新体重 11/23 63.1kg・73kgまで あと9.9kg');

  // 2
  await nav('#/ex/' + encodeURIComponent('マルチプレス'));
  assert.match(await p.textContent('[data-testid=compare]'), /前回（11\/16\(月\)）と同じ/);
  ok('2. マルチプレス 11/16→11/20「前回と同じ」');

  // 5（前半）再読み込み・再取り込み
  const before = await countAll();
  await nav('#/'); await p.reload(); await p.waitForSelector('[data-testid=latest-weight]');
  await nav('#/settings'); await p.click('text=初期ログを再取り込み');
  await p.waitForTimeout(400);
  const after = await countAll();
  assert.deepEqual(after, before);
  ok(`5. 再読み込み・再取り込み後も件数不変 ${JSON.stringify(after)}`);

  // 3 貼り付け
  await nav('#/paste');
  await p.fill('#pastebox', '【筋トレ】\n11/23\n【体重】\n63.4kg\n●マルチプレス\n25kg × 10回、40kg × 10回、55kg × 10回 × 3、57.5kg × 6回\n●シーテッドディップス\n55kg × 10回 × 2\n有酸素 傾斜5.0速度5.0時間30分\n【歩数】\n8,200歩');
  await p.click('[data-act=paste-parse]');
  await p.waitForSelector('#preview');
  assert.match(await p.textContent('#preview'), /保存済み：63\.1kg/);
  await p.click('#preview >> text=この内容で保存');
  await p.waitForTimeout(400);
  await nav('#/history');
  assert.match(await p.textContent('main'), /57\.5kg × 6回/);
  await nav('#/ex/' + encodeURIComponent('マルチプレス'));
  const mp = await p.textContent('main');
  assert.match(mp, /今回\s*2026\/11\/23/);
  assert.match(mp, /最高重量 55→57\.5kg/);
  assert.match(mp, /最高重量更新/);
  await nav('#/entry/new?date=2026-11-24&ex=' + encodeURIComponent('マルチプレス'));
  assert.match(await p.textContent('#prevpanel'), /前回 2026\/11\/23/);
  await nav('#/');
  assert.equal(await p.textContent('[data-testid=latest-weight]'), '63.1kg');
  ok('3. 貼り付け保存 → 履歴・グラフ・次回の比較対象（前回=11/23）に反映。既存体重は上書きしない');

  // 4 プロテインだけ
  await nav('#/day/2026-11-22');
  await p.click('[data-act=toggle-check][data-id=protein1]');
  await p.click('[data-act=toggle-check][data-id=protein2]');
  await p.waitForTimeout(200);
  assert.match(await p.textContent('main'), /記録済みたんぱく質\s*39\.8g/);
  ok('4. 21.8g + 18g のプロテインだけ → 記録済みたんぱく質 39.8g');

  // 6 曖昧な記録の修正
  await nav('#/review');
  const nReview = (await p.$$('main section.card')).length;
  await nav('#/ex/' + encodeURIComponent('マシンチェストプレス'));
  assert.doesNotMatch(await p.textContent('main'), /前回 3\/27/);
  await nav('#/entry/' + encodeURIComponent('seed:wo:2026-03-27:マシンチェストプレス:g#1'));
  await p.selectOption('select[data-k=unit]', 'kg');
  await p.click('text=修正して確認済みにする');
  await p.waitForTimeout(300);
  await nav('#/ex/' + encodeURIComponent('マシンチェストプレス'));
  const cp = await p.textContent('main');
  assert.match(cp, /38kg × 10回 × 4/);
  assert.match(cp, /前回 3\/27\(金\) との比較/);
  await nav('#/review');
  assert.equal((await p.$$('main section.card')).length, nReview - 1);
  ok('6. 38g→38kg に修正 → 要確認が1件減り、前回比較・推移に反映');

  // 5（後半）
  await p.reload(); await p.waitForTimeout(500);
  await nav('#/history');
  assert.match(await p.textContent('main'), /57\.5kg × 6回/);
  ok('5. 再読み込み後も新しい記録が残る');

  assert.deepEqual(errs, []);
  await b.close();
  console.log('ALL OK');
})().catch(e => { console.error(e); process.exit(1); });
