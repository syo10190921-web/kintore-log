// 今日（ホーム）・履歴・要確認・取り込み結果・設定
import { ctx, route, on, go, render, toast, entryHtml, proteinSummary, checklistHtml, dayHasData, analysis, bump } from './core.js';
import { esc, fmtNum, fmtDate, fmtSec, round, uid } from './util.js';
import { weightPoints, nutrition, hasOpenReview, targetsForPart, suggestPart, fmtSets, progressTarget } from './stats.js';
import { parseSetLine } from './parser.js';
import { pickMenu, suggestRotation, COACH } from './coach.js';
import { stepsBanner, stepsGuideHtml } from './steps.js';
import { openReviews, resolveProposal, importSeed } from './apply.js';

const KIND_LABEL = { treadmill: 'トレッドミル', stairs: '階段', bike: 'バイク', other: '有酸素' };
export function cardioText(c) {
  const p = [KIND_LABEL[c.kind] || '有酸素'];
  if (c.incline != null) p.push(`傾斜${fmtNum(c.incline)}`);
  if (c.speed != null) p.push(`速度${fmtNum(c.speed)}`);
  else if (c.speedRange) p.push(`速度${fmtNum(c.speedRange[0])}〜${fmtNum(c.speedRange[1])}`);
  if (c.sec != null) p.push(fmtSec(c.sec));
  return p.join(' ');
}

function latestWeight() {
  const pts = weightPoints(ctx.store.dayList());
  return pts.at(-1) || null;
}

// ---------- 今日 ----------
route(/^\/$/, () => {
  const st = ctx.store, today = ctx.today();
  const day = st.day(today);
  const wos = st.workoutList().filter(e => e.date === today);
  const n = nutrition(day, st.settings.checklist);
  const checkedN = Object.values(day?.checks || {}).filter(Boolean).length;
  const cell = (label, val) => `<div class="${val ? '' : 'none'}">${label}<b>${val || '未記録'}</b></div>`;
  const lw = latestWeight();
  const target = st.settings.targetWeight;
  const done = st.workoutList().filter(e => e.status === 'done' && e.sets?.length);
  const lastDate = done.map(e => e.date).sort().at(-1);
  const recent = lastDate ? st.workoutList().filter(e => e.date === lastDate).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0)) : [];
  const reviews = openReviews(st);
  const html = `
  ${targetCard(today)}
  ${pfcCard(today)}
  <section class="card" aria-label="今日の食事チェック">
    <h2>今日の食事チェック <span class="right muted">${ctx.ui.clEdit ? '編集中' : 'タップで保存'}</span></h2>
    <div class="grid2" style="margin-bottom:8px">
      <label class="btn filebtn">📷 写真からPFC<input type="file" accept="image/*" data-change="food-photo"></label>
      <button class="btn" data-act="ptable">🥚 たんぱく質早見表</button>
    </div>
    ${checklistHtml(today)}
  </section>
  <section class="card" aria-label="今日の記録">
    <h2>今日の記録 <span class="right muted">${fmtDate(today, true)}</span></h2>
    <div class="grid2">
      <button class="btn primary big" data-act="go" data-to="#/paste">📋 貼り付け</button>
      <button class="btn big" data-act="go" data-to="#/day/${today}">✏️ フォーム入力</button>
    </div>
    <label class="btn block filebtn" style="margin-top:8px">📷 スクショから記録<input type="file" accept="image/*" data-change="home-ocr"></label>
    <div class="status-grid">
      ${cell('体重', day?.weight != null ? `${fmtNum(day.weight, 2)}kg` : '')}
      ${cell('食事', checkedN || n.any ? `${checkedN}/${st.settings.checklist.length}` : '')}
      ${cell('筋トレ', wos.length ? `${wos.length}種目` : (day?.rest ? '休養日' : ''))}
      ${cell('歩数', day?.steps != null ? `${day.steps.toLocaleString()}` : '')}
    </div>
  </section>

  <section class="card tap" data-act="go" data-to="#/body" aria-label="最新体重">
    <h2>最新体重 <span class="right muted">目標 ${fmtNum(target, 2)}kg</span></h2>
    ${lw ? `<div class="row" style="align-items:flex-end">
      <div class="stat" data-testid="latest-weight">${fmtNum(lw.w, 2)}<span class="u">kg</span></div>
      <div class="spacer"></div>
      <div style="text-align:right"><div class="small muted">${fmtDate(lw.date, true)} 計測</div>
      <div class="small" data-testid="to-target">${lw.w < target ? `目標まで あと <b>${fmtNum(round(target - lw.w, 2), 2)}kg</b>` : lw.w > target ? `目標より ${fmtNum(round(lw.w - target, 2), 2)}kg 上` : '目標達成'}</div></div>
    </div>` : '<div class="muted">まだ体重の記録がありません</div>'}
  </section>

  <section class="card" aria-label="直近の筋トレ">
    <h2>直近の筋トレ <span class="right muted">${lastDate ? fmtDate(lastDate, true) : ''}</span></h2>
    ${recent.length ? recent.map(e => entryHtml(e)).join('') : '<div class="muted">まだ記録がありません</div>'}
  </section>

  ${stepsBanner()}
  ${reviews.length ? `<a class="notice warn tap" style="display:block" href="#/review">要確認が <b>${reviews.length}件</b> あります（取り込んだ記録のうち、推測で確定しなかったもの）›</a>` : ''}

`;
  return { title: '筋トレログ', nav: 'home', html, right: '<button class="iconbtn" data-act="go" data-to="#/settings" aria-label="設定">設定</button>' };
});

