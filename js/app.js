// 起動
import { ctx, render, installEvents, toast } from './core.js';
import { Store, idbBackend } from './store.js';
import { importSeed, convertDraxAll, fixCardioSpeeds } from './apply.js';
import { SEED_VERSION } from './seed-log.js';
import { KNOWN_PARTS } from './parser.js';
import { installChartHandlers } from './charts.js';
import './views-main.js';
import './views-record.js';
import './views-data.js';
import './views-food.js';
import './steps.js';

async function boot() {
  installEvents();
  installChartHandlers(document);
  ctx.store = new Store(idbBackend());
  await ctx.store.load();
  let seeded = false;
  if (!ctx.store.importReport && ctx.store.workouts.size === 0 && ctx.store.applied.size === 0) {
    await importSeed(ctx.store);
    await convertDraxAll(ctx.store);
    seeded = true;
  }
  window.addEventListener('hashchange', () => render());
  await render();
  if (seeded) toast('過去ログを取り込みました（設定 › 取り込み結果）');
  // 食事チェックリストにブルーベリーを追加（一度だけ。消した場合は戻さない）
  if ((ctx.store.settings.checklistVersion || 1) < 2) {
    const cl = ctx.store.settings.checklist;
    if (!cl.some(c => c.id === 'blueberry' || /ブルーベリー/.test(c.label))) cl.push({ id: 'blueberry', label: 'ブルーベリー（50g）', protein: 0.3, kcal: 24 });
    ctx.store.settings.checklistVersion = 2; await ctx.store.saveSettings();
    if (!seeded) render();
  }
  // たまご1個を2つ追加（一度だけ）
  if ((ctx.store.settings.checklistVersion || 1) < 3) {
    const cl = ctx.store.settings.checklist;
    for (const id of ['egg1', 'egg2']) if (!cl.some(c => c.id === id)) cl.push({ id, label: 'たまご1個', protein: 6.1, kcal: 71 });
    ctx.store.settings.checklistVersion = 3; await ctx.store.saveSettings();
    if (!seeded) render();
  }
  // たまご・ブルーベリーに脂質・炭水化物を追加（PFC集計用）
  if ((ctx.store.settings.checklistVersion || 1) < 4) {
    const fc = { egg1: [5.1, 0.2], egg2: [5.1, 0.2], blueberry: [0.1, 6.4] };
    for (const c of ctx.store.settings.checklist) if (fc[c.id] && c.fat == null) { c.fat = fc[c.id][0]; c.carb = fc[c.id][1]; }
    ctx.store.settings.checklistVersion = 4; await ctx.store.saveSettings();
  }
  // 「kg（?）」＝DRAXのlb表記 → kgに換算（一度だけ）
  if (!ctx.store.settings.draxFixed) {
    const n = await convertDraxAll(ctx.store);
    ctx.store.settings.draxFixed = 1; await ctx.store.saveSettings();
    if (n) { await render(); toast(`「kg（?）」の記録${n}件を、DRAXのlb表記としてkgに換算しました`); }
  }
  // 有酸素の速度「8:00」＝時速8 として要確認を外す（一度だけ）
  if (!ctx.store.settings.cardioSpeedFixed) {
    const n = await fixCardioSpeeds(ctx.store);
    ctx.store.settings.cardioSpeedFixed = 1; await ctx.store.saveSettings();
    if (n && !seeded) { await render(); toast(`有酸素${n}件の速度（8:00→8 など）を直し、要確認から外しました`); }
  }
  // 過去ログが新しい版になっていたら、増えた分だけ追加する（取り込み済み・記録済みのものは重複させない）
  if ((ctx.store.settings.seedVersion || 1) < SEED_VERSION) {
    const before = ctx.store.workouts.size;
    const r = await importSeed(ctx.store);
    await convertDraxAll(ctx.store);
    // 貼り付け・スクショで部位がずれて保存されたものを直す（例：胸の種目が「背中」になっていた）
    const fixed = ctx.store.workoutList().filter(e => e.source !== 'seed' && KNOWN_PARTS[e.exercise] && e.part !== KNOWN_PARTS[e.exercise]).map(e => ({ ...e, part: KNOWN_PARTS[e.exercise] }));
    if (fixed.length) await ctx.store.putWorkouts(fixed);
    ctx.store.settings.seedVersion = SEED_VERSION; await ctx.store.saveSettings();
    if (!seeded) { await render(); toast(`11/28までのログを反映しました（追加 ${ctx.store.workouts.size - before}件${r.skippedExisting ? `・記録済み ${r.skippedExisting}件はそのまま` : ''}）`); }
  }
  try { if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist(); } catch { }
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('./sw.js').catch(() => { });
  }
  // 日付が変わったら今日の画面を更新
  let day = ctx.today();
  setInterval(() => { const t = ctx.today(); if (t !== day) { day = t; if ((location.hash || '#/') === '#/') render(); } }, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && ctx.today() !== day) { day = ctx.today(); render(); } });
}
boot().catch(e => {
  document.getElementById('app').innerHTML = `<div class="empty">起動できませんでした：${String(e.message || e)}</div>`;
  console.error(e);
});
