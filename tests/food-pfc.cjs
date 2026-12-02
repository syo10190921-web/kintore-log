// 食べ物の写真 → 候補・成分表示の読み取り → PFC 記録、メニュー検索、自分の登録
// サーバー起動後に node tests/food-pfc.cjs メニュー名の写真 成分表示の写真 [スクショ保存先]
const { chromium, devices } = require('playwright');
const assert = require('assert');
const BASE = process.env.BASE || 'http://localhost:8080/';
(async () => {
  const [menuImg, labelImg, shot] = process.argv.slice(2);
  const b = await chromium.launch();
  const c = await b.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1, timezoneId: 'Asia/Tokyo' });
  const p = await c.newPage();
  await p.clock.setFixedTime(new Date('2026-12-02T12:30:00+09:00'));
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(BASE); await p.waitForSelector('[data-change=food-photo]', { state: 'attached' });
  const closeSheet = async () => { await p.click('.sheet [data-close]'); await p.waitForTimeout(300); };

  // 1) メニュー名が写った写真 → 候補
  await p.setInputFiles('section[aria-label="今日の食事チェック"] input[data-change=food-photo]', menuImg);
  await p.waitForSelector('.sheet .sugg .food-row', { timeout: 120000 });
  const sugg = await p.textContent('.sheet .sugg');
  assert.match(sugg, /チキン南蛮定食/); assert.match(sugg, /やよい軒/);
  assert.equal(await p.$eval('.sheet select[data-f=slot]', e => e.value), 'lunch');
  await p.click('.sheet .sugg [data-add="s:0"]'); await p.waitForTimeout(300);
  if (shot) await p.screenshot({ path: shot });
  await closeSheet();
  console.log('✔ 写真のメニュー名から候補（やよい軒 チキン南蛮定食）→ 昼食に追加');

  // 2) 栄養成分表示の写真 → 数値を読み取り
  await p.setInputFiles('section[aria-label="今日の食事チェック"] input[data-change=food-photo]', labelImg);
  await p.waitForFunction(() => /成分表示/.test(document.querySelector('.sheet .sugg')?.textContent || ''), null, { timeout: 120000 });
  console.log('読み取った文字:', JSON.stringify(await p.textContent('.sheet .ocr-raw')));
  const sg = await p.textContent('.sheet .sugg');
  assert.match(sg, /P 23\.1g・F 12g・C (55\.2|56\.2)g・425kcal/);
  const cVal = Number(sg.match(/C ([\d.]+)g/)[1]);
  await p.click('.sheet .sugg [data-add="s:0"]'); await p.waitForTimeout(300);
  await closeSheet();
  console.log('✔ 栄養成分表示の数字を読み取って追加');

  // 3) 検索して量×2で追加
  await p.evaluate(() => { location.hash = '#/body'; }); await p.waitForTimeout(400);
  await p.click('[data-act=food-pick]');
  await p.fill('.sheet [data-f=q]', 'すき家 牛丼 並盛'); await p.waitForTimeout(200);
  await p.click('.sheet [data-qty="2"]');
  const first = await p.textContent('.sheet .results .food-row');
  assert.match(first, /すき家/); assert.match(first, /公式/);
  await p.click('.sheet .results [data-add="r:0"]'); await p.waitForTimeout(300);
  // 4) 見つからない → 自分で入力して登録
  await p.click('.sheet details summary');
  await p.fill('.sheet [data-m=name]', '近所の定食屋 唐揚げ定食'); await p.fill('.sheet [data-m=p]', '35'); await p.fill('.sheet [data-m=kcal]', '900');
  await p.click('.sheet [data-manual]'); await p.waitForTimeout(300);
  await p.fill('.sheet [data-f=q]', '近所'); await p.waitForTimeout(200);
  assert.match(await p.textContent('.sheet .results'), /自分の登録/);
  await closeSheet();
  console.log('✔ 検索して量×2で追加・見つからない料理を自分で登録（次から検索に出る）');

  // 5) その日の記録に反映
  await p.evaluate(() => { location.hash = '#/day/2026-12-02'; }); await p.waitForTimeout(500);
  const main = await p.textContent('main');
  assert.match(main, /チキン南蛮定食/); assert.match(main, /写真の栄養成分表示/); assert.match(main, /牛丼（並盛） ×2/); assert.match(main, /近所の定食屋 唐揚げ定食/); assert.doesNotMatch(main, /唐揚げ定食 ×2/);
  const pfc = await p.textContent('[data-testid=pfc]');
  console.log('PFC表示:', pfc.trim()); console.log(await p.$$eval('.food-item', els => els.map(e => e.textContent.replace(/\s+/g, ' '))));
  // チキン南蛮 27.6 + 表示 23.1 + すき家牛丼並 21.7×2 + 35 = 129.1
  assert.match(pfc, /P 129\.1g/);
  console.log('✔ その日の記録・PFC合計に反映（P 129.1g）');
  assert.deepEqual(errs, []);
  await b.close(); console.log('ALL OK');
})().catch(e => { console.error(e); process.exit(1); });
