// 記録フォーム（日）・種目の記録・有酸素・貼り付け・写真
import { ctx, route, on, go, render, toast, entryHtml, checklistHtml, proteinSummary, bump, restSecFor, cmpDetail, analysis } from './core.js';
import { esc, fmtNum, fmtDate, addDays, uid, fmtSec } from './util.js';
import { MEAL_SLOTS, KNOWN_PARTS, PARTS } from './parser.js';
import { previousFor, fmtSets, compareEntries, kindOf, isComparable, groupLabel, volumeLabel, setCount, groupKey, targetFor } from './stats.js';
import { buildPlan, commitPlan, undoCommit } from './apply.js';
import { cleanOcrText } from './ocr-clean.js';
import { mealItemsHtml } from './views-food.js';
import { cardioText, pfcCard } from './views-main.js';

const numOrNull = (v) => { const s = String(v ?? '').trim().replace(/,/g, ''); if (s === '') return null; const n = Number(s); return Number.isFinite(n) ? n : null; };

// ---------- 写真 ----------
const urlCache = new Map();
async function photoUrl(id) {
  if (urlCache.has(id)) return urlCache.get(id);
  const p = await ctx.store.getPhoto(id);
  if (!p) return '';
  const u = p.blob ? URL.createObjectURL(p.blob) : (p.dataUrl || '');
  urlCache.set(id, u);
  return u;
}
export async function hydratePhotos(root = document) {
  for (const img of root.querySelectorAll('img[data-photo]')) img.src = await photoUrl(img.dataset.photo);
}
function photosHtml(date, slot) {
  const ps = ctx.store.photosFor(date, slot);
  return `<div class="thumbs">${ps.map(p => `<img class="thumb" alt="写真" data-photo="${esc(p.id)}" data-act="photo-view" data-id="${esc(p.id)}">`).join('')}
    <label class="btn sm filebtn">📷 ${slot === 'steps' ? 'スクショを添付' : '写真を添付'}<input type="file" accept="image/*" multiple data-change="photo-add" data-date="${date}" data-slot="${slot}"></label></div>`;
}
export async function resizeImage(file, max = 1600) {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise(res => c.toBlob(b => res(b || file), 'image/jpeg', 0.85));
  } catch { return file; }
}
on('photo-add', async (el) => {
  const files = [...(el.files || [])];
  for (const f of files) {
    const blob = await resizeImage(f);
    await ctx.store.putPhoto({ id: uid('ph'), date: el.dataset.date, slot: el.dataset.slot, type: blob.type || 'image/jpeg', blob, createdAt: Date.now() });
  }
  if (files.length) { toast(`${files.length}枚を保存しました`); ctx.ui.scrollTo = window.scrollY; render(); }
});
on('photo-view', async (el) => {
  const meta = ctx.store.photoMeta.get(el.dataset.id);
  if (!meta) return;
  const day = ctx.store.day(meta.date) || {};
  const ov = document.createElement('div');
  ov.className = 'overlay';
  let field = '';
  if (meta.slot === 'lunch' || meta.slot === 'dinner') field = `<label class="field"><span>${meta.slot === 'lunch' ? '昼' : '夜'}のたんぱく質（g）</span><input type="number" inputmode="decimal" id="ov-v" value="${day.meals?.[meta.slot]?.protein ?? ''}"></label>`;
  if (meta.slot === 'steps') field = `<label class="field"><span>歩数</span><input type="number" inputmode="numeric" id="ov-v" value="${day.steps ?? ''}"></label>`;
  ov.innerHTML = `<div class="row"><button class="btn sm" id="ov-close">閉じる</button><span class="spacer"></span><button class="btn sm danger" id="ov-del">写真を削除</button></div>
    <div class="imgwrap"><img src="${await photoUrl(meta.id)}" alt="写真"></div>
    ${field ? `<div class="panel">${field}<button class="btn primary block" id="ov-save">保存</button></div>` : ''}`;
  document.body.appendChild(ov);
  const close = () => { ov.remove(); render(); };
  ov.querySelector('#ov-close').onclick = close;
  ov.querySelector('#ov-del').onclick = async () => { if (confirm('この写真を削除しますか？')) { await ctx.store.deletePhoto(meta.id); close(); } };
  const sv = ov.querySelector('#ov-save');
  if (sv) sv.onclick = async () => {
    const v = numOrNull(ov.querySelector('#ov-v').value);
    const d = ctx.store.ensureDay(meta.date);
    if (meta.slot === 'steps') d.steps = v;
    else { d.meals ||= {}; d.meals[meta.slot] = { ...(d.meals[meta.slot] || {}), protein: v }; }
    await ctx.store.putDay(d); toast('保存しました'); close();
  };
});