// ---------- 履歴 ----------
const FILTERS = [['all', 'すべて'], ['lift', '筋トレ'], ['weight', '体重'], ['meal', '食事'], ['cardio', '有酸素'], ['review', '要確認']];
route(/^\/history$/, (m, q) => {
  const st = ctx.store;
  const f = q.get('f') || 'all';
  const limit = Number(q.get('n') || 40);
  const wByDate = new Map(), cByDate = new Map();
  for (const e of st.workoutList()) { if (!wByDate.has(e.date)) wByDate.set(e.date, []); wByDate.get(e.date).push(e); }
  for (const c of st.cardioList()) { if (!cByDate.has(c.date)) cByDate.set(c.date, []); cByDate.get(c.date).push(c); }
  let dates = [...new Set([...st.days.keys(), ...wByDate.keys(), ...cByDate.keys()])].sort().reverse();
  dates = dates.filter(d => {
    const day = st.day(d), ws = wByDate.get(d) || [], cs = cByDate.get(d) || [];
    if (f === 'all') return dayHasData(day) || ws.length || cs.length;
    if (f === 'lift') return ws.length;
    if (f === 'weight') return day?.weight != null;
    if (f === 'meal') return nutrition(day, st.settings.checklist).any;
    if (f === 'cardio') return cs.length;
    if (f === 'review') return ws.some(hasOpenReview) || cs.some(hasOpenReview) || ws.some(e => e.sets?.some(s => s.q));
    return true;
  });
  const shown = dates.slice(0, limit);
  const cards = shown.map(d => {
    const day = st.day(d), ws = (wByDate.get(d) || []).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0)), cs = cByDate.get(d) || [];
    const n = nutrition(day, st.settings.checklist);
    const allRest = ws.length && ws.every(e => e.status === 'rest');
    const photos = st.photosFor(d).length;
    const lines = [];
    if (day?.weight != null) lines.push(`<div class="kv"><span class="muted small">体重</span><span>${fmtNum(day.weight, 2)}kg${day.weightNote ? `<span class="tiny muted">（${esc(day.weightNote)}）</span>` : ''}</span></div>`);
    if (day?.bodyFat != null || day?.muscleMass != null) lines.push(`<div class="kv"><span class="muted small">体組成（実測）</span><span>${day.bodyFat != null ? `体脂肪率${fmtNum(day.bodyFat)}%` : ''} ${day.muscleMass != null ? `筋肉量${fmtNum(day.muscleMass)}kg` : ''}</span></div>`);
    if (n.any) lines.push(`<div class="kv"><span class="muted small">食事</span><span>チェック ${Object.values(day.checks || {}).filter(Boolean).length}/${st.settings.checklist.length}・${n.proteinPartial ? '記録済み分 ' : ''}P ${fmtNum(n.protein)}g${n.kcalKnown ? `・${fmtNum(n.kcal, 0)}kcal` : ''}</span></div>`);
    if (day?.steps != null) lines.push(`<div class="kv"><span class="muted small">歩数</span><span>${day.steps.toLocaleString()}歩</span></div>`);
    for (const c of cs) lines.push(`<div class="kv tap" data-act="go" data-to="#/cardio/${encodeURIComponent(c.id)}"><span class="muted small">有酸素</span><span>${esc(cardioText(c))}${c.review?.length ? ' <span class="badge warn">要確認</span>' : ''}</span></div>`);
    if (photos) lines.push(`<div class="kv"><span class="muted small">写真</span><span>${photos}枚</span></div>`);
    if (day?.notes) lines.push(`<div class="small muted" style="white-space:pre-wrap">備考：${esc(day.notes)}</div>`);
    return `<section class="card">
      <h2 class="tap" data-act="go" data-to="#/day/${d}">${fmtDate(d, true)} ${day?.rest || allRest ? '<span class="badge">休養日</span>' : ''}<span class="right">編集 ›</span></h2>
      ${lines.join('')}
      ${ws.map(e => entryHtml(e, { detail: false })).join('')}
    </section>`;
  }).join('');
  const html = `
    <div class="chips" style="margin-bottom:10px">${FILTERS.map(([k, l]) => `<button class="chip ${f === k ? 'on' : ''}" data-act="go" data-to="#/history?f=${k}">${l}</button>`).join('')}</div>
    ${cards || '<div class="empty">記録がありません</div>'}
    ${dates.length > limit ? `<button class="btn block" data-act="go" data-to="#/history?f=${f}&n=${limit + 60}">もっと見る（残り${dates.length - limit}日）</button>` : ''}`;
  return { title: '履歴', nav: 'history', html, keepScroll: q.has('n'), right: '<button class="iconbtn" data-act="go" data-to="#/review">要確認</button>' };
});

