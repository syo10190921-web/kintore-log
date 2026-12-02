// イラスト（部位・食品）と体型写真（サーバー起動後に node tests/illust.cjs 写真 [スクショ保存先ディレクトリ]）
const { chromium, devices } = require('playwright');
const assert = require('assert');
const BASE = process.env.BASE || 'http://localhost:8080/';
(async () => {
  const [img, outDir] = process.argv.slice(2);
  const b = await chromium.launch();
  const c = await b.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1, timezoneId: 'Asia/Tokyo' });
  const p = await c.newPage();
  await p.clock.setFixedTime(new Date('2026-11-29T09:00:00+09:00'));
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(BASE); await p.waitForSelector('.menu-item');
  // メニューの種目名 → 部位のイラスト
  await p.click('[data-act=target-part][data-part=背中]'); await p.waitForTimeout(200);
  await p.click('section[aria-label="次のメニュー"] > .menu-item >> nth=0 >> [data-act=ex-muscles]');
  await p.waitForSelector('.sheet .body-illust');
  assert.match(await p.textContent('.sheet'), /主に鍛える：広背筋/);
  assert.equal(await p.$eval('.sheet [data-m=lats]', e => e.getAttribute('fill')), 'var(--mus-primary)');
  const sheet = await p.textContent('.sheet');
  for (const k of ['準備', 'やり方', '効かせるコツ', 'よくある間違い', '呼吸', '回数・セットの目安', '腰・関節を守るポイント', '鍛える筋肉の解説', 'あなたの記録']) assert.ok(sheet.includes(k), k);
  assert.match(sheet, /肘を脇腹に向かって下ろす/);
  console.log('✔ 種目名タップで詳しい説明（準備・やり方・コツ・間違い・呼吸・目安・安全・筋肉・自分の記録）');
  if (outDir) { await p.screenshot({ path: outDir + '/sheet-muscle.png' }); await p.$eval('.sheet', e => { e.scrollTop = 700; }); await p.screenshot({ path: outDir + '/sheet-guide.png' }); }
  await p.click('.sheet [data-close]');
  console.log('✔ 種目名タップで鍛える部位のイラスト');
  // 食品のイラスト
  await p.click('section[aria-label="今日の食事チェック"] .check[data-id=broccoli] .info');
  await p.waitForSelector('.sheet .food-illust');
  if (outDir) await p.screenshot({ path: outDir + '/sheet-food.png' });
  await p.click('.sheet [data-close]');
  console.log('✔ 食品の説明にイラスト');
  // 種目別画面にも部位
  await p.evaluate(() => { location.hash = '#/ex/' + encodeURIComponent('ラテラルライズ'); }); await p.waitForTimeout(300);
  assert.match(await p.textContent('main'), /肩の横/);
  // 体型写真
  await p.evaluate(() => { location.hash = '#/body'; }); await p.waitForTimeout(300);
  await p.setInputFiles('input[data-change=bodyphoto-add]', img); await p.waitForTimeout(800);
  await p.fill('textarea[data-change=bodyphoto-note]', 'お腹まわりは維持。肩と胸の上部を大きくしたい'); await p.press('textarea[data-change=bodyphoto-note]', 'Tab'); await p.waitForTimeout(300);
  await p.fill('input[data-change=bodyphoto-date]', '2026-10-01'); await p.press('input[data-change=bodyphoto-date]', 'Tab'); await p.waitForTimeout(400);
  await p.setInputFiles('input[data-change=bodyphoto-add]', img); await p.waitForTimeout(800);
  await p.reload(); await p.waitForTimeout(800);
  await p.evaluate(() => { location.hash = '#/body'; }); await p.waitForTimeout(500);
  const card = await p.textContent('section[aria-label="体型写真"]');
  assert.match(card, /2枚/); assert.match(card, /最初と最新を比べる/);
  const notes = await p.$$eval('textarea[data-change=bodyphoto-note]', els => els.map(e => e.value));
  assert.ok(notes.includes('お腹まわりは維持。肩と胸の上部を大きくしたい'));
  assert.ok(await p.$('section[aria-label="体型写真"] img[src^=blob]'));
  assert.match(card, /🤖 自動フィードバック/); assert.match(card, /最初から最新までの振り返り/); assert.match(card, /トレーニング \d+回/);
  console.log('✔ 自動フィードバック表示');
  if (outDir) { await p.$eval('section[aria-label="体型写真"]', e => e.scrollIntoView()); await p.screenshot({ path: outDir + '/bodyphotos.png' }); }
  console.log('✔ 体型写真の追加・日付変更・フィードバック保存（再読み込み後も残る）・比較');
  assert.deepEqual(errs, []);
  await b.close(); console.log('ALL OK');
})().catch(e => { console.error(e); process.exit(1); });
