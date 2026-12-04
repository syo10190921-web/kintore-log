import test from 'node:test';
import assert from 'node:assert/strict';
import { Store, memoryBackend } from '../js/store.js';
import { importSeed, buildPlan, commitPlan, openReviews } from '../js/apply.js';
import { analyzeGroups, weightPoints, nutrition, groupKey, isComparable, previousFor, movingAverage, periodCompare } from '../js/stats.js';
import { parseSetLine } from '../js/parser.js';

async function fresh() { const s = new Store(memoryBackend()); await s.load(); await importSeed(s); return s; }

test('初期データ: 体重27件・最新は11/23 63.1kg・差9.9kg', async () => {
  const s = await fresh();
  const pts = weightPoints(s.dayList());
  assert.equal(pts.length, 27);
  const last = pts.at(-1);
  assert.equal(last.date, '2026-11-23'); assert.equal(last.w, 63.1);
  assert.equal(Math.round((s.settings.targetWeight - last.w) * 10) / 10, 9.9);
  assert.deepEqual(s.settings.restTimes, { '脚': 90, '体幹': 60 });
});

test('マルチプレス 11/16 と 11/20 は「前回と同じ」', async () => {
  const s = await fresh();
  const { info } = analyzeGroups(s.workoutList());
  const e20 = s.workoutList().find(e => e.exercise === 'マルチプレス' && e.date === '2026-11-20');
  const inf = info.get(e20.id);
  assert.equal(inf.prev.date, '2026-11-16');
  assert.equal(inf.cmp.same, true);
  const e16 = s.workoutList().find(e => e.exercise === 'マルチプレス' && e.date === '2026-11-16');
  assert.equal(info.get(e16.id).pbWeight, true);
});

test('再取り込みしても件数が増えない', async () => {
  const s = await fresh();
  const n = [s.workouts.size, s.cardio.size, s.days.size, s.proposals.length];
  const r = await importSeed(s);
  assert.equal(r.added, 0);
  assert.deepEqual([s.workouts.size, s.cardio.size, s.days.size, s.proposals.length], n);
});

test('取り込み結果の件数', async () => {
  const s = await fresh();
  const r = s.importReport;
  console.log(r.counts, r.detail, 'uncertain', r.uncertainEntries);
  assert.equal(r.detail['体重'].imported, 27);
  assert.equal(r.detail['有酸素'].review, 3); assert.equal(r.detail['有酸素'].imported, 25);
  assert.equal(r.counts.skipped, 4);
});

test('?付き重量は比較・ベストから外れる / g単位は要確認', async () => {
  const s = await fresh();
  const lat = s.workoutList().find(e => e.exercise === 'ラットプルダウン' && e.date === '2026-11-05');
  assert.equal(isComparable(lat), false);
  const g = s.workoutList().find(e => e.exercise === 'マシンチェストプレス' && e.date === '2026-03-27');
  assert.equal(g.unit, 'g'); assert.ok(g.review.length);
  const prev = previousFor(s.workoutList(), { exercise: 'ラットプルダウン', unit: 'kg' }, '2026-11-23');
  assert.equal(prev.date, '2026-08-19');
});

test('要確認を修正すると集計に反映される', async () => {
  const s = await fresh();
  const g = s.workoutList().find(e => e.exercise === 'マシンチェストプレス' && e.date === '2026-03-27');
  let { info } = analyzeGroups(s.workoutList());
  const a12 = s.workoutList().find(e => e.exercise === 'マシンチェストプレス' && e.date === '2026-04-12');
  assert.equal(info.get(a12.id).prev.date, '2026-03-19');
  await s.putWorkout({ ...g, unit: 'kg', review: null });
  ({ info } = analyzeGroups(s.workoutList()));
  assert.equal(info.get(a12.id).prev.date, '2026-03-27');
  assert.ok(openReviews(s).length >= 1);
});

test('貼り付け → 保存で次回の比較対象になる', async () => {
  const s = await fresh();
  const plan = buildPlan(s, `11/23\n●マルチプレス\n25kg × 10回、40kg × 10回、55kg × 10回 × 3、55kg × 8回\n体重 63.0kg\n【食事】\n* プロテイン1杯（タンパク質21.8g）\n【昼】\n・鶏むね定食（たんぱく質35g）\n【歩数】\n8,200歩`, { today: '2026-11-23' });
  const w = plan.items.find(i => i.kind === 'weight');
  assert.ok(w.conflict); // 既存63.1と衝突 → 既定は保持
  await commitPlan(s, plan);
  assert.equal(s.day('2026-11-23').weight, 63.1);
  assert.equal(s.day('2026-11-23').steps, 8200);
  const prev = previousFor(s.workoutList(), { exercise: 'マルチプレス', unit: 'kg' }, '2026-11-25');
  assert.equal(prev.date, '2026-11-23');
  const { info } = analyzeGroups(s.workoutList());
  const cmp = info.get(prev.id).cmp;
  assert.equal(cmp.same, false); console.log(cmp);
});