// ---------- 要確認 ----------
route(/^\/review$/, () => {
  const list = openReviews(ctx.store);
  const html = `<div class="notice info small">読み取り時に推測で確定しなかった記録です。記録自体は保存済みで、確認するまで自己ベスト・比較・総負荷量の集計から外しています。直すとすぐ集計に反映されます。</div>
  ${list.length ? list.map(r => `<section class="card">
    <h2>${esc(r.title)} <span class="right muted">${fmtDate(r.date, true)}</span></h2>
    <pre class="raw">${esc(r.raw)}</pre>
    <div class="small" style="color:var(--warn)">${r.reasons.map(esc).join('<br>')}</div>
    <div class="row wrap" style="margin-top:8px">
      ${r.type === 'workout' ? `<button class="btn sm primary" data-act="go" data-to="#/entry/${encodeURIComponent(r.id)}">修正する</button>` : ''}
      ${r.type === 'cardio' ? `<button class="btn sm primary" data-act="go" data-to="#/cardio/${encodeURIComponent(r.id)}">修正する</button>` : ''}
      ${r.type === 'proposal' ? `<button class="btn sm primary" data-act="proposal" data-id="${esc(r.id)}" data-accept="1">この日の記録として取り込む</button><button class="btn sm" data-act="proposal" data-id="${esc(r.id)}" data-accept="0">取り込まない</button>` : ''}
    </div></section>`).join('') : '<div class="empty">要確認の記録はありません 🎉</div>'}
  <p class="small muted">「?」付きの重量は要確認とは別に、種目別画面の各記録から「?を外す（確認済み）」で確定できます。</p>`;
  return { title: '要確認', nav: 'history', back: '#/history', html };
});
on('proposal', async (el) => {
  await resolveProposal(ctx.store, el.dataset.id, el.dataset.accept === '1');
  bump(); toast(el.dataset.accept === '1' ? '取り込みました' : '取り込まないことにしました'); render();
});

// ---------- 取り込み結果 ----------
route(/^\/report$/, (m, q) => {
  const r = ctx.store.importReport;
  if (!r) return { title: '取り込み結果', back: '#/settings', html: '<div class="empty">まだ取り込んでいません</div>' };
  const tab = q.get('s') || 'review';
  const label = { imported: '取り込み済み', review: '要確認', skipped: '未取り込み' };
  const cats = Object.entries(r.detail);
  const items = r.items.filter(i => i.status === tab);
  const html = `<section class="card">
    <h2>過去ログの初期取り込み</h2>
    <div class="grid2" style="grid-template-columns:repeat(3,1fr)">
      ${['imported', 'review', 'skipped'].map(k => `<button class="btn ${tab === k ? 'primary' : ''}" style="flex-direction:column;min-height:64px" data-act="go" data-to="#/report?s=${k}"><span class="tiny">${label[k]}</span><span style="font-size:20px" data-testid="count-${k}">${r.counts[k]}</span></button>`).join('')}
    </div>
    <table class="tbl" style="margin-top:10px"><tr><th>項目</th><th class="num">取り込み済み</th><th class="num">要確認</th><th class="num">未取り込み</th></tr>
      ${cats.map(([c, v]) => `<tr><td>${esc(c)}</td><td class="num">${v.imported}</td><td class="num">${v.review}</td><td class="num">${v.skipped}</td></tr>`).join('')}
    </table>
    <p class="small muted">要確認は記録として保存済みで、確定するまで比較・自己ベストから外しています。「?」付き重量を含む筋トレ記録：${r.uncertainEntries}件（取り込み済みに含む。比較対象外）。同じログを再取り込みしても重複しません（最終実行で新規追加 ${r.added}件）。</p>
  </section>
  <section class="card"><h2>${label[tab]}（${items.length}件）</h2>
    ${items.map(i => `<div class="entry"><div class="small">${i.date ? `<b>${fmtDate(i.date, true)}</b> ` : ''}<span class="badge">${esc(i.category)}</span></div><pre class="raw">${esc(i.raw)}</pre>${i.reason ? `<div class="tiny muted">${esc(i.reason)}</div>` : ''}</div>`).join('') || '<div class="empty">なし</div>'}
  </section>`;
  return { title: '取り込み結果', back: '#/settings', html };
});