// ---------- 日の記録フォーム ----------
route(/^\/day\/(\d{4}-\d{2}-\d{2})$/, (m) => {
  const date = m[1], st = ctx.store;
  const day = st.day(date) || st.ensureDay(date);
  const wos = st.workoutList().filter(e => e.date === date).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  const cs = st.cardioList().filter(c => c.date === date);
  const meal = (slot) => day.meals?.[slot] || {};
  const html = `
  <div class="row" style="margin-bottom:10px">
    <button class="btn sm" data-act="go" data-to="#/day/${addDays(date, -1)}" aria-label="前の日">‹ 前日</button>
    <input type="date" value="${date}" data-change="day-jump" style="flex:1;text-align:center">
    <button class="btn sm" data-act="go" data-to="#/day/${addDays(date, 1)}" aria-label="次の日">翌日 ›</button>
  </div>
  <div class="notice info small">入力した項目はその場で保存されます。空欄は「未記録」です。</div>

  <section class="card"><h2>体重</h2>
    <div class="grid2">
      <label class="field"><span>体重（kg）</span><input type="number" inputmode="decimal" step="0.05" placeholder="未記録" value="${day.weight ?? ''}" data-change="day-field" data-date="${date}" data-f="weight" data-testid="weight-input"></label>
      <label class="field"><span>メモ</span><input type="text" placeholder="朝イチ計測 など" value="${esc(day.weightNote || '')}" data-change="day-field" data-date="${date}" data-f="weightNote" data-text="1"></label>
    </div>
    <details ${day.bodyFat != null || day.muscleMass != null ? 'open' : ''}><summary>体脂肪率・筋肉量（実測値・任意）</summary>
      <div class="grid2">
        <label class="field"><span>体脂肪率（%）</span><input type="number" inputmode="decimal" placeholder="未記録" value="${day.bodyFat ?? ''}" data-change="day-field" data-date="${date}" data-f="bodyFat"></label>
        <label class="field"><span>筋肉量（kg）</span><input type="number" inputmode="decimal" placeholder="未記録" value="${day.muscleMass ?? ''}" data-change="day-field" data-date="${date}" data-f="muscleMass"></label>
      </div>
      <p class="tiny muted">体組成計などの実測値だけを入れてください（推定はしません）。</p>
    </details>
  </section>

  <section class="card"><h2>筋トレ <span class="right"><label class="row small"><input type="checkbox" ${day.rest ? 'checked' : ''} data-change="day-rest" data-date="${date}"> 休養日</label></span></h2>
    ${wos.map(e => entryHtml(e, { detail: true })).join('') || '<div class="muted small">まだ記録がありません</div>'}
    <button class="btn block primary" style="margin-top:10px" data-act="go" data-to="#/entry/new?date=${date}">＋ 種目を追加</button>
    ${st.photosFor(date, 'workout').length ? photosHtml(date, 'workout') : ''}
  </section>

  ${pfcCard(date, { title: date === ctx.today() ? '今日のPFC' : 'この日のPFC' })}

  <section class="card"><h2>食事チェック</h2>${checklistHtml(date)}</section>

  <section class="card"><h2>食事（任意） <span class="right"><button class="btn sm" data-act="ptable" data-date="${date}">🥚 早見表</button></span></h2>
    ${MEAL_SLOTS.map(s => `<h3>${s.label}${s.id === 'snack' ? '' : '食'}</h3>
      <input type="text" placeholder="内容" value="${esc(meal(s.id).text || '')}" data-change="meal-field" data-date="${date}" data-slot="${s.id}" data-k="text" style="margin-bottom:6px">
      <div class="grid2">
        <input type="number" inputmode="decimal" placeholder="たんぱく質 g" value="${meal(s.id).protein ?? ''}" data-change="meal-field" data-date="${date}" data-slot="${s.id}" data-k="protein" aria-label="${s.label}のたんぱく質">
        <input type="number" inputmode="numeric" placeholder="kcal" value="${meal(s.id).kcal ?? ''}" data-change="meal-field" data-date="${date}" data-slot="${s.id}" data-k="kcal" aria-label="${s.label}のカロリー">
        <input type="number" inputmode="decimal" placeholder="脂質 g" value="${meal(s.id).fat ?? ''}" data-change="meal-field" data-date="${date}" data-slot="${s.id}" data-k="fat" aria-label="${s.label}の脂質">
        <input type="number" inputmode="decimal" placeholder="炭水化物 g" value="${meal(s.id).carb ?? ''}" data-change="meal-field" data-date="${date}" data-slot="${s.id}" data-k="carb" aria-label="${s.label}の炭水化物">
      </div>
      ${mealItemsHtml(date, s.id)}
      ${meal(s.id).text || meal(s.id).protein != null ? `<label class="row tiny muted" style="margin-top:4px"><input type="checkbox" ${meal(s.id).exclude ? 'checked' : ''} data-change="meal-field" data-date="${date}" data-slot="${s.id}" data-k="exclude"> 集計から除外（チェックリストと重複する場合など）</label>` : ''}
      ${photosHtml(date, s.id)}`).join('')}
    <div class="hr"></div>
    ${proteinSummary(day)}
  </section>

  <section class="card"><h2>歩数</h2>
    <input type="number" inputmode="numeric" placeholder="未記録" value="${day.steps ?? ''}" data-change="day-field" data-date="${date}" data-f="steps">
    <div class="row wrap" style="margin-top:6px">${day.stepsSource === 'health' ? '<span class="badge good">ヘルスケアから取り込み</span>' : ''}<button class="btn sm" data-act="steps-clip">📋 ヘルスケアの歩数を取り込む</button><a class="small" href="#/settings">自動取り込みの設定</a></div>
    ${photosHtml(date, 'steps')}
  </section>

  <section class="card"><h2>有酸素</h2>
    ${cs.map(c => `<div class="entry tap" data-act="go" data-to="#/cardio/${encodeURIComponent(c.id)}">${esc(cardioText(c))}${c.review?.length ? ' <span class="badge warn">要確認</span>' : ''}${c.memo ? `<div class="tiny muted">${esc(c.memo)}</div>` : ''}</div>`).join('') || '<div class="muted small">未記録</div>'}
    <button class="btn block" style="margin-top:8px" data-act="go" data-to="#/cardio/new?date=${date}">＋ 有酸素を追加</button>
  </section>

  <section class="card"><h2>備考</h2>
    <textarea placeholder="体調・気づきなど" data-change="day-field" data-date="${date}" data-f="notes" data-text="1">${esc(day.notes || '')}</textarea>
  </section>`;
  return { title: `${fmtDate(date, true)}の記録`, nav: date === ctx.today() ? 'home' : 'history', back: '#/', html, after: () => hydratePhotos() };
});
on('day-jump', (el) => { if (el.value) go(`#/day/${el.value}`); });
on('day-field', async (el) => {
  const d = ctx.store.ensureDay(el.dataset.date);
  d[el.dataset.f] = el.dataset.text ? el.value : numOrNull(el.value);
  await ctx.store.putDay(d);
  toast('保存しました');
  if (el.dataset.f === 'weight') { ctx.ui.scrollTo = window.scrollY; }
});
on('day-rest', async (el) => {
  const d = ctx.store.ensureDay(el.dataset.date);
  d.rest = el.checked; await ctx.store.putDay(d); toast(el.checked ? '休養日にしました' : '休養日を解除しました');
});
on('meal-field', async (el) => {
  const d = ctx.store.ensureDay(el.dataset.date);
  d.meals ||= {};
  const m = { ...(d.meals[el.dataset.slot] || {}) };
  const k = el.dataset.k;
  if (k === 'text') m.text = el.value; else if (k === 'exclude') m.exclude = el.checked; else m[k] = numOrNull(el.value);
  if (k === 'text') m.dupOk = false;
  d.meals[el.dataset.slot] = m;
  await ctx.store.putDay(d);
  toast('保存しました'); ctx.ui.scrollTo = window.scrollY; render();
});

