// 起動
import { ctx, render, installEvents, toast } from './core.js';
import { Store, idbBackend } from './store.js';
import { importSeed } from './apply.js';
import { installChartHandlers } from './charts.js';
import './views-main.js';
import './views-record.js';
import './views-data.js';

async function boot() {
  installEvents();
  installChartHandlers(document);
  ctx.store = new Store(idbBackend());
  await ctx.store.load();
  let seeded = false;
  if (!ctx.store.importReport && ctx.store.workouts.size === 0 && ctx.store.applied.size === 0) {
    await importSeed(ctx.store);
    seeded = true;
  }
  window.addEventListener('hashchange', () => render());
  await render();
  if (seeded) toast('過去ログを取り込みました（設定 › 取り込み結果）');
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