// ---------- 設定 ----------
route(/^\/settings$/, () => {
  const s = ctx.store.settings;
  const parts = ['胸', '背中', '肩', '二頭', '三頭', '腹筋', '脚', '体幹'];
  const html = `
  <section class="card"><h2>目標</h2>
    <label class="field"><span>目標体重（kg）</span><input type="number" inputmode="decimal" step="0.1" value="${s.targetWeight ?? ''}" data-change="set-num" data-key="targetWeight"></label>
    <div class="grid2">
      <label class="field"><span>たんぱく質目標（g/日）</span><input type="number" inputmode="decimal" placeholder="未設定" value="${s.proteinTarget ?? ''}" data-change="set-num" data-key="proteinTarget"></label>
      <label class="field"><span>カロリー目標（kcal/日）</span><input type="number" inputmode="numeric" placeholder="未設定" value="${s.kcalTarget ?? ''}" data-change="set-num" data-key="kcalTarget"></label>
    </div>
  </section>
  <section class="card"><h2>食事チェックリスト</h2>
    <p class="small muted">数字が分かる項目だけ入れてください。空欄は「不明」として扱い、その日は「記録済み分の合計」と表示します。</p>
    ${s.checklist.map((it, i) => `<div class="inline-fields" style="grid-template-columns:2fr 1fr 1fr 32px;margin-bottom:6px">
      <input type="text" value="${esc(it.label)}" data-change="cl" data-i="${i}" data-k="label" aria-label="項目名">
      <input type="number" inputmode="decimal" placeholder="P g" value="${it.protein ?? ''}" data-change="cl" data-i="${i}" data-k="protein" aria-label="たんぱく質g">
      <input type="number" inputmode="numeric" placeholder="kcal" value="${it.kcal ?? ''}" data-change="cl" data-i="${i}" data-k="kcal" aria-label="kcal">
      <button class="del" style="border:0;background:transparent;color:var(--muted);font-size:18px" data-act="cl-del" data-i="${i}" aria-label="削除">×</button>
    </div>`).join('')}
    <div class="row" style="margin-top:8px"><input type="text" id="cl-new" placeholder="追加する項目（例：卵2個）"><button class="btn" data-act="cl-add">追加</button></div>
    <p class="tiny muted">項目を消しても、過去のチェック履歴は残ります。</p>
  </section>
  <section class="card"><h2>休憩時間（秒）</h2>
    <div class="inline-fields" style="grid-template-columns:repeat(3,1fr)">
      ${parts.map(p => `<label class="field"><span>${p}</span><input type="number" inputmode="numeric" value="${s.restTimes?.[p] ?? ''}" placeholder="${s.defaultRest}" data-change="rest" data-part="${p}"></label>`).join('')}
      <label class="field"><span>その他</span><input type="number" inputmode="numeric" value="${s.defaultRest}" data-change="set-num" data-key="defaultRest"></label>
    </div>
  </section>
  <section class="card"><h2>ヘルスケアの歩数を取り込む</h2>${stepsGuideHtml()}</section>
  <section class="card"><h2>バックアップ（写真を含む）</h2>
    <p class="small muted">端末を変えるときは、書き出したファイルを新しい端末で「復元」してください。記録はこの端末のブラウザ内に保存されています。iPhoneでは「ホーム画面に追加」して使うと消えにくくなります。</p>
    <div class="stack">
      <button class="btn block primary" data-act="backup">バックアップを書き出す</button>
      <label class="btn block filebtn">バックアップから復元<input type="file" accept="application/json,.json" data-change="restore"></label>
    </div>
    <p class="tiny muted" id="persist"></p>
  </section>
  <section class="card"><h2>過去ログ</h2>
    <div class="stack">
      <button class="btn block" data-act="go" data-to="#/report">初期取り込みの結果を見る</button>
      <button class="btn block" data-act="reseed">初期ログを再取り込み（重複しません）</button>
      <button class="btn block" data-act="go" data-to="#/review">要確認の一覧</button>
    </div>
  </section>`;
  return {
    title: '設定', back: '#/', html, after: async () => {
      const p = document.getElementById('persist');
      if (navigator.storage?.persisted) p.textContent = (await navigator.storage.persisted()) ? '保存領域：永続化済み' : '保存領域：ブラウザ管理（ホーム画面に追加推奨）';
    },
  };
});
on('set-num', async (el) => {
  const v = el.value.trim() === '' ? null : Number(el.value);
  if (el.dataset.key === 'targetWeight' && v == null) { toast('目標体重は空にできません'); return; }
  ctx.store.settings[el.dataset.key] = v;
  await ctx.store.saveSettings(); toast('保存しました');
});
on('cl', async (el) => {
  const it = ctx.store.settings.checklist[Number(el.dataset.i)];
  const k = el.dataset.k;
  it[k] = k === 'label' ? el.value : (el.value.trim() === '' ? null : Number(el.value));
  await ctx.store.saveSettings(); toast('保存しました');
});
on('cl-add', async (el) => {
  const inp = el.parentElement.querySelector('input');
  const v = (inp?.value || '').trim();
  if (!v) { toast('追加する項目の名前を入れてください'); return; }
  ctx.store.settings.checklist.push({ id: uid('ck'), label: v, protein: null, kcal: null });
  await ctx.store.saveSettings(); toast(`「${v}」を追加しました`); ctx.ui.scrollTo = window.scrollY; render();
});
on('cl-del', async (el) => {
  const cl = ctx.store.settings.checklist; const it = cl[Number(el.dataset.i)];
  if (!it || !confirm(`「${it.label}」をチェックリストから消しますか？（過去の記録は残ります）`)) return;
  cl.splice(Number(el.dataset.i), 1);
  await ctx.store.saveSettings(); toast('消しました'); ctx.ui.scrollTo = window.scrollY; render();
});
on('rest', async (el) => {
  const s = ctx.store.settings;
  s.restTimes = { ...s.restTimes };
  if (el.value.trim() === '') delete s.restTimes[el.dataset.part]; else s.restTimes[el.dataset.part] = Number(el.value);
  await ctx.store.saveSettings(); toast('保存しました');
});
on('reseed', async () => {
  const r = await importSeed(ctx.store);
  bump(); toast(r.added ? `${r.added}件を追加しました` : '新しく追加する記録はありません（重複なし）'); render();
});

