// アプリ共通：ルーティング・イベント・共通部品
import { todayJST, esc, fmtNum, fmtDate } from './util.js';
import { foodInfo } from './foods.js';
import { foodSvg, bodySvg, musclesFor, MUSCLE_NAME } from './illust.js';
import { COACH } from './coach.js';
import { EX_GUIDE, MUSCLE_INFO } from './exguide.js';
import { analyzeGroups, fmtSets, kindOf, volumeLabel, setCount, hasOpenReview, isComparable, nutrition, targetFor } from './stats.js';

export const ctx = { store: null, today: () => todayJST(), ui: {} };
const routes = [];
const actions = {};
export function route(re, fn) { routes.push({ re, fn }); }
export function on(name, fn) { actions[name] = fn; }
export function go(hash, replace = false) {
  if (replace) { history.replaceState(null, '', hash); render(); }
  else if (location.hash === hash) render();
  else location.hash = hash;
}

let analysisCache = null, analysisVer = -1, ver = 0;
export function bump() { ver++; }
export function analysis() {
  const v = `${ver}:${ctx.store.rev}`;
  if (analysisVer !== v || !analysisCache) { analysisCache = analyzeGroups(ctx.store.workoutList()); analysisVer = v; }
  return analysisCache;
}

export function parseHash() {
  const h = location.hash.replace(/^#/, '') || '/';
  const [path, qs] = h.split('?');
  return { path, q: new URLSearchParams(qs || '') };
}

const NAV = [
  { href: '#/', key: 'home', label: '今日', icon: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>' },
  { href: '#/history', key: 'history', label: '履歴', icon: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>' },
  { href: '#/exercise', key: 'exercise', label: '種目別', icon: '<path d="M6 7v10M3 9v6M18 7v10M21 9v6M6 12h12"/>' },
  { href: '#/body', key: 'body', label: '体重・食事', icon: '<path d="M4 19l5-6 4 3 7-9"/><circle cx="20" cy="7" r="1"/>' },
];

export async function render() {
  const { path, q } = parseHash();
  let out = null;
  for (const r of routes) {
    const m = path.match(r.re);
    if (m) { out = await r.fn(m, q); break; }
  }
  if (!out) { location.hash = '#/'; return; }
  const app = document.getElementById('app');
  const back = out.back ? `<button class="iconbtn" data-act="back" data-to="${esc(out.back)}" aria-label="戻る">‹ 戻る</button>` : '';
  app.innerHTML = `
    <header class="topbar">${back}<h1>${out.title}</h1>${out.right || ''}</header>
    <main id="main">${out.html}</main>
    <nav class="bottomnav">${NAV.map(n => `<a href="${n.href}" class="${out.nav === n.key ? 'on' : ''}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${n.icon}</svg>${n.label}</a>`).join('')}</nav>`;
  if (!out.keepScroll) window.scrollTo(0, ctx.ui.scrollTo || 0);
  ctx.ui.scrollTo = 0;
  out.after?.();
  renderTimer();
}

export function installEvents() {
  document.addEventListener('click', (ev) => {
    const el = ev.target.closest('[data-act]');
    if (!el) return;
    const fn = actions[el.dataset.act];
    if (fn) { ev.preventDefault(); fn(el, ev); }
  });
  document.addEventListener('change', (ev) => {
    const el = ev.target.closest('[data-change]');
    if (el && actions[el.dataset.change]) actions[el.dataset.change](el, ev);
  });
  document.addEventListener('input', (ev) => {
    const el = ev.target.closest('[data-input]');
    if (el && actions[el.dataset.input]) actions[el.dataset.input](el, ev);
  });
  on('back', (el) => go(el.dataset.to || '#/'));
  on('go', (el) => go(el.dataset.to));
}

let toastTimer = null;
export function toast(msg) {
  let t = document.querySelector('.toast');
  if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 2200);
}

// ---------- 休憩タイマー ----------
let timer = null;
export function startTimer(sec) {
  timer = { end: Date.now() + sec * 1000, sec };
  renderTimer();
}
function renderTimer() {
  let el = document.querySelector('.timer');
  if (!timer) { el?.remove(); return; }
  if (!el) { el = document.createElement('div'); el.className = 'timer'; document.body.appendChild(el); }
  const left = Math.ceil((timer.end - Date.now()) / 1000);
  if (left <= 0) {
    el.classList.add('done');
    el.innerHTML = `休憩終了 <button data-act="timer-close">閉じる</button>`;
    if (!timer.buzzed) { timer.buzzed = true; navigator.vibrate?.([200, 100, 200]); }
    return;
  }
  el.classList.remove('done');
  el.innerHTML = `⏱ ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} <button data-act="timer-close">止める</button>`;
}
setInterval(() => { if (timer) renderTimer(); }, 500);
on('timer-close', () => { timer = null; renderTimer(); });
on('timer', (el) => startTimer(Number(el.dataset.sec)));

// ---------- 共通部品 ----------
export function restSecFor(part) {
  const s = ctx.store.settings;
  return s.restTimes?.[part] ?? s.defaultRest ?? 90;
}

export function cmpBadges(e, inf) {
  const b = [];
  if (e.status === 'rest') b.push('<span class="badge">休養</span>');
  if (e.status === 'cancel') b.push('<span class="badge">中止・メモ</span>');
  if (hasOpenReview(e)) b.push('<span class="badge warn">要確認</span>');
  if ((e.sets || []).some(s => s.q)) b.push('<span class="badge warn">?付き（比較対象外）</span>');
  if (inf?.pbWeight) b.push(`<span class="badge good">🏆 ${kindOf(e) === 'weight' ? '最高重量' : '最高記録'}更新</span>`);
  for (const p of inf?.pbReps || []) b.push(`<span class="badge good">🏆 ${fmtNum(p.w, 2)}${e.unit}で最多${p.reps}回</span>`);
  if (inf?.cmp) {
    if (inf.cmp.same) b.push('<span class="badge info">前回と同じ</span>');
    else {
      if (inf.cmp.weight.length) b.push('<span class="badge info">重量が変化</span>');
      if (inf.cmp.reps.length) b.push('<span class="badge info">回数が変化</span>');
      if (inf.cmp.sets.length) b.push('<span class="badge info">セット数が変化</span>');
    }
  } else if (isComparable(e) && inf && !inf.prev) b.push('<span class="badge">初回</span>');
  return b.join('');
}

export function cmpDetail(cmp, prev) {
  if (!cmp) return '';
  if (cmp.same) return `<div class="cmp"><span class="k">前回比較</span>前回（${fmtDate(prev.date)}）と同じ</div>`;
  const rows = [];
  if (cmp.weight.length) rows.push(`<div class="cmp"><span class="k">重量</span>${cmp.weight.map(esc).join('<br><span class="k"></span>')}</div>`);
  if (cmp.reps.length) rows.push(`<div class="cmp"><span class="k">回数</span>${cmp.reps.map(esc).join('<br><span class="k"></span>')}</div>`);
  if (cmp.sets.length) rows.push(`<div class="cmp"><span class="k">セット数</span>${cmp.sets.map(esc).join('<br><span class="k"></span>')}</div>`);
  if (cmp.other.length) rows.push(`<div class="cmp"><span class="k">その他</span>${cmp.other.map(esc).join('、')}</div>`);
  return `<div class="tiny muted">前回 ${fmtDate(prev.date)} との比較</div>${rows.join('')}`;
}

export function entryHtml(e, { showDate = false, showName = true, detail = false, act = true } = {}) {
  const { info } = analysis();
  const inf = info.get(e.id);
  const sets = e.sets?.length ? fmtSets(e) : '';
  const meta = [];
  if (e.machine) meta.push(`マシン：${esc(e.machine)}`);
  if (e.sets?.length) meta.push(`${setCount(e, false)}セット`, (e.sets || []).every(s => s.q) ? '総負荷量 —（?付きのため集計外）' : `総負荷量 ${volumeLabel(e)}${(e.sets || []).some(s => s.q) ? '（?除く）' : ''}`);
  const tags = [];
  if (e.form) tags.push(`フォーム：${esc(e.form)}`);
  if (e.hard) tags.push(`きつさ：${esc(e.hard)}`);
  if (e.backPain) tags.push(`腰：${esc(e.backPain)}`);
  if (e.nextNote) tags.push(`次回：${esc(e.nextNote)}`);
  const memo = e.memo && ![e.form, e.backPain, e.nextNote].includes(e.memo) ? esc(e.memo) : '';
  return `<div class="entry ${act ? 'tap' : ''}" ${act ? `data-act="go" data-to="#/entry/${encodeURIComponent(e.id)}"` : ''}>
    <div class="row">${showDate ? `<span class="muted small">${fmtDate(e.date)}</span>` : ''}${showName ? `<span class="name">${esc(e.exercise)}</span>` : ''}</div>
    ${sets ? `<div class="sets">${esc(sets)}</div>` : ''}
    ${e.pending?.length ? `<div class="sets">未確定：${e.pending.map(esc).join('、')}</div>` : ''}
    ${meta.length ? `<div class="tiny muted">${meta.join('・')}</div>` : ''}
    ${tags.length ? `<div class="tiny">${tags.join('　')}</div>` : ''}
    ${memo ? `<div class="tiny muted">メモ：${memo}</div>` : ''}
    ${hasOpenReview(e) ? `<div class="tiny" style="color:var(--warn)">要確認：${e.review.map(esc).join(' / ')}</div>` : ''}
    <div class="badges">${cmpBadges(e, inf)}</div>
    ${detail && inf?.cmp ? `<div style="margin-top:6px">${cmpDetail(inf.cmp, inf.prev)}</div>` : ''}
  </div>`;
}

export function proteinSummary(day, { withTarget = true } = {}) {
  const s = ctx.store.settings;
  const n = nutrition(day, s.checklist);
  if (!n.any) return `<div class="muted small">食事は未記録</div>`;
  const pLabel = n.proteinPartial ? '記録済み分の合計' : '記録済みたんぱく質';
  const kLabel = n.kcalPartial ? '記録済み分の合計' : '記録済みカロリー';
  const diff = (v, t, u) => t ? `<div class="tiny ${v >= t ? '' : 'muted'}">目標${fmtNum(t)}${u}まで ${v >= t ? '達成' : `あと${fmtNum(t - v)}${u}`}</div>` : '';
  return `<div class="grid2">
    <div><div class="tiny muted">${pLabel}</div><div class="stat" style="font-size:26px" data-testid="protein">${fmtNum(n.protein)}<span class="u">g</span></div>${withTarget ? diff(n.protein, s.proteinTarget, 'g') : ''}${n.proteinPartial ? '<div class="tiny muted">数字が不明な項目あり</div>' : ''}</div>
    <div><div class="tiny muted">${kLabel}</div><div class="stat" style="font-size:26px">${n.kcalKnown ? fmtNum(n.kcal, 0) : '—'}<span class="u">kcal</span></div>${withTarget && n.kcalKnown ? diff(n.kcal, s.kcalTarget, 'kcal') : ''}${n.kcalPartial ? '<div class="tiny muted">数字が不明な項目あり</div>' : ''}</div>
  </div>
  <div class="small" style="margin-top:6px" data-testid="pfc">PFC：P ${fmtNum(n.protein)}g・F ${n.fatKnown ? fmtNum(n.fat) + 'g' : '—'}・C ${n.carbKnown ? fmtNum(n.carb) + 'g' : '—'}${n.fatPartial || n.carbPartial ? '<span class="tiny muted">（脂質・炭水化物は数字が分かる分だけ）</span>' : ''}</div>
  ${n.dup.map(d => `<div class="notice warn" style="margin-top:8px">⚠ チェックリストのプロテインと、食事欄「${esc(d.text)}」が重複しているかもしれません。
    <div class="row wrap" style="margin-top:6px"><button class="btn sm" data-act="dup-exclude" data-date="${day.date}" data-slot="${d.slot}">食事欄を集計から除外</button><button class="btn sm" data-act="dup-ok" data-date="${day.date}" data-slot="${d.slot}">別物なので両方集計</button></div></div>`).join('')}`;
}

on('dup-exclude', async (el) => {
  const d = ctx.store.ensureDay(el.dataset.date);
  d.meals[el.dataset.slot] = { ...d.meals[el.dataset.slot], exclude: true };
  await ctx.store.putDay(d); toast('食事欄の値を集計から除外しました'); render();
});
on('dup-ok', async (el) => {
  const d = ctx.store.ensureDay(el.dataset.date);
  d.meals[el.dataset.slot] = { ...d.meals[el.dataset.slot], dupOk: true };
  await ctx.store.putDay(d); toast('両方を集計します'); render();
});

export function checklistHtml(date) {
  const s = ctx.store.settings;
  const day = ctx.store.day(date);
  const checks = day?.checks || {};
  if (ctx.ui.clEdit) {
    const num = (it, i, k, ph, mode) => `<label class="cl-num"><span>${ph}</span><input type="number" inputmode="${mode}" placeholder="不明" value="${it[k] ?? ''}" data-change="cl" data-i="${i}" data-k="${k}" aria-label="${ph}"></label>`;
    return `<div class="cl-edit">
      <p class="tiny muted" style="margin:0 0 6px">数字が分かるものだけ入れてください（空欄は「不明」）。変更はその場で保存されます。項目を消しても過去のチェックは残ります。</p>
      ${s.checklist.map((it, i) => `<div class="cl-edit-row">
        <div class="row"><input type="text" value="${esc(it.label)}" data-change="cl" data-i="${i}" data-k="label" aria-label="項目名" style="flex:1">
          <button class="mini" data-act="cl-move" data-i="${i}" data-dir="-1" aria-label="上へ" ${i === 0 ? 'disabled' : ''}>↑</button><button class="mini" data-act="cl-move" data-i="${i}" data-dir="1" aria-label="下へ" ${i === s.checklist.length - 1 ? 'disabled' : ''}>↓</button><button class="mini" data-act="cl-del" data-i="${i}" aria-label="削除">×</button></div>
        <div class="cl-nums">${num(it, i, 'protein', 'たんぱく質g', 'decimal')}${num(it, i, 'kcal', 'kcal', 'numeric')}${num(it, i, 'fat', '脂質g', 'decimal')}${num(it, i, 'carb', '炭水化物g', 'decimal')}</div>
      </div>`).join('')}
      <div class="row" style="margin-top:8px"><input type="text" placeholder="追加する項目（例：卵2個、オートミール30g）"><button class="btn" data-act="cl-add">追加</button></div>
      <button class="btn primary block" style="margin-top:10px" data-act="cl-edit">完了</button>
    </div>`;
  }
  return `<div class="row" style="justify-content:flex-end;margin:-4px 0 6px"><button class="btn sm" data-act="cl-edit">✏️ 項目を編集</button></div>
  <div class="checklist">${s.checklist.map(it => `
    <div class="check ${checks[it.id] ? 'on' : ''}" role="checkbox" aria-checked="${!!checks[it.id]}" data-act="toggle-check" data-date="${date}" data-id="${it.id}">
      <span class="box">✓</span><span class="lbl">${esc(it.label)}</span>
      <span class="p">${it.protein ? `P ${fmtNum(it.protein)}g` : ''}</span>
      <button class="info" data-act="food-info" data-id="${it.id}" aria-label="${esc(it.label)}の効能">ⓘ</button>
    </div>`).join('')}</div>`;
}
on('cl-edit', () => { ctx.ui.clEdit = !ctx.ui.clEdit; ctx.ui.scrollTo = window.scrollY; render(); });
on('cl-move', async (el) => {
  const cl = ctx.store.settings.checklist; const i = Number(el.dataset.i), j = i + Number(el.dataset.dir);
  if (j < 0 || j >= cl.length) return;
  [cl[i], cl[j]] = [cl[j], cl[i]];
  await ctx.store.saveSettings(); ctx.ui.scrollTo = window.scrollY; render();
});
on('food-info', (el) => {
  const it = ctx.store.settings.checklist.find(c => c.id === el.dataset.id);
  if (!it) return;
  const f = foodInfo(it.label);
  const ov = document.createElement('div');
  ov.className = 'sheet-bg';
  ov.innerHTML = `<div class="sheet" role="dialog" aria-label="${esc(it.label)}">
    <div class="row"><h2 style="margin:0;font-size:18px">${esc(it.label)}</h2><span class="spacer"></span><button class="btn sm" data-close>閉じる</button></div>
    <div class="illust-wrap">${foodSvg(it.label)}</div>
    ${f ? `<p>${esc(f.summary)}</p>
      <h3>効能・効果</h3><ul>${f.benefits.map(b => `<li>${esc(b)}</li>`).join('')}</ul>
      <h3>体づくりでのポイント</h3><p>${esc(f.body)}</p>
      <h3>1日の目安</h3><p>${esc(f.amount)}</p>
      <h3>注意点</h3><ul>${f.cautions.map(b => `<li>${esc(b)}</li>`).join('')}</ul>`
      : '<p class="muted">この項目の説明はまだありません。</p>'}
    <div class="kv"><span class="muted small">この項目のたんぱく質 / カロリー</span><span>${it.protein != null ? `${fmtNum(it.protein)}g` : '不明'} / ${it.kcal != null ? `${it.kcal}kcal` : '不明'}</span></div>
    <p class="tiny muted">一般的な栄養情報です。持病や服薬がある場合は医師・薬剤師に相談してください。数値は「設定 › 食事チェックリスト」で変えられます。</p>
  </div>`;
  document.body.appendChild(ov);
  ov.addEventListener('click', (e) => { if (e.target === ov || e.target.closest('[data-close]')) ov.remove(); });
});
on('toggle-check', async (el) => {
  const d = ctx.store.ensureDay(el.dataset.date);
  d.checks = { ...(d.checks || {}), [el.dataset.id]: !d.checks?.[el.dataset.id] };
  await ctx.store.putDay(d);
  ctx.ui.scrollTo = window.scrollY;
  render();
});

export function dayHasData(d) {
  if (!d) return false;
  return d.weight != null || d.steps != null || d.rest || (d.notes || '').trim() || Object.values(d.checks || {}).some(Boolean) || Object.values(d.meals || {}).some(m => m && (m.text || m.protein != null || m.kcal != null)) || d.bodyFat != null || d.muscleMass != null;
}

// 鍛える部位のイラスト（種目名をタップ）
export function muscleCard(exercise, part) {
  const m = musclesFor(exercise, part);
  const list = (ids) => ids.map(id => esc(MUSCLE_NAME[id])).join('、') || '—';
  return `<div class="illust-wrap">${bodySvg(m.primary, m.secondary)}</div>
    <div class="legend-row"><span><i style="background:var(--mus-primary)"></i>主に鍛える：${list(m.primary)}</span>${m.secondary.length ? `<span><i style="background:var(--mus-secondary)"></i>補助的に使う：${list(m.secondary)}</span>` : ''}</div>
    ${COACH[exercise]?.role ? `<p class="small">💪 ${esc(COACH[exercise].role)}</p>` : ''}`;
}

// 種目の詳しい説明（やり方・コツ・間違い・呼吸・目安・安全・筋肉の解説・自分の記録）
export function exerciseGuideHtml(exercise, part) {
  const g = EX_GUIDE[exercise];
  const m = musclesFor(exercise, part);
  const li = (arr) => `<ul>${arr.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
  const ol = (arr) => `<ol>${arr.map(x => `<li>${esc(x)}</li>`).join('')}</ol>`;
  const sec = (title, body, open = false) => body ? `<details class="guide-sec" ${open ? 'open' : ''}><summary>${title}</summary><div class="guide-body">${body}</div></details>` : '';
  // 自分の記録
  const { groups } = analysis();
  const gs = [...groups.values()].filter(x => x.exercise === exercise && x.comparable.length).sort((a, b) => b.comparable.at(-1).date.localeCompare(a.comparable.at(-1).date));
  let mine = '';
  if (gs.length) {
    const gg = gs[0], last = gg.comparable.at(-1);
    const t = targetFor(gg, ctx.store.settings.targets || {}, ctx.today());
    mine = `<div class="kv"><span class="muted small">前回 ${fmtDate(last.date, true)}</span><span style="text-align:right">${esc(fmtSets(last))}</span></div>
      ${t ? `<div class="kv"><span class="muted small">次の目標</span><span style="text-align:right"><b>${esc(fmtSets({ sets: t.sets, unit: t.unit }))}</b><br><span class="tiny muted">${esc(t.reason)}</span></span></div>` : ''}
      ${gg.best ? `<div class="kv"><span class="muted small">自己ベスト</span><span>${fmtNum(gg.best.value, 2)}${gg.kind === 'weight' ? gg.unit + ` × ${gg.best.reps}回` : gg.kind === 'sec' ? '秒' : '回'}（${fmtDate(gg.best.date)}）</span></div>` : ''}
      <div class="tiny muted">記録 ${gg.entries.length}回</div>`;
  }
  const muscles = [...m.primary.map(id => [id, '主に鍛える']), ...m.secondary.map(id => [id, '補助'])].map(([id, kind]) => {
    const mi = MUSCLE_INFO[id];
    return `<div class="muscle-item"><div><b>${esc(MUSCLE_NAME[id])}</b> <span class="badge ${kind === '主に鍛える' ? 'bad' : 'warn'}">${kind}</span></div>${mi ? `<div class="small">働き：${esc(mi.role)}</div><div class="small">見た目：${esc(mi.look)}</div>` : ''}</div>`;
  }).join('');
  if (!g) {
    return `${sec('鍛える筋肉', muscles, true)}${mine ? sec('あなたの記録', mine, true) : ''}<p class="small muted">この種目の詳しい解説はまだありません。</p>`;
  }
  return `<p class="guide-overview">${esc(g.overview)}</p>
    ${mine ? sec('📒 あなたの記録', mine, true) : ''}
    ${sec('🪑 準備（マシンの合わせ方・構え）', ol(g.setup), true)}
    ${sec('▶️ やり方', ol(g.steps), true)}
    ${sec('🎯 効かせるコツ', li(g.tips))}
    ${sec('⚠️ よくある間違い', li(g.mistakes))}
    ${sec('🌬️ 呼吸', `<p>${esc(g.breath)}</p>`)}
    ${sec('🔢 回数・セットの目安', `<p>${esc(g.reps)}</p><p class="tiny muted">筋肉を大きくする基本：最後の1〜2回が「あと1回できるかどうか」になる重さで。前回より重量か回数を少しずつ増やす（アプリの「次の目標」）。</p>`)}
    ${sec('🛡️ 腰・関節を守るポイント', li(g.safety))}
    ${sec('💪 鍛える筋肉の解説', muscles)}
    ${g.alt?.length ? sec('🔁 器具が空いていないときの代わり', li(g.alt)) : ''}
    <p class="tiny muted">一般的なトレーニングの解説です。痛みやしびれが出たら中止し、続く場合は医療機関に相談してください。</p>`;
}
on('ex-muscles', (el) => {
  const ov = document.createElement('div');
  ov.className = 'sheet-bg';
  ov.innerHTML = `<div class="sheet" role="dialog" aria-label="${esc(el.dataset.ex)}で鍛える部位">
    <div class="row"><h2 style="margin:0;font-size:18px">${esc(el.dataset.ex)}</h2><span class="spacer"></span><button class="btn sm" data-close>閉じる</button></div>
    ${muscleCard(el.dataset.ex, el.dataset.part)}
    ${exerciseGuideHtml(el.dataset.ex, el.dataset.part)}
    <a class="btn block" style="margin-top:10px" href="#/ex/${encodeURIComponent(el.dataset.ex)}" data-close>記録と推移を見る</a>
  </div>`;
  document.body.appendChild(ov);
  ov.addEventListener('click', (e) => { if (e.target === ov || e.target.closest('[data-close]')) ov.remove(); });
});