test('プロテイン2つだけ → 39.8g', () => {
  const s = new Store(memoryBackend());
  const n = nutrition({ checks: { protein1: true, protein2: true }, meals: {} }, s.settings.checklist);
  assert.equal(n.protein, 39.8); assert.equal(n.proteinPartial, false);
  const n2 = nutrition({ checks: { protein1: true, nuts: true }, meals: { lunch: { text: 'プロテイン', protein: 20 } } }, s.settings.checklist);
  assert.equal(n2.proteinPartial, true); assert.equal(n2.dup.length, 1);
});

test('セット表記', () => {
  const r = parseSetLine('55kg × 10回、55kg × 8回');
  assert.deepEqual(r.sets.map(x => [x.w, x.reps, x.n]), [[55, 10, 1], [55, 8, 1]]);
  const r2 = parseSetLine('マルチプレス 55kg 10回 3セット');
  assert.equal(r2.name, 'マルチプレス'); assert.equal(r2.sets[0].n, 3);
});

test('移動平均と期間比較', async () => {
  const s = await fresh();
  const pts = weightPoints(s.dayList());
  const ma = movingAverage(pts);
  console.log(ma.slice(-3));
  const pc = periodCompare(pts, '2026-11-23', 7);
  assert.equal(pc.insufficient, true);
  const pc4 = periodCompare(pts, '2026-11-23', 28);
  console.log(pc4);
});

test('次の目標：前回より少し多い内容を自動で出す（例の通り）', async () => {
  const { targetsForPart, fmtSets } = await import('../js/stats.js');
  const s = await fresh();
  const { groups } = analyzeGroups(s.workoutList());
  const { recent } = targetsForPart(groups, '胸', {}, '2026-11-29');
  const get = (n) => recent.find(x => x.g.exercise === n).t;
  const cp = get('マシンチェストプレス'), mp = get('マルチプレス');
  console.log(recent.map(x => `${x.g.exercise}: ${fmtSets({ sets: x.t.sets, unit: x.t.unit })} ｜ ${x.t.reason}`).join('\n'));
  assert.equal(fmtSets({ sets: cp.sets, unit: cp.unit }), '47kg × 10回、55kg × 6回 × 3');
  assert.equal(fmtSets({ sets: mp.sets, unit: mp.unit }), '25kg × 10回、40kg × 10回、55kg × 10回 × 3、62kg × 10回');
  const key = recent.find(x => x.g.exercise === 'マルチプレス').g.key;
  const custom = { [key]: { setAt: '2026-11-29', unit: 'kg', sets: [{ w: 55, reps: 10, n: 4 }], text: '55kg × 10回 × 4' } };
  assert.equal(targetsForPart(groups, '胸', custom, '2026-11-29').recent.find(x => x.g.exercise === 'マルチプレス').t.source, 'custom');
});

test('スクショ読み取り結果の補正 → 記録として読める', async () => {
  const { cleanOcrText } = await import('../js/ocr-clean.js');
  const { parseLog, KNOWN_PARTS } = await import('../js/parser.js');
  const names = Object.keys(KNOWN_PARTS);
  const raw1 = '11/28 トレ ー ニ ング\n\nse マル チ ブ レス\n\n25kg x 10 回 x 1、40kg x 10 回 x 1、55kg x 10 回 x 3\nes シ ー テ ッ ド ディ ッ プ ス\n\n47kg x 10 回 x 1、55kg x 10[@] x 2\n\nse ペッ クフフ ライ\n\n32lb x 10 回 x 3、40lb x 8 回 x 2';
  const t1 = cleanOcrText(raw1, names);
  const w1 = parseLog(t1, { today: '2026-11-28', partOf: n => KNOWN_PARTS[n] }).records.filter(r => r.type === 'workout');
  assert.deepEqual(w1.map(w => [w.date, w.exercise, w.unit, w.sets.length]), [['2026-11-28', 'マルチプレス', 'kg', 3], ['2026-11-28', 'シーテッドディップス', 'kg', 2], ['2026-11-28', 'ペックフライ', 'lb', 2]]);
  const raw2 = '11 月 28 日 ( 土 ) 胸\n\nマル チ プ レス\n\n25kgx10 回 x1、40kgx10 回 x1、55kgx10 回 x3\nシー テッ ド デ ィ ッ プ ス 47kgx10 回 、55kgx10 回 x2\nペッ ク フ ラ イ 32lbx10 回 x3、40lbx8 回 、40Ibx7 回\nディ ッ プ ス 8 回 、10 回';
  const t2 = cleanOcrText(raw2, names);
  const w2 = parseLog(t2, { today: '2026-11-28', partOf: n => KNOWN_PARTS[n] }).records.filter(r => r.type === 'workout');
  assert.deepEqual(w2.map(w => [w.exercise, w.sets.map(s => `${s.w ?? ''}x${s.reps}x${s.n}`).join(',')]), [
    ['マルチプレス', '25x10x1,40x10x1,55x10x3'], ['シーテッドディップス', '47x10x1,55x10x2'], ['ペックフライ', '32x10x3,40x8x1,40x7x1'], ['ディップス', 'x8x1,x10x1']]);
});