const blobToDataUrl = (blob) => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(blob); });
const dataUrlToBlob = async (u) => (await fetch(u)).blob();
on('backup', async () => {
  toast('書き出し中…');
  const data = await ctx.store.exportAll(blobToDataUrl);
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const name = `kintore-log-backup-${ctx.today()}.json`;
  const file = new File([blob], name, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] }) && /iPhone|iPad|Android/.test(navigator.userAgent)) {
    try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  toast(`書き出しました（写真${data.photos.length}枚を含む）`);
});
on('restore', async (el) => {
  const f = el.files?.[0];
  if (!f) return;
  if (!confirm('今の記録をすべてバックアップの内容に置き換えます。よろしいですか？')) { el.value = ''; return; }
  try {
    const data = JSON.parse(await f.text());
    await ctx.store.importAll(data, dataUrlToBlob);
    bump(); toast('復元しました'); go('#/');
  } catch (e) { alert('復元できませんでした：' + e.message); }
  el.value = '';
});

// ---------- 次のメニュー（目標つき・チェックで記録） ----------
const MAIN_PARTS = ['胸', '背中', '肩', '二頭', '三頭', '腹筋', '脚', '体幹'];
const PART_KEY = 'kintore-target-part';
function chosenPart(today, groups) {
  if (ctx.ui.targetPart) return ctx.ui.targetPart;
  try { const v = JSON.parse(localStorage.getItem(PART_KEY) || 'null'); if (v?.part && v.date === today) return v.part; } catch { }
  return suggestRotation(groups, today).part;
}
function targetLine(t) { return fmtSets({ sets: t.sets, unit: t.unit }); }
function daysSince(d, today) { return Math.round((Date.parse(today) - Date.parse(d)) / 86400000); }
function menuData(today) {
  const { groups } = analysis();
  const part = chosenPart(today, groups);
  const st = ctx.store.settings;
  const data = targetsForPart(groups, part, st.targets || {}, today, { hidden: st.menuHidden?.[part] || [], recentDays: 90 });
  const n = st.menuSize || 3;
  const cands = [...data.recent, ...data.old];
  const picked = pickMenu(cands, n, today, st.menuPinned?.[part] || [], ctx.store.workoutList());
  const others = cands.filter(x => !picked.some(p => p.g.key === x.g.key));
  return { groups, part, picked, others, hidden: data.hidden, n, all: cands };
}
function targetCard(today) {
  const { groups, part, picked, others, hidden, n } = menuData(today);
  const sug = suggestRotation(groups, today);
  const doneN = picked.filter(x => x.done.length).length;
  const pinned = ctx.store.settings.menuPinned?.[part] || [];
  const row = (x, i) => {
    const { g, t, done, coach } = x;
    const isDone = done.length > 0;
    const actual = done.map(e => fmtSets(e)).join(' / ');
    return `<div class="menu-item ${isDone ? 'done' : ''}">
      <button class="menu-check" data-act="menu-check" data-key="${esc(g.key)}" aria-label="${esc(g.exercise)}を${isDone ? '取り消す' : 'やった'}"><span>✓</span></button>
      <div class="body">
        <div class="row"><span class="num">${i + 1}</span><button class="name linkish" data-act="ex-muscles" data-ex="${esc(g.exercise)}" data-part="${esc(g.part || '')}">${esc(g.exercise)} <span class="tiny" style="color:var(--accent)">部位 ›</span></button>${g.machine ? `<span class="tiny muted">${esc(g.machine)}</span>` : ''}${pinned.includes(g.exercise) ? '<span class="badge">自分で追加</span>' : ''}</div>
        ${coach?.role ? `<div class="meta coach">💪 ${esc(coach.role)}</div>` : ''}
        ${isDone ? `<div class="sets">✓ ${esc(actual)}</div>${t && targetLine(t) !== actual ? `<div class="meta">目標：${esc(targetLine(t))}</div>` : ''}`
          : `<div class="sets" data-testid="target-sets">${t ? esc(targetLine(t)) : ''}</div>
             ${t ? `<div class="meta">${t.source === 'custom' ? '🎯 自分で設定した目標' : `📈 ${esc(t.reason)}`}</div><div class="meta">前回 ${fmtDate(t.last.date)}：${esc(fmtSets(t.last))}</div>` : ''}`}
        ${coach?.caution && !isDone ? `<div class="small" style="color:var(--warn)">⚠ ${esc(coach.caution)}</div>` : ''}
        ${t?.nextNote && !isDone ? `<div class="small">📝 ${esc(t.nextNote)}</div>` : ''}
        <div class="links">
          ${isDone ? `<a href="#/entry/${encodeURIComponent(done[0].id)}">結果を直す</a>` : `<a href="#/entry/new?date=${today}&ex=${encodeURIComponent(g.exercise)}&target=1">数を変えて記録</a><a href="#/target/${encodeURIComponent(g.key)}">目標を変える</a><a href="#" data-act="menu-hide" data-ex="${esc(g.exercise)}">別の種目にする</a>`}
        </div>
      </div></div>`;
  };
  return `<section class="card" aria-label="次のメニュー">
    <h2>次のメニュー：${esc(part)} <span class="right ${doneN && doneN === picked.length ? '' : 'muted'}">${doneN}/${picked.length} 完了</span></h2>
    <div class="chips" style="margin-bottom:4px">${MAIN_PARTS.map(p => `<button class="chip ${p === part ? 'on' : ''}" data-act="target-part" data-part="${p}">${p}${p === sug.part ? ' ★' : ''}</button>`).join('')}</div>
    <div class="row wrap tiny muted" style="margin-bottom:4px">
      ${sug.last ? `<span>★ 次は${esc(sug.part)}（${daysSince(sug.last, today)}日空いています）</span>` : ''}
      <span class="spacer"></span>
      <span>種目数</span>${[2, 3].map(k => `<button class="chip ${n === k ? 'on' : ''}" style="min-height:30px;padding:2px 10px" data-act="menu-size" data-n="${k}">${k}</button>`).join('')}
    </div>
    ${picked.map(row).join('') || '<div class="muted small" style="padding:8px 0">この部位の記録がまだありません。「＋ ほかの種目」から記録してください</div>'}
    <div class="row" style="margin-top:8px"><button class="btn sm" data-act="timer" data-sec="${ctx.store.settings.restTimes?.[part] ?? ctx.store.settings.defaultRest ?? 90}">⏱ 休憩 ${ctx.store.settings.restTimes?.[part] ?? ctx.store.settings.defaultRest ?? 90}秒</button><span class="spacer"></span><a class="small" href="#/entry/new?date=${today}&part=${encodeURIComponent(part)}">＋ ほかの種目</a></div>
    ${others.length ? `<details><summary>ほかの候補（${others.length}）</summary>${others.map(x => `<div class="row" style="padding:8px 0;border-bottom:1px solid var(--line)"><div><div>${esc(x.g.exercise)}</div><div class="tiny muted">${esc(COACH[x.g.exercise]?.role || '')}${x.t ? `・前回 ${fmtDate(x.t.last.date)}` : ''}</div></div><span class="spacer"></span><button class="btn sm" data-act="menu-pin" data-ex="${esc(x.g.exercise)}">入れる</button></div>`).join('')}</details>` : ''}
    ${hidden.length ? `<details><summary>外した種目（${hidden.length}）</summary>${hidden.map(x => `<div class="row" style="padding:6px 0"><span>${esc(x.g.exercise)}</span><span class="spacer"></span><button class="btn sm" data-act="menu-unhide" data-ex="${esc(x.g.exercise)}">戻す</button></div>`).join('')}</details>` : ''}
    <p class="tiny muted" style="margin-top:6px">選び方：その部位でいちばん重さを扱える多関節種目をメインに、狙いの違う種目を組み合わせています（多関節→単関節の順）。上から順に、終わったら○をタップ。</p>
  </section>`;
}
on('target-part', (el) => {
  ctx.ui.targetPart = el.dataset.part;
  try { localStorage.setItem(PART_KEY, JSON.stringify({ date: ctx.today(), part: el.dataset.part })); } catch { }
  render();
});
on('menu-check', async (el) => {
  const today = ctx.today();
  const { all } = menuData(today);
  const x = all.find(y => y.g.key === el.dataset.key);
  if (!x) return;
  ctx.ui.scrollTo = window.scrollY;
  if (x.done.length) {
    const auto = x.done.filter(e => e.source === 'menu');
    if (auto.length !== x.done.length) { go(`#/entry/${encodeURIComponent(x.done[0].id)}`); return; }
    if (!confirm(`${x.g.exercise} の記録を取り消しますか？`)) return;
    for (const e of auto) await ctx.store.deleteWorkout(e.id);
    bump(); toast('取り消しました'); render(); return;
  }
  if (!x.t) return;
  const g = x.g;
  await ctx.store.putWorkout({
    id: uid('wo'), date: today, exercise: g.exercise, part: g.part || 'その他', machine: g.machine || '', unit: g.kind === 'weight' ? (x.t.unit || g.unit) : null,
    sets: x.t.sets.map(s => ({ ...s })), pending: [], status: 'done', memo: '', form: '', hard: '', backPain: '', nextNote: '', raw: '', review: null, source: 'menu',
  });
  bump(); toast(`${g.exercise} を記録しました（違ったら「結果を直す」）`); render();
});
function saveMenuSetting(key, part, fn) {
  const st = ctx.store.settings;
  st[key] = { ...(st[key] || {}) };
  st[key][part] = fn([...(st[key][part] || [])]);
  return ctx.store.saveSettings();
}
on('menu-hide', async (el) => {
  const { part } = menuData(ctx.today());
  await saveMenuSetting('menuPinned', part, (a) => a.filter(n => n !== el.dataset.ex));
  await saveMenuSetting('menuHidden', part, (a) => [...new Set([...a, el.dataset.ex])]);
  ctx.ui.scrollTo = window.scrollY; toast(`${el.dataset.ex} を外して、別の種目にしました（「外した種目」から戻せます）`); render();
});
on('menu-pin', async (el) => {
  const { part, n } = menuData(ctx.today());
  await saveMenuSetting('menuPinned', part, (a) => [el.dataset.ex, ...a.filter(x => x !== el.dataset.ex)].slice(0, n));
  ctx.ui.scrollTo = window.scrollY; toast(`${el.dataset.ex} をメニューに入れました`); render();
});
on('menu-size', async (el) => {
  ctx.store.settings.menuSize = Number(el.dataset.n); await ctx.store.saveSettings();
  ctx.ui.scrollTo = window.scrollY; render();
});
on('menu-unhide', async (el) => {
  const { part } = menuData(ctx.today());
  await saveMenuSetting('menuHidden', part, (a) => a.filter(n => n !== el.dataset.ex));
  ctx.ui.scrollTo = window.scrollY; render();
});