// ---------- 種目の記録（追加・編集） ----------
function exerciseCatalog() {
  const map = new Map(Object.entries(KNOWN_PARTS));
  for (const e of ctx.store.workoutList()) if (!map.has(e.exercise) || e.part !== 'その他') map.set(e.exercise, e.part || 'その他');
  return map;
}
function lastUsed(ex) {
  return ctx.store.workoutList().filter(e => e.exercise === ex).sort((a, b) => b.date.localeCompare(a.date))[0];
}
function rowsFromSets(sets) {
  return (sets || []).map(s => ({ side: s.side || '', w: s.w ?? '', q: !!s.q, reps: s.reps ?? '', sec: s.sec ?? '', n: s.n || 1, note: s.note || '' }));
}
function draftKind(d) { return d.unit === 'kg' || d.unit === 'lb' || d.unit === 'g' ? 'weight' : d.unit === 'sec' ? 'sec' : 'reps'; }
function draftToEntry(d) {
  const kind = draftKind(d);
  const sets = [];
  for (const r of d.rows) {
    const n = Math.max(1, Math.round(numOrNull(r.n) || 1));
    const side = r.side || null;
    if (kind === 'weight') { const w = numOrNull(r.w), reps = numOrNull(r.reps); if (w == null || reps == null) continue; sets.push({ w, reps, n, side, q: !!r.q, ...(r.note ? { note: r.note } : {}) }); }
    else if (kind === 'sec') { const sec = numOrNull(r.sec); if (sec == null) continue; sets.push({ sec, n, side, q: false }); }
    else { const reps = numOrNull(r.reps); if (reps == null) continue; sets.push({ reps, n, side, q: false }); }
  }
  return {
    id: d.id, date: d.date, exercise: d.exercise.trim(), part: d.part, machine: d.machine.trim(), unit: kind === 'weight' ? d.unit : null,
    sets, status: d.status, memo: d.memo, form: d.form, hard: d.hard, backPain: d.backPain, nextNote: d.nextNote,
    raw: d.raw || '', review: d.review, pending: d.pending || [], source: d.source || 'form', createdAt: d.createdAt,
  };
}
function newDraft(date, ex) {
  const last = lastUsed(ex);
  const part = exerciseCatalog().get(ex) || 'その他';
  const d = { key: `new|${date}|${ex}`, id: null, date, exercise: ex, part, machine: last?.machine || '', unit: last ? (last.unit || (kindOf(last) === 'sec' ? 'sec' : 'reps')) : (part === '体幹' ? 'sec' : 'kg'), rows: [], status: 'done', memo: '', form: '', hard: '', backPain: '', nextNote: '', review: null };
  if (d.unit === 'g') d.unit = 'kg';
  d.rows = [{ side: '', w: '', q: false, reps: '', sec: '', n: 1 }];
  return d;
}
function draftFromEntry(e) {
  return { key: `id|${e.id}`, ...structuredClone(e), unit: e.unit || (kindOf(e) === 'sec' ? 'sec' : 'reps'), rows: rowsFromSets(e.sets).length ? rowsFromSets(e.sets) : [{ side: '', w: '', q: false, reps: '', sec: '', n: 1 }] };
}

function prevFor(d) {
  const kind = draftKind(d);
  return previousFor(ctx.store.workoutList(), { exercise: d.exercise, machine: d.machine, unit: kind === 'weight' ? d.unit : null, kind: kind === 'weight' ? null : kind }, d.date, d.id);
}
function draftTarget(d) {
  const kind = draftKind(d);
  const key = groupKey({ exercise: d.exercise.trim(), machine: d.machine.trim(), unit: kind === 'weight' ? d.unit : null, sets: kind === 'sec' ? [{ sec: 1 }] : [] });
  const g = analysis().groups.get(key);
  if (!g) return null;
  const t = targetFor(g, ctx.store.settings.targets || {}, d.date);
  return t && t.source !== 'repeat' ? t : null;
}
function prevPanel(d) {
  const tg = draftTarget(d);
  const p = prevFor(d);
  const others = ctx.store.workoutList().filter(e => e.exercise === d.exercise && e.date < d.date && isComparable(e) && !(p && e.id === p.id));
  const otherGroups = [...new Map(others.map(e => [groupLabel(e), e])).entries()].filter(([l]) => l !== groupLabel({ ...draftToEntry(d), unit: draftKind(d) === 'weight' ? d.unit : null, sets: draftKind(d) === 'sec' ? [{ sec: 1 }] : [] }));
  return `<div class="prev">
    ${p ? `<div class="t">前回 ${fmtDate(p.date, true)}（${esc(groupLabel(p))}）</div>
      <div style="font-weight:600">${esc(fmtSets(p))}</div>
      <div class="tiny muted">${setCount(p)}セット・総負荷量 ${volumeLabel(p)}</div>
      ${p.nextNote ? `<div class="small">📝 次回へのメモ：${esc(p.nextNote)}</div>` : ''}
      <button class="btn sm ${tg ? '' : 'primary'}" style="margin-top:6px" data-act="copy-prev">前回をコピー</button>
      ${tg ? `<div class="t" style="margin-top:8px">🎯 次の目標</div><div style="font-weight:600">${esc(fmtSets({ sets: tg.sets, unit: tg.unit }))}</div><button class="btn sm primary" style="margin-top:6px" data-act="copy-target">目標をコピー</button>` : ''}`
    : `<div class="t">この条件（${esc(d.machine || 'マシン未指定')}・${draftKind(d) === 'weight' ? d.unit : draftKind(d) === 'sec' ? '秒' : '自重'}）の前回記録はありません</div>`}
    ${otherGroups.length ? `<div class="tiny muted" style="margin-top:4px">別条件の記録：${otherGroups.map(([l, e]) => `${esc(l)}（${fmtDate(e.date)}）`).join('、')}</div>` : ''}
  </div>`;
}
function livePreview(d) {
  const p = prevFor(d);
  const e = draftToEntry(d);
  if (!e.sets.length) return '<div class="tiny muted">セットを入れると前回との比較が出ます</div>';
  const vol = `<div class="tiny muted">今回：${setCount(e)}セット・総負荷量 ${volumeLabel(e)}</div>`;
  if (!p) return vol;
  return vol + cmpDetail(compareEntries(p, e), p);
}
function rowsHtml(d) {
  const kind = draftKind(d);
  const sided = d.rows.some(r => r.side) || d.showSide;
  const cls = `setrow ${kind === 'weight' ? '' : 'now'} ${sided ? '' : 'noside'}`;
  const head = kind === 'weight'
    ? `${sided ? '<span>左右</span>' : ''}<span>重量(${d.unit})</span><span>?</span><span></span><span>回数</span><span></span><span>セット</span><span></span>`
    : `${sided ? '<span>左右</span>' : ''}<span>${kind === 'sec' ? '秒数' : '回数'}</span><span></span><span>セット</span><span></span>`;
  return `<div class="sethead ${cls}">${head}</div>` + d.rows.map((r, i) => {
    const side = sided ? `<select data-input="row" data-i="${i}" data-k="side" aria-label="左右"><option value="">—</option><option value="R" ${r.side === 'R' ? 'selected' : ''}>右</option><option value="L" ${r.side === 'L' ? 'selected' : ''}>左</option><option value="LR" ${r.side === 'LR' ? 'selected' : ''}>左右</option></select>` : '';
    const n = `<input type="number" inputmode="numeric" value="${r.n}" data-input="row" data-i="${i}" data-k="n" aria-label="セット数">`;
    const del = `<button class="del" data-act="row-del" data-i="${i}" aria-label="削除">×</button>`;
    if (kind === 'weight') return `<div class="${cls}">${side}<input type="number" inputmode="decimal" step="0.25" value="${r.w}" data-input="row" data-i="${i}" data-k="w" aria-label="重量"><span class="q ${r.q ? 'on' : ''}" data-act="row-q" data-i="${i}" title="重量が不確か">?</span><span class="x">×</span><input type="number" inputmode="numeric" value="${r.reps}" data-input="row" data-i="${i}" data-k="reps" aria-label="回数"><span class="x">×</span>${n}${del}</div>`;
    const k = kind === 'sec' ? 'sec' : 'reps';
    return `<div class="${cls}">${side}<input type="number" inputmode="numeric" value="${r[k]}" data-input="row" data-i="${i}" data-k="${k}" aria-label="${kind === 'sec' ? '秒数' : '回数'}"><span class="x">×</span>${n}${del}</div>`;
  }).join('');
}