test('実際のスクショ（11/28 ラットプルダウン・チェストプレス）の読み取り結果', async () => {
  const fs = await import('node:fs');
  const { cleanOcrText } = await import('../js/ocr-clean.js');
  const { parseLog, KNOWN_PARTS } = await import('../js/parser.js');
  const raw = fs.readFileSync(new URL('./ocr-sample-raw.txt', import.meta.url), 'utf8');
  const recs = parseLog(cleanOcrText(raw, Object.keys(KNOWN_PARTS)), { today: '2026-11-28', partOf: n => KNOWN_PARTS[n] }).records;
  assert.equal(recs.filter(r => r.type === 'unparsed').length, 0);
  const w = recs.filter(r => r.type === 'workout');
  assert.deepEqual(w.map(x => [x.date, x.exercise, x.sets.map(s => `${s.w}${s.q ? '?' : ''}x${s.reps}x${s.n}`).join(',')]), [
    ['2026-11-28', 'ラットプルダウン', '32?x10x3,40?x10x3,47?x4x3'],
    ['2026-11-28', 'マシンチェストプレス', '47x10x1,55x6x2']]);
});

test('背中の種目のあとに胸の種目があっても部位がずれない', async () => {
  const { parseLog, KNOWN_PARTS } = await import('../js/parser.js');
  const w = parseLog('11/28\n●ラットプルダウン\n32kg × 10回 × 3\n●マシンチェストプレス\n47kg × 10回', { today: '2026-11-28', partOf: n => KNOWN_PARTS[n] }).records.filter(r => r.type === 'workout');
  assert.deepEqual(w.map(x => x.part), ['背中', '胸']);
});

test('コーチ：2〜3種目に絞る（多関節がメイン・動きがかぶらない）', async () => {
  const { targetsForPart } = await import('../js/stats.js');
  const { pickMenu, suggestRotation } = await import('../js/coach.js');
  const { fmtSets } = await import('../js/stats.js');
  const s = await fresh();
  const { groups } = analyzeGroups(s.workoutList());
  const today = '2026-11-29';
  const show = (part, n) => { const d = targetsForPart(groups, part, {}, today); const m = pickMenu([...d.recent, ...d.old], n, today, [], s.workoutList()); console.log(part, n, m.map(x => `${x.g.exercise}${x.coach.caution ? '(腰注意)' : ''}[${fmtSets({ sets: x.t.sets, unit: x.t.unit })}]`).join(' → ')); return m; };
  const chest = show('胸', 3);
  assert.equal(chest.length, 3);
  assert.equal(new Set(chest.map(x => x.g.exercise)).size, 3);
  assert.ok(['マルチプレス', 'ベンチプレス', 'マシンチェストプレス', 'インクラインチェストプレス'].includes(chest[0].g.exercise));
  assert.equal(show('胸', 2).length, 2);
  show('背中', 3); show('肩', 3); show('脚', 3); show('二頭', 2); show('三頭', 2);
  const r = suggestRotation(groups, today);
  console.log('次の部位', r);
  assert.equal(r.part, '脚');
});

test('体型写真の自動フィードバック（記録から）', async () => {
  const { bodyFeedback } = await import('../js/feedback.js');
  const s = await fresh();
  const { info } = analyzeGroups(s.workoutList());
  const f = bodyFeedback({ date: '2026-11-29', prevDate: '2026-10-29', days: s.dayList(), workouts: s.workoutList(), info, settings: s.settings });
  console.log(f.headline); for (const it of f.items) console.log(it.icon, it.head, it.text);
  assert.equal(f.items.length, 5);
  assert.match(f.headline, /体重 \+?-?[\d.]+kg・トレーニング \d+回・自己ベスト \d+回/);
});