route(/^\/target\/(.+)$/, (m) => {
  const key = decodeURIComponent(m[1]);
  const { groups } = analysis();
  const g = groups.get(key);
  if (!g) return { title: '目標', back: '#/', html: '<div class="empty">種目が見つかりません</div>' };
  const last = g.comparable.at(-1);
  const custom = (ctx.store.settings.targets || {})[key];
  const active = custom && last && custom.setAt >= last.date;
  const auto = progressTarget(g, ctx.today());
  const u = g.kind === 'weight' ? g.unit : g.kind === 'sec' ? '秒' : '回';
  const html = `<section class="card">
    <h2>${esc(g.exercise)} <span class="right muted">${esc(g.label)}</span></h2>
    ${last ? `<div class="kv"><span class="small muted">前回 ${fmtDate(last.date, true)}</span><span style="text-align:right">${esc(fmtSets(last))}</span></div>` : ''}
    <label class="field" style="margin-top:10px"><span>次の目標</span>
      <textarea id="target-text" style="min-height:90px">${esc(active ? custom.text : (auto ? fmtSets({ sets: auto.sets, unit: auto.unit }) : ''))}</textarea></label>
    ${auto ? `<p class="small">📈 自動の目標：${esc(fmtSets({ sets: auto.sets, unit: auto.unit }))}<br><span class="tiny muted">${esc(auto.reason)}</span></p>` : ''}
    <p class="tiny muted">例：25kg × 10回、40kg × 10回、55kg × 10回 × 3（単位は ${esc(u)}）。自分で決めた目標は、次にこの種目を記録するまで表示されます。記録したあとは、また自動の目標（前回より少し多い内容）に戻ります。</p>
    <div class="stack">
      <button class="btn primary big block" data-act="target-save" data-key="${esc(key)}">この目標にする</button>
      ${active ? `<button class="btn block" data-act="target-clear" data-key="${esc(key)}">自動の目標に戻す</button>` : ''}
    </div>
  </section>`;
  return { title: '次の目標', back: '#/', nav: 'home', html };
});
on('target-save', async (el) => {
  const key = el.dataset.key;
  const g = analysis().groups.get(key);
  const text = document.getElementById('target-text').value.trim();
  const r = parseSetLine(text);
  if (!r.ok || r.incomplete.length || !r.sets.length) { toast('読み取れませんでした。「55kg × 10回 × 3」の形で書いてください'); return; }
  const units = [...new Set(r.sets.map(s => s.unit || null))];
  const want = g.kind === 'weight' ? g.unit : null;
  if (units.length !== 1 || units[0] !== want) { toast(`単位をそろえてください（この種目は ${g.kind === 'weight' ? g.unit : g.kind === 'sec' ? '秒数' : '回数のみ'}）`); return; }
  const sets = r.sets.map(s => { const o = { ...s }; delete o.unit; return o; });
  const st = ctx.store.settings;
  st.targets = { ...(st.targets || {}), [key]: { setAt: ctx.today(), unit: want, sets, text: fmtSets({ sets, unit: want }) } };
  await ctx.store.saveSettings(); toast('目標を保存しました'); go('#/');
});
on('target-clear', async (el) => {
  const st = ctx.store.settings;
  st.targets = { ...(st.targets || {}) }; delete st.targets[el.dataset.key];
  await ctx.store.saveSettings(); toast('自動の目標に戻しました'); go('#/');
});