route(/^\/entry\/(.+)$/, (m, q) => {
  const st = ctx.store;
  const param = decodeURIComponent(m[1]);
  let d = ctx.ui.draft;
  if (param === 'new') {
    const date = q.get('date') || ctx.today();
    const ex = q.get('ex');
    if (!ex) return pickerView(date, q.get('part'));
    if (!d || d.key !== `new|${date}|${ex}`) {
      d = ctx.ui.draft = newDraft(date, ex);
      if (q.get('target')) { const t = draftTarget(d) || (prevFor(d) && { sets: prevFor(d).sets.filter(s => !s.q) }); if (t) { d.rows = rowsFromSets(t.sets); d.showSide = d.rows.some(r => r.side); } }
    }
  } else {
    const e = st.workouts.get(param);
    if (!e) return { title: '記録が見つかりません', back: '#/', html: '<div class="empty">この記録は削除されました</div>' };
    if (!d || d.key !== `id|${e.id}`) d = ctx.ui.draft = draftFromEntry(e);
  }
  const cat = exerciseCatalog();
  const machines = [...new Set(st.workoutList().filter(e => e.exercise === d.exercise && e.machine).map(e => e.machine))];
  const html = `
  <section class="card">
    <div class="grid2">
      <label class="field"><span>種目</span><input type="text" value="${esc(d.exercise)}" data-change="draft" data-k="exercise" list="exlist"></label>
      <label class="field"><span>部位</span><select data-change="draft" data-k="part">${PARTS.map(p => `<option ${d.part === p ? 'selected' : ''}>${p}</option>`).join('')}</select></label>
      <label class="field"><span>マシン（任意）</span><input type="text" placeholder="未指定" value="${esc(d.machine)}" data-change="draft" data-k="machine" list="mlist"></label>
      <label class="field"><span>単位</span><select data-change="draft" data-k="unit">
        ${[['kg', 'kg'], ['lb', 'lb'], ['reps', '自重（回数）'], ['sec', '秒数']].map(([v, l]) => `<option value="${v}" ${d.unit === v ? 'selected' : ''}>${l}</option>`).join('')}
        ${d.unit === 'g' ? '<option value="g" selected>g（要確認）</option>' : ''}
      </select></label>
      <label class="field"><span>日付</span><input type="date" value="${d.date}" data-change="draft" data-k="date"></label>
      <label class="field"><span>状態</span><select data-change="draft" data-k="status">${[['done', '実施'], ['rest', '休養'], ['cancel', '中止・メモ']].map(([v, l]) => `<option value="${v}" ${d.status === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    </div>
    <datalist id="exlist">${[...cat.keys()].map(n => `<option value="${esc(n)}">`).join('')}</datalist>
    <datalist id="mlist">${machines.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
    <p class="tiny muted">比較は「同じ種目・同じマシン・同じ単位」の記録どうしで行います。マシン未指定の記録は、マシン名を付けた記録とは別に扱います。</p>
  </section>

  ${d.review?.length ? `<div class="notice warn"><b>要確認</b><br>${d.review.map(esc).join('<br>')}${d.raw ? `<pre class="raw">${esc(d.raw)}</pre>` : ''}${d.pending?.length ? `未確定のセット：${d.pending.map(esc).join('、')}（分かる場合は下のセットに追加してください）` : ''}</div>` : ''}

  <section class="card">
    <h2>セット <span class="right"><button class="btn sm" data-act="timer" data-sec="${restSecFor(d.part)}">⏱ 休憩 ${restSecFor(d.part)}秒</button></span></h2>
    <div id="prevpanel">${prevPanel(d)}</div>
    <div id="rows">${rowsHtml(d)}</div>
    <div class="row wrap" style="margin-top:6px">
      <button class="btn sm" data-act="row-add">＋ セット追加</button>
      <button class="btn sm" data-act="row-side">${d.rows.some(r => r.side) || d.showSide ? '左右の列を隠す' : '左右別に入力'}</button>
    </div>
    <p class="tiny muted">同じ内容のセットは「セット」に数を入れてまとめられます。回数が違うセットは行を分けてください。「?」は重量が不確かなとき（自己ベスト・比較から外れます）。</p>
    <div class="hr"></div>
    <div id="live">${livePreview(d)}</div>
  </section>

  <section class="card"><h2>メモ</h2>
    <label class="field"><span>フォーム</span><input type="text" value="${esc(d.form)}" data-input="draft-t" data-k="form" placeholder="例：左が崩れた"></label>
    <div class="grid2">
      <label class="field"><span>きつさ</span><select data-input="draft-t" data-k="hard">${['', '楽', 'ちょうどいい', 'きつい', '限界'].map(v => `<option value="${v}" ${d.hard === v ? 'selected' : ''}>${v || '—'}</option>`).join('')}</select></label>
      <label class="field"><span>腰痛</span><input type="text" value="${esc(d.backPain)}" data-input="draft-t" data-k="backPain" placeholder="なし / 違和感 など"></label>
    </div>
    <label class="field"><span>次回へのメモ</span><input type="text" value="${esc(d.nextNote)}" data-input="draft-t" data-k="nextNote" placeholder="例：次回は25kgから"></label>
    <label class="field"><span>その他メモ</span><input type="text" value="${esc(d.memo)}" data-input="draft-t" data-k="memo"></label>
  </section>

  <div class="fab-bar stack">
    ${d.review?.length ? `<button class="btn primary big block" data-act="entry-save" data-resolve="1">修正して確認済みにする</button><button class="btn block" data-act="entry-save">保存（要確認のまま）</button>`
      : `<button class="btn primary big block" data-act="entry-save">保存</button>`}
  </div>
  ${d.id ? `<button class="btn block danger" style="margin-top:12px" data-act="entry-del">この記録を削除</button>` : ''}`;
  return { title: d.id ? '記録を編集' : '種目を記録', back: `#/day/${d.date}`, nav: 'home', html };
});

function pickerView(date, part) {
  const cat = exerciseCatalog();
  const p = part || '胸';
  const names = [...cat.entries()].filter(([, pt]) => pt === p).map(([n]) => n)
    .sort((a, b) => (lastUsed(b)?.date || '').localeCompare(lastUsed(a)?.date || ''));
  const html = `
    <div class="chips" style="margin-bottom:10px">${PARTS.map(x => `<button class="chip ${x === p ? 'on' : ''}" data-act="go" data-to="#/entry/new?date=${date}&part=${encodeURIComponent(x)}">${x}</button>`).join('')}</div>
    <section class="card">${names.map(n => { const l = lastUsed(n); return `<div class="entry tap" data-act="go" data-to="#/entry/new?date=${date}&ex=${encodeURIComponent(n)}"><span class="name">${esc(n)}</span>${l ? `<div class="tiny muted">最終 ${fmtDate(l.date, true)}</div>` : ''}</div>`; }).join('') || '<div class="muted">この部位の種目はまだありません</div>'}</section>
    <section class="card"><h2>新しい種目</h2>
      <div class="row"><input type="text" id="newex" placeholder="種目名"><button class="btn primary" data-act="newex" data-date="${date}" data-part="${p}">追加</button></div>
    </section>`;
  return { title: '種目を選ぶ', back: `#/day/${date}`, nav: 'home', html };
}
on('newex', (el) => {
  const v = document.getElementById('newex').value.trim();
  if (!v) return;
  ctx.ui.draft = newDraft(el.dataset.date, v); ctx.ui.draft.part = el.dataset.part;
  go(`#/entry/new?date=${el.dataset.date}&ex=${encodeURIComponent(v)}`);
});

function refreshLive() {
  const d = ctx.ui.draft;
  const live = document.getElementById('live'); if (live) live.innerHTML = livePreview(d);
}
function refreshRows() {
  const d = ctx.ui.draft;
  document.getElementById('rows').innerHTML = rowsHtml(d);
  document.getElementById('prevpanel').innerHTML = prevPanel(d);
  refreshLive();
}
on('row', (el) => {
  const d = ctx.ui.draft; const r = d.rows[Number(el.dataset.i)];
  r[el.dataset.k] = el.value; refreshLive();
});
on('row-q', (el) => { const r = ctx.ui.draft.rows[Number(el.dataset.i)]; r.q = !r.q; refreshRows(); });
on('row-add', () => {
  const d = ctx.ui.draft; const last = d.rows.at(-1);
  d.rows.push(last ? { ...last } : { side: '', w: '', q: false, reps: '', sec: '', n: 1 }); refreshRows();
});
on('row-del', (el) => { const d = ctx.ui.draft; d.rows.splice(Number(el.dataset.i), 1); if (!d.rows.length) d.rows.push({ side: '', w: '', q: false, reps: '', sec: '', n: 1 }); refreshRows(); });
on('row-side', () => { const d = ctx.ui.draft; const on_ = d.rows.some(r => r.side) || d.showSide; d.showSide = !on_; if (on_) d.rows.forEach(r => { r.side = ''; }); ctx.ui.scrollTo = window.scrollY; render(); });
on('copy-prev', () => {
  const d = ctx.ui.draft; const p = prevFor(d); if (!p) return;
  d.rows = rowsFromSets(p.sets.filter(s => !s.q));
  d.showSide = d.rows.some(r => r.side);
  toast('前回の内容をコピーしました。今日の実績に合わせて直してください'); ctx.ui.scrollTo = window.scrollY; render();
});
on('copy-target', () => {
  const d = ctx.ui.draft; const t = draftTarget(d); if (!t) return;
  d.rows = rowsFromSets(t.sets); d.showSide = d.rows.some(r => r.side);
  toast('目標をコピーしました。実際の結果に合わせて直してください'); ctx.ui.scrollTo = window.scrollY; render();
});
on('draft', (el) => {
  const d = ctx.ui.draft; const k = el.dataset.k;
  d[k] = el.value;
  if (k === 'exercise') { const p = exerciseCatalog().get(el.value.trim()); if (p) d.part = p; }
  ctx.ui.scrollTo = window.scrollY; render();
});
on('draft-t', (el) => { ctx.ui.draft[el.dataset.k] = el.value; });
on('entry-save', async (el) => {
  const d = ctx.ui.draft;
  const e = draftToEntry(d);
  if (!e.exercise) { toast('種目名を入れてください'); return; }
  if (e.status === 'done' && !e.sets.length) { toast('セットを1つ以上入れてください（休養・中止なら状態を変更）'); return; }
  if (el.dataset.resolve) { e.review = null; e.pending = []; }
  if (e.unit === 'g' && !e.review?.length) { toast('単位がgのままです。kgかlbを選んでください'); return; }
  e.id ||= uid('wo');
  await ctx.store.putWorkout(e);
  bump(); ctx.ui.draft = null;
  toast('保存しました');
  go(`#/day/${e.date}`, true);
});
on('entry-del', async () => {
  const d = ctx.ui.draft;
  if (!confirm('この記録を削除しますか？')) return;
  await ctx.store.deleteWorkout(d.id); bump(); ctx.ui.draft = null; toast('削除しました'); go(`#/day/${d.date}`, true);
});

// ---------- 有酸素 ----------
route(/^\/cardio\/(.+)$/, (m, q) => {
  const id = decodeURIComponent(m[1]);
  const c = id === 'new' ? { id: null, date: q.get('date') || ctx.today(), kind: 'treadmill', incline: null, speed: null, sec: null, kcal: null, memo: '', raw: '', review: null } : ctx.store.cardio.get(id);
  if (!c) return { title: '見つかりません', back: '#/', html: '<div class="empty">削除されました</div>' };
  const min = c.sec != null ? Math.floor(c.sec / 60) : '', sec = c.sec != null ? c.sec % 60 : '';
  const html = `
  ${c.review?.length ? `<div class="notice warn"><b>要確認</b><br>${c.review.map(esc).join('<br>')}</div>` : ''}
  ${c.raw ? `<div class="small muted">元の記録</div><pre class="raw">${esc(c.raw)}</pre>` : ''}
  <section class="card" id="cform">
    <label class="field"><span>日付</span><input type="date" name="date" value="${c.date}"></label>
    <label class="field"><span>種類</span><select name="kind">${[['treadmill', 'トレッドミル'], ['stairs', '階段'], ['bike', 'バイク'], ['other', 'その他']].map(([v, l]) => `<option value="${v}" ${c.kind === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <div class="grid2">
      <label class="field"><span>傾斜</span><input type="number" inputmode="decimal" name="incline" value="${c.incline ?? ''}" placeholder="未記録"></label>
      <label class="field"><span>速度</span><input type="number" inputmode="decimal" name="speed" value="${c.speed ?? ''}" placeholder="未記録"></label>
      <label class="field"><span>時間（分）</span><input type="number" inputmode="numeric" name="min" value="${min}" placeholder="未記録"></label>
      <label class="field"><span>（秒）</span><input type="number" inputmode="numeric" name="sec" value="${sec}"></label>
    </div>
    <label class="field"><span>消費カロリー（任意）</span><input type="number" inputmode="numeric" name="kcal" value="${c.kcal ?? ''}"></label>
    <label class="field"><span>メモ</span><input type="text" name="memo" value="${esc(c.memo || '')}"></label>
  </section>
  <div class="stack">
    ${c.review?.length ? `<button class="btn primary big block" data-act="cardio-save" data-id="${esc(c.id || '')}" data-resolve="1">修正して確認済みにする</button><button class="btn block" data-act="cardio-save" data-id="${esc(c.id || '')}">保存（要確認のまま）</button>` : `<button class="btn primary big block" data-act="cardio-save" data-id="${esc(c.id || '')}">保存</button>`}
    ${c.id ? `<button class="btn block danger" data-act="cardio-del" data-id="${esc(c.id)}">削除</button>` : ''}
  </div>`;
  return { title: '有酸素', back: `#/day/${c.date}`, nav: 'home', html };
});
on('cardio-save', async (el) => {
  const f = document.getElementById('cform');
  const v = (n) => f.querySelector(`[name=${n}]`).value;
  const old = el.dataset.id ? ctx.store.cardio.get(el.dataset.id) : null;
  const mn = numOrNull(v('min')), sc = numOrNull(v('sec'));
  const c = { ...(old || { raw: '', source: 'form' }), id: old?.id || uid('cd'), date: v('date'), kind: v('kind'), incline: numOrNull(v('incline')), speed: numOrNull(v('speed')), sec: mn == null && sc == null ? null : (mn || 0) * 60 + (sc || 0), kcal: numOrNull(v('kcal')), memo: v('memo') };
  if (el.dataset.resolve) c.review = null;
  await ctx.store.putCardio(c); toast('保存しました'); go(`#/day/${c.date}`, true);
});
on('cardio-del', async (el) => {
  const c = ctx.store.cardio.get(el.dataset.id);
  if (!confirm('この有酸素の記録を削除しますか？')) return;
  await ctx.store.deleteCardio(c.id); toast('削除しました'); go(`#/day/${c.date}`, true);
});

// ---------- 貼り付け ----------
const DRAFT_KEY = 'kintore-paste-draft';
function pasteState() {
  if (!ctx.ui.paste) {
    let text = '';
    try { text = localStorage.getItem(DRAFT_KEY) || ''; } catch { }
    ctx.ui.paste = { text, date: ctx.today(), plan: null };
  }
  return ctx.ui.paste;
}
const MEAL_KIND = { breakfast: '朝', lunch: '昼', dinner: '夜', snack: '間食' };
function planHtml(plan) {
  if (!plan) return '';
  const groups = new Map();
  plan.items.forEach((it, i) => { const k = it.date || ''; if (!groups.has(k)) groups.set(k, []); groups.get(k).push([it, i]); });
  const saveN = plan.items.filter(i => i.include && !(i.conflict && i.mode === 'keep')).length;
  return `<section class="card" id="preview"><h2>読み取り結果 <span class="right muted">保存前の確認</span></h2>
    ${plan.warnings.map(w => `<div class="notice warn">⚠ ${esc(w.text)}</div>`).join('')}
    ${[...groups.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([d, list]) => `<h3>${d ? fmtDate(d, true) : '日付なし'}</h3>` + list.map(([it, i]) => {
      const disabled = it.kind === 'skipped';
      const reviewTxt = it.review?.length ? `<div class="tiny" style="color:var(--warn)">要確認：${it.review.map(esc).join(' / ')}（保存後、確認するまで比較から外します）</div>` : '';
      const conflict = it.conflict ? `<div class="tiny" style="color:var(--warn)">${esc(it.conflict)}</div>
        <div class="seg">${(it.kind === 'workout' ? [['keep', '保存済みを残す'], ['replace', '置き換える'], ['add', '別に追加']] : it.kind === 'meal' ? [['keep', '保存済みを残す'], ['replace', '置き換える'], ['append', '追記']] : [['keep', '保存済みを残す'], ['replace', '置き換える']]).map(([v, l]) => `<label><input type="radio" name="m${i}" value="${v}" ${it.mode === v ? 'checked' : ''} data-change="pi-mode" data-i="${i}">${l}</label>`).join('')}</div>` : '';
      const label = it.kind === 'meal' ? `${MEAL_KIND[it.slot] || ''}食` : it.label;
      const extra = it.kind === 'unparsed' ? `<label class="row tiny" style="margin-top:4px"><input type="checkbox" ${it.toNote ? 'checked' : ''} data-change="pi-note" data-i="${i}"> 備考に残す</label>` : '';
      return `<div class="preview-item">
        <input type="checkbox" ${it.include ? 'checked' : ''} ${disabled || it.kind === 'unparsed' ? 'disabled' : ''} data-change="pi-inc" data-i="${i}" aria-label="保存する">
        <div class="body"><div class="lbl">${esc(label)}${it.same ? ' ・保存済みと同じ' : ''}${it.reason ? ` ・${esc(it.reason)}` : ''}</div><div class="txt">${esc(it.text)}</div>${reviewTxt}${conflict}${extra}</div></div>`;
    }).join('')).join('')}
    ${pasteState().image ? `<label class="row small" style="margin-top:10px"><input type="checkbox" ${pasteState().attach !== false ? 'checked' : ''} data-change="ocr-attach"> 読み取ったスクショをこの日の記録に添付する</label>` : ''}
    <button class="btn primary big block" style="margin-top:12px" data-act="paste-save" ${saveN || plan.items.some(i => i.toNote) ? '' : 'disabled'}>この内容で保存（${saveN}件）</button>
  </section>`;
}
route(/^\/paste$/, () => {
  const ps = pasteState();
  const html = `
  <section class="card">
    <h2>スクショから記録</h2>
    <label class="btn primary big block filebtn">📷 スクショを選んで読み取る<input type="file" accept="image/*" data-change="ocr-file"></label>
    <div id="ocr-status" class="small muted" style="margin-top:6px">${ps.ocrNote ? esc(ps.ocrNote) : 'トレーニングのメモなどのスクショを選ぶと、文字を読み取って下の欄に入れます（読み取りはこの端末の中だけで行います）。'}</div>
  </section>
  <section class="card">
    <h2>メモを貼り付け</h2>
    <textarea class="paste" id="pastebox" placeholder="【筋トレ】&#10;11/23&#10;【体重】&#10;63.0kg&#10;【食事】&#10;* プロテイン1杯（タンパク質21.8g）&#10;【昼】&#10;・鶏むね定食（たんぱく質35g）&#10;●マルチプレス&#10;25kg × 10回、55kg × 10回 × 3" data-input="paste-text">${esc(ps.text)}</textarea>
    <label class="field" style="margin-top:8px"><span>メモに日付がない場合の日付</span><input type="date" value="${ps.date}" data-change="paste-date"></label>
    <div class="grid2">
      <button class="btn" data-act="paste-clip">クリップボードから</button>
      <button class="btn primary" data-act="paste-parse">読み取る</button>
    </div>
    <details style="margin-top:8px"><summary>書き方のヒント</summary><div class="small muted">
      ・日付：「11/23」の行（年は省略可）。1行に「2026/11/23：55kg × 10回 × 3」のように書いても可<br>
      ・種目：「●マルチプレス」の次の行にセット。「マルチプレス 55kg × 10回 × 3」でも可<br>
      ・マシン：「●マルチプレス@スミスA」<br>
      ・セット：「55kg × 10回 × 3」「55kg × 10回、55kg × 8回」「右8kg × 10回」「左右9kg × 8回 × 3」「プランク60秒 × 3」「12回 × 3」<br>
      ・重量が不確かなら「40kg（?）」<br>
      ・【体重】【食事】【朝】【昼】【夜】【間食】【歩数】【有酸素】【備考】の見出しが使えます<br>
      ・休養日は「休養」とだけ書く
    </div></details>
  </section>
  <div id="planbox">${planHtml(ps.plan)}</div>`;
  return { title: '貼り付けて記録', back: '#/', nav: 'home', html, after: () => {
    if (ctx.ui.pendingOcr) { const f = ctx.ui.pendingOcr; ctx.ui.pendingOcr = null; runOcr(f); }
  } };
});
on('paste-text', (el) => {
  const ps = pasteState(); ps.text = el.value; ps.plan = null;
  try { localStorage.setItem(DRAFT_KEY, el.value); } catch { }
  const pb = document.getElementById('planbox'); if (pb) pb.innerHTML = '';
});
on('paste-date', (el) => { pasteState().date = el.value || ctx.today(); });
on('paste-clip', async () => {
  try {
    const t = await navigator.clipboard.readText();
    const ps = pasteState(); ps.text = t; ps.plan = null;
    try { localStorage.setItem(DRAFT_KEY, t); } catch { }
    render();
  } catch { toast('クリップボードを読めませんでした。欄を長押しして貼り付けてください'); }
});
on('paste-parse', () => {
  const ps = pasteState();
  ps.text = document.getElementById('pastebox').value;
  if (!ps.text.trim()) { toast('メモを貼り付けてください'); return; }
  ps.plan = buildPlan(ctx.store, ps.text, { today: ctx.today(), defaultDate: ps.date });
  ps.plan.noteDate = ps.date;
  document.getElementById('planbox').innerHTML = planHtml(ps.plan);
  document.getElementById('preview').scrollIntoView({ behavior: 'smooth', block: 'start' });
});
function rerenderPlan() { document.getElementById('planbox').innerHTML = planHtml(pasteState().plan); }
on('pi-inc', (el) => { const it = pasteState().plan.items[Number(el.dataset.i)]; it.include = el.checked; rerenderPlan(); });
on('pi-mode', (el) => { const it = pasteState().plan.items[Number(el.dataset.i)]; it.mode = el.value; it.include = true; rerenderPlan(); });
on('pi-note', (el) => { const it = pasteState().plan.items[Number(el.dataset.i)]; it.toNote = el.checked; rerenderPlan(); });
on('ocr-file', (el) => { const f = el.files?.[0]; el.value = ''; if (f) runOcr(f); });
on('ocr-attach', (el) => { pasteState().attach = el.checked; });
const OCR_STEP = { 'loading tesseract core': '読み取り機能を準備中', 'initializing tesseract': '読み取り機能を準備中', 'loading language traineddata': '文字データを読み込み中（初回のみ少し時間がかかります）', 'initializing api': '準備中', 'recognizing text': '文字を読み取り中' };
async function runOcr(file) {
  const ps = pasteState();
  const status = (t, bad) => { const el = document.getElementById('ocr-status'); if (el) { el.textContent = t; el.className = bad ? 'notice warn' : 'notice info'; el.style.marginTop = '8px'; } };
  status('準備中…（この画面のままお待ちください）');
  try {
    const { ocrImage } = await import('./ocr.js');
    const raw = await ocrImage(file, (m) => {
      const label = OCR_STEP[m.status] || m.status || '処理中';
      status(`${label}…${m.progress != null && m.status === 'recognizing text' ? ` ${Math.round(m.progress * 100)}%` : ''}`);
    });
    const names = [...new Set([...Object.keys(KNOWN_PARTS), ...ctx.store.workoutList().map(e => e.exercise)])];
    const text = cleanOcrText(raw, names);
    if (!text.trim()) { status('⚠ 文字を読み取れませんでした。文字が大きく写ったスクショで試してください。', true); return; }
    const image = await resizeImage(file);
    const plan = buildPlan(ctx.store, text, { today: ctx.today(), defaultDate: ps.date });
    // 読み取れた分はそのまま自動で保存（保存済みと食い違うものは既存を残す）。結果画面から取り消し・修正ができる。
    const r = await commitPlan(ctx.store, plan);
    const date = r.dates.sort().at(-1) || plan.items.find(i => i.date)?.date || ps.date;
    if (r.count > 0) {
      const photoId = uid('ph');
      await ctx.store.putPhoto({ id: photoId, date, slot: 'workout', type: image.type || 'image/jpeg', blob: image, createdAt: Date.now() });
      r.undo.photoIds = [photoId];
    }
    bump();
    ctx.ui.lastAuto = { text, raw, plan, result: r, date, image, at: Date.now() };
    ctx.ui.paste = null;
    try { localStorage.removeItem(DRAFT_KEY); } catch { }
    go('#/saved', true);
  } catch (e) {
    console.error(e);
    status('⚠ 読み取りに失敗しました：' + (e.message || e) + '（もう一度試すか、メモの文字をコピーして下の欄に貼り付けてください）', true);
  }
}

route(/^\/saved$/, () => {
  const a = ctx.ui.lastAuto;
  if (!a) return { title: '記録しました', back: '#/', nav: 'home', html: '<div class="empty">表示する結果がありません</div>' };
  const items = a.plan.items;
  const saved = items.filter(i => i.include && !(i.conflict && i.mode === 'keep') && !['unparsed', 'skipped'].includes(i.kind));
  const kept = items.filter(i => i.conflict && i.mode === 'keep');
  const same = items.filter(i => i.same);
  const unparsed = items.filter(i => i.kind === 'unparsed');
  const label = (i) => i.kind === 'meal' ? `${MEAL_KIND[i.slot] || ''}食` : i.label;
  const list = (arr) => arr.map(i => `<div class="entry"><div class="name">${esc(label(i))}</div><div class="sets">${esc(i.text)}</div>${i.review?.length ? `<div class="tiny" style="color:var(--warn)">要確認：${i.review.map(esc).join(' / ')}</div>` : ''}${i.conflict ? `<div class="tiny muted">${esc(i.conflict)}</div>` : ''}</div>`).join('');
  const html = `
  ${saved.length ? `<div class="notice good"><b>✅ ${fmtDate(a.date, true)} の記録に保存しました（${saved.length}件）</b></div>` : `<div class="notice warn"><b>新しく保存したものはありません</b>${same.length ? '<br>同じ内容がすでに記録されていました。' : '<br>筋トレの記録として読み取れる行がありませんでした。下の「読み取った文字」を確認してください。'}</div>`}
  ${saved.length ? `<section class="card"><h2>保存した内容</h2>${list(saved)}</section>` : ''}
  ${kept.length ? `<section class="card"><h2>保存済みの内容を残したもの</h2><p class="small muted">同じ日・同じ種目に別の内容がすでにあったため、上書きしていません。読み取った内容にしたい場合は「直して保存し直す」から「置き換える」を選んでください。</p>${list(kept)}</section>` : ''}
  ${same.length ? `<section class="card"><h2>すでに記録済み（同じ内容）</h2>${list(same)}</section>` : ''}
  ${unparsed.length ? `<section class="card"><h2>読み取れなかった行（保存していません）</h2>${unparsed.map(i => `<pre class="raw">${esc(i.text)}</pre>`).join('')}</section>` : ''}
  <div class="stack">
    <button class="btn primary big block" data-act="go" data-to="#/day/${a.date}">この日の記録を見る</button>
    <button class="btn block" data-act="auto-edit">読み取った文字を直して保存し直す</button>
    ${saved.length ? '<button class="btn block danger" data-act="auto-undo">今の保存を取り消す</button>' : ''}
  </div>
  <details style="margin-top:12px"><summary>読み取った文字</summary><pre class="raw">${esc(a.text)}</pre></details>`;
  return { title: 'スクショから記録', back: '#/', nav: 'home', html };
});
on('auto-undo', async () => {
  const a = ctx.ui.lastAuto; if (!a) return;
  if (!confirm('今のスクショから保存した内容を取り消しますか？')) return;
  await undoCommit(ctx.store, a.result.undo);
  bump(); ctx.ui.lastAuto = null; toast('取り消しました'); go('#/', true);
});
on('auto-edit', async () => {
  const a = ctx.ui.lastAuto; if (!a) return;
  await undoCommit(ctx.store, a.result.undo);
  bump();
  const ps = pasteState();
  ps.text = a.text; ps.date = a.date; ps.image = a.image; ps.attach = true; ps.plan = buildPlan(ctx.store, a.text, { today: ctx.today(), defaultDate: a.date }); ps.plan.noteDate = a.date;
  ps.ocrNote = 'いったん保存を取り消しました。下の欄で直して「読み取る」→「この内容で保存」を押してください。';
  ctx.ui.lastAuto = null;
  go('#/paste', true);
});
on('paste-save', async () => {
  const ps = pasteState();
  const r = await commitPlan(ctx.store, ps.plan);
  if (ps.image && ps.attach !== false) {
    const d0 = r.dates.sort().at(-1) || ps.date;
    await ctx.store.putPhoto({ id: uid('ph'), date: d0, slot: 'workout', type: ps.image.type || 'image/jpeg', blob: ps.image, createdAt: Date.now() });
  }
  bump();
  ctx.ui.paste = null;
  try { localStorage.removeItem(DRAFT_KEY); } catch { }
  toast(`${r.count}件を保存しました`);
  const d = r.dates.sort().at(-1);
  go(d ? `#/day/${d}` : '#/', true);
});