test('たまご2個とプロテイン2杯 → 52g、貼り付けでたまご2つともチェック', async () => {
  const { parseLog } = await import('../js/parser.js');
  const s = new Store(memoryBackend());
  const n = nutrition({ checks: { protein1: true, protein2: true, egg1: true, egg2: true }, meals: {} }, s.settings.checklist);
  assert.equal(n.protein, 52); assert.equal(n.proteinPartial, false);
  const r = parseLog('11/30\n【食事】\n* たまご1個\n* たまご1個', { today: '2026-12-01', checklist: s.settings.checklist }).records.filter(x => x.type === 'check');
  assert.deepEqual(r.map(x => x.id), ['egg1', 'egg2']);
});

test('kg（?）＝DRAXのlb表記 → kgに換算して比較対象に', async () => {
  const { convertDraxAll } = await import('../js/apply.js');
  const s = await fresh();
  const before = s.workoutList().filter(e => e.sets?.some(x => x.q)).length;
  const n = await convertDraxAll(s);
  assert.equal(n, before); assert.equal(n, 15);
  assert.equal(s.workoutList().filter(e => e.sets?.some(x => x.q)).length, 0);
  const lat = s.workoutList().find(e => e.exercise === 'ラットプルダウン' && e.date === '2026-11-28');
  assert.equal(lat.machine, 'DRAX'); assert.equal(lat.unit, 'kg');
  assert.deepEqual(lat.sets.map(x => [x.w, x.orig.w]), [[14.5, 32], [18.1, 40], [21.3, 47]]);
  assert.equal(isComparable(lat), true);
  const { info } = analyzeGroups(s.workoutList());
  assert.equal(info.get(lat.id).prev.date, '2026-11-05');
  assert.equal(await convertDraxAll(s), 0); // 2回目は何もしない
  // 貼り付けの「kg（?）」も換算
  const plan = buildPlan(s, '12/2\n●ラットプルダウン\n40kg（?） × 10回 × 3', { today: '2026-12-02' });
  await commitPlan(s, plan);
  const nw = s.workoutList().find(e => e.exercise === 'ラットプルダウン' && e.date === '2026-12-02');
  assert.deepEqual([nw.machine, nw.sets[0].w, nw.sets[0].q], ['DRAX', 18.1, false]);
});

test('有酸素の速度 8:00→8・10:00→10（要確認を外す）', async () => {
  const { fixCardioSpeeds } = await import('../js/apply.js');
  const s = new Store(memoryBackend()); await s.load();
  const { SEED_LOG } = await import('../js/seed-log.js');
  // 旧版の読み取り（速度が要確認）を再現してから直す
  await importSeed(s);
  const old = s.cardioList().map(c => c.raw.includes('速度8:00') || c.raw.includes('速度10:00') || c.raw.includes('6:00') ? { ...c, speed: null, speedRange: null, review: [`速度「x」の表記が曖昧（時速か時間表記か不明）`, ...(c.review || []).filter(x => !x.startsWith('速度'))] } : c);
  await s.putCardios(old);
  const n = await fixCardioSpeeds(s);
  assert.equal(n, 8);
  const get = (d) => s.cardioList().find(c => c.date === d);
  assert.equal(get('2026-09-30').speed, 8); assert.equal(get('2026-09-30').review, null);
  assert.equal(get('2026-05-14').speed, 10);
  assert.equal(get('2026-08-27').speed, 6);
  assert.deepEqual(get('2026-05-25').speedRange, [6, 10]);
  assert.deepEqual(get('2026-05-22').review, ['時間「分44秒」の分が欠けている']); // 時間の要確認は残る
  assert.equal(s.cardioList().filter(c => c.review?.length).length, 3);
  assert.equal(await fixCardioSpeeds(s), 0);
});

test('歩数の取り込み（ショートカットのURL・クリップボードの文字）と栄養成分表示の読み取り', async () => {
  const { parseStepsText } = await import('../js/stepsparse.js');
  const { readLabel } = await import('../js/foodsearch.js');
  if (parseStepsText) {
    assert.deepEqual(parseStepsText('https://x/#/steps?d=2026-12-03&n=8,234'), [{ date: '2026-12-03', steps: 8234 }]);
    assert.deepEqual(parseStepsText('?s=2026-12-02:7012,2026-12-03:8234').map(x => x.steps), [7012, 8234]);
    assert.deepEqual(parseStepsText('2026/12/3 9876歩'), [{ date: '2026-12-03', steps: 9876 }]);
  }
  const l = readLabel('栄養成分表示（100g当たり）エネルギー 120kcal たんぱく質 24.0g 脂質 1.5g 炭水化物 0.5g 内容量 110g');
  assert.deepEqual([l.p, l.kcal], [26.4, 132]);
  assert.equal(readLabel('たんぱく質 23.19\nエネルギー 425kcal').p, 23.1);
});