on('home-ocr', (el) => { const f = el.files?.[0]; el.value = ''; if (!f) return; ctx.ui.pendingOcr = f; go('#/paste'); });

// ---------- 今日のPFC（ホームの上の方） ----------
export function pfcCard(today, { title = '今日のPFC' } = {}) {
  const st = ctx.store;
  const day = st.day(today) || { date: today };
  const n = nutrition(day, st.settings.checklist);
  const lw = weightPoints(st.dayList().filter(d => d.date <= today)).at(-1) || null;
  const pT = st.settings.proteinTarget || (lw ? Math.round(lw.w * 1.6) : null);
  const kT = st.settings.kcalTarget || null;
  const bar = (v, t) => t ? `<div class="pfc-bar"><i style="width:${Math.min(100, Math.round(v / t * 100))}%"></i></div>` : '';
  const tile = (label, v, unit, known, partial, t, tLabel) => `<div class="pfc-tile">
      <div class="tiny muted">${label}</div>
      <div class="pfc-val">${known ? `${fmtNum(v, unit === 'kcal' ? 0 : 1)}<span class="u">${unit}</span>` : '—'}</div>
      ${t ? `${bar(known ? v : 0, t)}<div class="tiny ${known && v >= t ? '' : 'muted'}">${known && v >= t ? `目標${fmtNum(t, 0)}${unit} 達成` : `目標${fmtNum(t, 0)}${unit}・あと${fmtNum(t - (known ? v : 0), unit === 'kcal' ? 0 : 1)}${unit}`}</div>` : (partial ? '<div class="tiny muted">分かる分だけ</div>' : '')}
    </div>`;
  return `<section class="card" aria-label="${title}">
    <h2>${title} <span class="right muted">${n.proteinPartial || n.kcalPartial || n.fatPartial || n.carbPartial ? '記録済み分の合計' : ''}</span></h2>
    ${n.any ? `<div class="pfc-grid">
      ${tile('たんぱく質 P', n.protein, 'g', true, n.proteinPartial, pT, st.settings.proteinTarget ? '' : '（体重×1.6）')}
      ${tile('脂質 F', n.fat, 'g', n.fatKnown > 0, n.fatPartial)}
      ${tile('炭水化物 C', n.carb, 'g', n.carbKnown > 0, n.carbPartial)}
      ${tile('カロリー', n.kcal, 'kcal', n.kcalKnown > 0, n.kcalPartial, kT)}
    </div>
    <p class="tiny muted" style="margin:6px 0 0">${st.settings.proteinTarget ? '' : 'たんぱく質の目標は体重×1.6g（「目標を変える」で設定できます）。'}${n.proteinPartial || n.kcalPartial ? '数字が分からない項目（ナッツ・味噌汁など）は合計に入っていません。' : ''}</p>
    ${n.dup.map(d => `<div class="notice warn" style="margin-top:8px">⚠ チェックリストのプロテインと、食事欄「${esc(d.text)}」が重複しているかもしれません。<div class="row wrap" style="margin-top:6px"><button class="btn sm" data-act="dup-exclude" data-date="${today}" data-slot="${d.slot}">食事欄を集計から除外</button><button class="btn sm" data-act="dup-ok" data-date="${today}" data-slot="${d.slot}">別物なので両方集計</button></div></div>`).join('')}`
    : '<div class="muted small">まだ食事の記録がありません。下の食事チェックや「📷 写真からPFC」で記録すると、ここに合計が出ます。</div>'}
    <div class="row" style="margin-top:8px">${location.hash.startsWith('#/day/') ? '' : `<a class="small" href="#/day/${today}">食事の内訳を見る ›</a>`}<span class="spacer"></span><a class="small" href="#/body">目標を変える ›</a></div>
  </section>`;
}
