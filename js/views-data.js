// 種目別・体重と食事
import { ctx, route, on, render, toast, entryHtml, proteinSummary, analysis, bump, cmpDetail, muscleCard, exerciseGuideHtml } from './core.js';
import { hydratePhotos, resizeImage } from './views-record.js';
import { esc, fmtNum, fmtDate, dateNum, addDays, round } from './util.js';
import { PARTS } from './parser.js';
import { fmtSets, volume, volumeLabel, setCount, confirmedSets, weightPoints, movingAverage, periodCompare, nutrition, kindOf } from './stats.js';
import { chart } from './charts.js';
import { bodyFeedback } from './feedback.js';
import { slotByTime } from './views-food.js';

const C1 = 'var(--series-1)', C2 = 'var(--series-2)';

// ---------- 種目別 ----------
route(/^\/exercise$/, (m, q) => {
  const { groups } = analysis();
  const part = q.get('part') || '胸';
  const byEx = new Map();
  for (const g of groups.values()) {
    if ((g.part || 'その他') !== part) continue;
    if (!byEx.has(g.exercise)) byEx.set(g.exercise, []);
    byEx.get(g.exercise).push(g);
  }
  const list = [...byEx.entries()].map(([ex, gs]) => ({ ex, gs, last: gs.map(g => g.lastDate).sort().at(-1) })).sort((a, b) => b.last.localeCompare(a.last));
  const html = `
    <div class="chips" style="margin-bottom:10px">${PARTS.map(p => `<button class="chip ${p === part ? 'on' : ''}" data-act="go" data-to="#/exercise?part=${encodeURIComponent(p)}">${p}</button>`).join('')}</div>
    <section class="card">${list.map(({ ex, gs, last }) => {
      const main = gs.slice().sort((a, b) => b.comparable.length - a.comparable.length)[0];
      const b = main.best;
      const bestTxt = b ? (main.kind === 'weight' ? `最高 ${fmtNum(b.value, 2)}${main.unit} × ${b.reps}回` : main.kind === 'sec' ? `最高 ${b.value}秒` : `最高 ${b.value}回`) : '確定記録なし';
      return `<div class="entry tap" data-act="go" data-to="#/ex/${encodeURIComponent(ex)}">
        <div class="row"><span class="name">${esc(ex)}</span><span class="spacer"></span><span class="tiny muted">最終 ${fmtDate(last)}</span></div>
        <div class="tiny muted">${esc(bestTxt)}・${gs.reduce((a, g) => a + g.entries.length, 0)}件${gs.length > 1 ? `・${gs.length}条件（${gs.map(g => esc(g.label)).join(' / ')}）` : ''}</div></div>`;
    }).join('') || '<div class="empty">この部位の記録はまだありません</div>'}</section>`;
  return { title: '種目別', nav: 'exercise', html };
});

route(/^\/ex\/(.+)$/, (m, q) => {
  const ex = decodeURIComponent(m[1]);
  const { groups, info } = analysis();
  const gs = [...groups.values()].filter(g => g.exercise === ex).sort((a, b) => b.comparable.length - a.comparable.length || b.lastDate.localeCompare(a.lastDate));
  if (!gs.length) return { title: esc(ex), back: '#/exercise', nav: 'exercise', html: '<div class="empty">記録がありません</div>' };
  const g = gs.find(x => x.key === q.get('g')) || gs[0];
  const cur = g.comparable.at(-1);
  const curInf = cur ? info.get(cur.id) : null;
  const latest = g.entries.at(-1);
  const u = g.kind === 'weight' ? g.unit : g.kind === 'sec' ? '秒' : '回';
  const metric = (e) => { const cs = confirmedSets(e); return g.kind === 'weight' ? Math.max(...cs.map(s => s.w)) : g.kind === 'sec' ? Math.max(...cs.map(s => s.sec)) : Math.max(...cs.map(s => s.reps)); };
  const repsAtTop = (e) => { const cs = confirmedSets(e); const t = metric(e); return Math.max(...cs.filter(s => s.w === t).map(s => s.reps)); };
  const pts = g.comparable.map(e => ({ x: dateNum(e.date), y: metric(e), tip: g.kind === 'weight' ? `${fmtNum(metric(e), 2)}${u} × ${repsAtTop(e)}回` : `${metric(e)}${u}` }));
  const vols = g.comparable.map(e => ({ x: dateNum(e.date), y: volume(e), tip: `${volumeLabel(e)}・${setCount(e)}セット` }));
  const html = `
  ${gs.length > 1 ? `<div class="chips" style="margin-bottom:10px">${gs.map(x => `<button class="chip ${x.key === g.key ? 'on' : ''}" data-act="go" data-to="#/ex/${encodeURIComponent(ex)}?g=${encodeURIComponent(x.key)}">${esc(x.label)}（${x.entries.length}）</button>`).join('')}</div>
    <p class="tiny muted" style="margin-top:-4px">マシン・単位が違う記録は別々に比較します（kg と lb は換算しません）。</p>` : `<p class="tiny muted">${esc(g.label)}</p>`}

  ${latest && latest !== cur ? `<div class="notice warn small">最新の記録（${fmtDate(latest.date)}）は${latest.status !== 'done' ? '休養・中止' : latest.review?.length ? '要確認' : '「?」付き重量のみ'}のため比較対象外です。比較は確定した記録どうしで行います。</div>` : ''}

  <section class="card"><h2>鍛える部位とやり方</h2>${muscleCard(ex, g.part)}${exerciseGuideHtml(ex, g.part)}</section>
  <section class="card"><h2>前回と今回</h2>
    ${cur ? `
      ${curInf?.prev ? `<div class="kv"><span class="muted small">前回 ${fmtDate(curInf.prev.date, true)}</span><span style="text-align:right">${esc(fmtSets(curInf.prev))}<br><span class="tiny muted">${setCount(curInf.prev)}セット・${volumeLabel(curInf.prev)}</span></span></div>` : ''}
      <div class="kv"><span class="muted small">今回 ${fmtDate(cur.date, true)}</span><span style="text-align:right"><b>${esc(fmtSets(cur))}</b><br><span class="tiny muted">${setCount(cur)}セット・${volumeLabel(cur)}</span></span></div>
      <div style="margin-top:8px" data-testid="compare">${curInf?.cmp ? cmpDetail(curInf.cmp, curInf.prev) : '<div class="small muted">比較できる前回の記録がありません（初回）</div>'}</div>
      ${cur.nextNote ? `<div class="small" style="margin-top:6px">📝 次回へのメモ：${esc(cur.nextNote)}</div>` : ''}
    ` : '<div class="muted small">確定した記録がまだありません</div>'}
  </section>

  <section class="card"><h2>自己ベスト</h2>
    ${g.best ? `<div class="row" style="align-items:flex-end"><div class="stat">${fmtNum(g.best.value, 2)}<span class="u">${u}</span></div>${g.kind === 'weight' ? `<div class="small">× ${g.best.reps}回</div>` : ''}<span class="spacer"></span><span class="small muted">${fmtDate(g.best.date, true)}</span></div>
      <div class="tiny muted">${g.kind === 'weight' ? '最高重量（その重量での最多回数・達成日）' : '最高記録'}</div>
      ${g.kind === 'weight' ? `<h3>同じ重量での最多回数</h3><table class="tbl"><tr><th>重量</th><th class="num">最多回数</th><th class="num">日付</th></tr>${g.bestByWeight.map(b => `<tr><td>${fmtNum(b.w, 2)}${u}</td><td class="num">${b.reps}回</td><td class="num">${fmtDate(b.date)}</td></tr>`).join('')}</table>` : ''}`
      : '<div class="muted small">確定記録なし</div>'}
    <p class="tiny muted">「?」付き重量・要確認の記録は含めていません。</p>
  </section>

  <section class="card"><h2>推移</h2>
    <div class="chart-title">${g.kind === 'weight' ? `最高重量（${u}）` : g.kind === 'sec' ? '最長秒数' : '最多回数'}</div>
    ${chart([{ name: g.kind === 'weight' ? '最高重量' : '最高', color: C1, type: 'line', points: pts }], { height: 150, yFmt: v => fmtNum(v, 1), label: '最高重量の推移' })}
    <div class="chart-title">${g.kind === 'weight' ? `総負荷量（${u}）＝重量×回数×セット数` : '合計'}</div>
    ${chart([{ name: '総負荷量', color: C1, type: 'bar', points: vols }], { height: 120, yFmt: v => v >= 1000 ? `${fmtNum(v / 1000, 1)}k` : fmtNum(v, 0), label: '総負荷量の推移' })}
  </section>

  <section class="card"><h2>記録（${g.entries.length}件） <span class="right muted">新しい順</span></h2>
    ${g.entries.slice().reverse().map(e => `${entryHtml(e, { showDate: true, showName: false, detail: true })}${e.sets?.some(s => s.q) ? `<button class="btn sm" style="margin:-4px 0 8px" data-act="unq" data-id="${esc(e.id)}">?を外す（重量を確認済みにする）</button>` : ''}`).join('')}
  </section>`;
  return { title: esc(ex), back: `#/exercise?part=${encodeURIComponent(g.part || 'その他')}`, nav: 'exercise', html };
});
on('unq', async (el) => {
  const e = ctx.store.workouts.get(el.dataset.id);
  if (!confirm(`${fmtDate(e.date)}の「?」付き重量を確認済みにします。重量が違う場合は記録を開いて直してください。`)) return;
  await ctx.store.putWorkout({ ...e, sets: e.sets.map(s => ({ ...s, q: false })) });
  bump(); toast('確認済みにしました（比較・自己ベストに反映）'); ctx.ui.scrollTo = window.scrollY; render();
});

// ---------- 体重・食事 ----------
const RANGES = [['30', '1か月'], ['90', '3か月'], ['365', '1年'], ['all', '全期間']];
route(/^\/body$/, (m, q) => {
  const st = ctx.store, today = ctx.today();
  const range = q.get('r') || '90';
  const pts = weightPoints(st.dayList());
  const ma = movingAverage(pts);
  const last = pts.at(-1), lastMa = ma.at(-1);
  const target = st.settings.targetWeight;
  const xMax = dateNum(today);
  const firstDates = [pts[0]?.date, ...st.workoutList().map(e => e.date)].filter(Boolean).sort();
  const xMin = range === 'all' ? dateNum(firstDates[0] || today) : xMax - Number(range) + 1;
  const inR = (p) => dateNum(p.date) >= xMin;
  const p7 = periodCompare(pts, today, 7, 2), p28 = periodCompare(pts, today, 28, 4);
  const cmpLine = (r, label) => `<div class="kv"><span class="small muted">${label}<br><span class="tiny">${fmtDate(r.prev.from)}〜${fmtDate(r.prev.to)} → ${fmtDate(r.cur.from)}〜${fmtDate(r.cur.to)}</span></span><span style="text-align:right">${r.insufficient
    ? `<span class="badge warn">データ不足</span><br><span class="tiny muted">計測 ${r.prev.n}件 → ${r.cur.n}件</span>`
    : `<b>${r.diff > 0 ? '+' : ''}${fmtNum(r.diff, 2)}kg</b><br><span class="tiny muted">${fmtNum(r.prev.avg, 2)}kg（${r.prev.n}件）→ ${fmtNum(r.cur.avg, 2)}kg（${r.cur.n}件）</span>`}</span></div>`;
  const bodyLatest = st.dayList().filter(d => d.bodyFat != null || d.muscleMass != null).sort((a, b) => b.date.localeCompare(a.date))[0];

  // 推移比較用（日ごと）
  const dayDates = [];
  for (let n = xMin; n <= xMax; n++) dayDates.push(n);
  const prot = [], sets = [];
  for (const d of st.dayList()) {
    if (dateNum(d.date) < xMin) continue;
    const nu = nutrition(d, st.settings.checklist);
    if (nu.any && nu.proteinKnown) prot.push({ x: dateNum(d.date), y: nu.protein, tip: `${nu.proteinPartial ? '記録済み分 ' : ''}${fmtNum(nu.protein)}g` });
  }
  const setByDay = new Map();
  for (const e of st.workoutList()) {
    if (dateNum(e.date) < xMin || e.status !== 'done' || e.review?.length) continue;
    setByDay.set(e.date, (setByDay.get(e.date) || 0) + setCount(e));
  }
  for (const [d, n] of setByDay) sets.push({ x: dateNum(d), y: n, tip: `${n}セット` });

  const days14 = Array.from({ length: 14 }, (_, i) => addDays(today, -i));
  const html = `
  <section class="card"><h2>体重 <span class="right muted">目標 ${fmtNum(target, 2)}kg</span></h2>
    ${last ? `<div class="grid2">
      <div><div class="tiny muted">最新（${fmtDate(last.date, true)}）</div><div class="stat">${fmtNum(last.w, 2)}<span class="u">kg</span></div><div class="small">${last.w < target ? `目標まで あと ${fmtNum(round(target - last.w, 2), 2)}kg` : '目標到達'}</div></div>
      <div><div class="tiny muted">7日移動平均</div><div class="stat" style="font-size:28px">${fmtNum(lastMa.avg, 2)}<span class="u">kg</span></div><div class="tiny muted">直近7日の計測 ${lastMa.n}件で計算</div></div>
    </div>` : '<div class="muted">体重の記録がありません</div>'}
    <div class="chips" style="margin:10px 0 4px">${RANGES.map(([k, l]) => `<button class="chip ${range === k ? 'on' : ''}" data-act="go" data-to="#/body?r=${k}">${l}</button>`).join('')}</div>
    ${chart([
      { name: '実測', color: C1, type: 'dots', points: pts.filter(inR).map(p => ({ x: dateNum(p.date), y: p.w, tip: `${fmtNum(p.w, 2)}kg` })) },
      { name: '7日移動平均', color: C2, type: 'line', dots: false, points: ma.filter(inR).map(p => ({ x: dateNum(p.date), y: p.avg, tip: `${fmtNum(p.avg, 2)}kg（${p.n}件）` })) },
    ], { xMin, xMax, height: 180, yFmt: v => fmtNum(v, 1), label: '体重の推移' })}
    <p class="tiny muted">移動平均は計測がある日の値だけで計算（その日を含む直近7日）。</p>
    <h3>期間比較（平均）</h3>
    ${cmpLine(p7, '直近7日 vs その前の7日')}
    ${cmpLine(p28, '直近4週 vs その前の4週')}
    ${bodyLatest ? `<h3>体組成（実測）</h3><div class="kv"><span class="small muted">${fmtDate(bodyLatest.date, true)}</span><span>${bodyLatest.bodyFat != null ? `体脂肪率 ${fmtNum(bodyLatest.bodyFat)}%` : ''} ${bodyLatest.muscleMass != null ? `筋肉量 ${fmtNum(bodyLatest.muscleMass)}kg` : ''}</span></div>` : '<p class="tiny muted">体脂肪率・筋肉量は記録フォームから実測値を任意で入力できます。</p>'}
    <details><summary>計測一覧</summary><table class="tbl"><tr><th>日付</th><th class="num">体重</th><th class="num">7日平均（件数）</th></tr>
      ${ma.slice().reverse().map((p, i) => `<tr class="tap" data-act="go" data-to="#/day/${p.date}"><td>${fmtDate(p.date, true)}</td><td class="num">${fmtNum(pts[pts.length - 1 - i].w, 2)}</td><td class="num">${fmtNum(p.avg, 2)}（${p.n}）</td></tr>`).join('')}
    </table></details>
  </section>

  ${bodyPhotoCard()}
  <section class="card"><h2>推移を見比べる <span class="right muted">${RANGES.find(r => r[0] === range)[1]}</span></h2>
    <div class="chart-title">体重（kg）</div>
    ${chart([{ name: '体重', color: C1, type: 'dots', points: pts.filter(inR).map(p => ({ x: dateNum(p.date), y: p.w, tip: `${fmtNum(p.w, 2)}kg` })) }], { xMin, xMax, height: 110, yFmt: v => fmtNum(v, 1) })}
    <div class="chart-title">たんぱく質（記録済み分・g）</div>
    ${chart([{ name: 'たんぱく質', color: C1, type: 'bar', points: prot }], { xMin, xMax, height: 100, yFmt: v => fmtNum(v, 0) })}
    <div class="chart-title">筋トレ（その日の確定セット数）</div>
    ${chart([{ name: 'セット数', color: C1, type: 'bar', points: sets }], { xMin, xMax, height: 100, yFmt: v => fmtNum(v, 0) })}
    <p class="tiny muted">kgとlbを混ぜないため、日ごとの比較はセット数で表示しています。種目ごとの総負荷量は「種目別」で見られます。</p>
  </section>

  <section class="card"><h2>食事 <span class="right muted">今日</span></h2>
    <div class="grid2">
      <label class="field"><span>たんぱく質目標（g）</span><input type="number" inputmode="decimal" placeholder="未設定" value="${st.settings.proteinTarget ?? ''}" data-change="body-target" data-key="proteinTarget"></label>
      <label class="field"><span>カロリー目標（kcal）</span><input type="number" inputmode="numeric" placeholder="未設定" value="${st.settings.kcalTarget ?? ''}" data-change="body-target" data-key="kcalTarget"></label>
    </div>
    ${proteinSummary(st.day(today) || { date: today })}
    <div class="grid2" style="margin-top:10px">
      <label class="btn filebtn">📷 写真からPFC<input type="file" accept="image/*" data-change="food-photo"></label>
      <button class="btn" data-act="food-pick" data-date="${today}" data-slot="${slotByTime()}">🔍 メニューから</button>
    </div>
    <button class="btn block" style="margin-top:8px" data-act="ptable" data-date="${today}">🥚 たんぱく質早見表</button>
    <button class="btn block" style="margin-top:8px" data-act="go" data-to="#/day/${today}">今日の食事を入力</button>
    <h3>直近14日</h3>
    <table class="tbl"><tr><th>日付</th><th class="num">チェック</th><th class="num">たんぱく質</th><th class="num">kcal</th></tr>
    ${days14.map(d => { const day = st.day(d); const n = nutrition(day, st.settings.checklist); const c = Object.values(day?.checks || {}).filter(Boolean).length;
      return `<tr class="tap" data-act="go" data-to="#/day/${d}"><td>${fmtDate(d)}</td><td class="num">${n.any ? `${c}/${st.settings.checklist.length}` : '<span class="muted">未記録</span>'}</td><td class="num">${n.any ? `${fmtNum(n.protein)}g${n.proteinPartial ? '<span class="muted">*</span>' : ''}` : '—'}</td><td class="num">${n.kcalKnown ? fmtNum(n.kcal, 0) + (n.kcalPartial ? '<span class="muted">*</span>' : '') : '—'}</td></tr>`; }).join('')}
    </table>
    <p class="tiny muted">* 数字が不明な項目がある日（記録済み分の合計）。</p>
  </section>`;
  return { title: '体重・食事', nav: 'body', html, after: () => hydratePhotos() };
});
on('body-target', async (el) => {
  ctx.store.settings[el.dataset.key] = el.value.trim() === '' ? null : Number(el.value);
  await ctx.store.saveSettings(); toast('目標を保存しました'); ctx.ui.scrollTo = window.scrollY; render();
});

// ---------- 体型写真 ----------
function weightNear(date) {
  const pts = weightPoints(ctx.store.dayList()).filter(p => p.date <= date && dateNum(p.date) >= dateNum(date) - 7);
  return pts.at(-1) || null;
}
function feedbackBody(date, prevDate) {
  const f = bodyFeedback({ date, prevDate, days: ctx.store.dayList(), workouts: ctx.store.workoutList(), info: analysis().info, settings: ctx.store.settings });
  return `<div class="fb"><div class="small"><b>${esc(f.headline)}</b><span class="tiny muted">（${fmtDate(f.period.from)}〜${fmtDate(f.period.to)}・${f.period.days}日間）</span></div>
    ${f.items.map(it => `<div class="fb-item"><span class="fb-icon">${it.icon}</span><div><b>${esc(it.head)}</b>　${esc(it.text)}</div></div>`).join('')}</div>`;
}
function feedbackHtml(date, prevDate, open) {
  return `<details class="fb-details" ${open ? 'open' : ''}><summary>🤖 自動フィードバック</summary>${feedbackBody(date, prevDate)}</details>`;
}
function bodyPhotoCard() {
  const list = [...ctx.store.photoMeta.values()].filter(p => p.slot === 'body').sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  const wtxt = (d) => { const w = weightNear(d); return w ? `${fmtNum(w.w, 2)}kg${w.date !== d ? `（${fmtDate(w.date)}計測）` : ''}` : '体重の記録なし'; };
  const first = list.at(-1), latest = list[0];
  let compare = '';
  if (list.length >= 2) {
    const w1 = weightNear(first.date), w2 = weightNear(latest.date);
    compare = `<h3>最初と最新を比べる</h3><div class="compare">
      ${[first, latest].map(p => `<div><img alt="体型写真" data-photo="${esc(p.id)}" data-act="photo-view" data-id="${esc(p.id)}"><div class="small">${fmtDate(p.date, true)}</div><div class="tiny muted">${wtxt(p.date)}</div></div>`).join('')}
    </div>${w1 && w2 ? `<p class="small">体重 ${fmtNum(w1.w, 2)} → ${fmtNum(w2.w, 2)}kg（${w2.w - w1.w >= 0 ? '+' : ''}${fmtNum(round(w2.w - w1.w, 2), 2)}kg）・${Math.round((Date.parse(latest.date) - Date.parse(first.date)) / 86400000)}日間</p>` : ''}${first.date < latest.date ? `<h3>🤖 最初から最新までの振り返り</h3>${feedbackBody(latest.date, first.date)}` : ''}`;
  }
  return `<section class="card" aria-label="体型写真"><h2>体型写真 <span class="right muted">${list.length}枚</span></h2>
    <label class="btn primary block filebtn">📷 体型写真を追加<input type="file" accept="image/*" multiple data-change="bodyphoto-add"></label>
    <p class="tiny muted">同じ場所・同じ時間帯・同じポーズ（正面・横・後ろ）で、2〜4週間に1回撮ると変化が分かりやすくなります。写真はこの端末の中だけに保存されます（バックアップには含まれます）。</p>
    ${compare}
    ${list.length ? `<h3>記録</h3><div class="bodyphotos">${list.map((p, i) => {
      const prev = list.slice(i + 1).find(q => q.date < p.date);
      return `<div class="bodyphoto-item">
      <div class="bodyphoto">
        <img alt="体型写真" data-photo="${esc(p.id)}" data-act="photo-view" data-id="${esc(p.id)}">
        <div>
          <input type="date" value="${p.date}" data-change="bodyphoto-date" data-id="${esc(p.id)}" style="min-height:36px;padding:4px 8px" aria-label="撮影日">
          <div class="tiny muted" style="margin:4px 0">体重：${wtxt(p.date)}</div>
        </div>
      </div>
      ${feedbackHtml(p.date, prev?.date, i === 0)}
      <textarea placeholder="自分のメモ（例：肩が丸くなってきた／お腹まわりは維持）" data-change="bodyphoto-note" data-id="${esc(p.id)}" style="min-height:64px;font-size:15px;margin-top:6px">${esc(p.note || '')}</textarea>
    </div>`; }).join('')}</div>` : ''}
    <p class="tiny muted" style="margin-top:8px">🤖 自動フィードバックは、写真と写真の間（1枚目は撮影日までの28日間）の体重・トレーニング・食事の記録から書いています。写真の見た目そのものはアプリでは判定しません。記録が増えると内容も更新されます。</p>
  </section>`;
}
on('bodyphoto-add', async (el) => {
  const files = [...(el.files || [])]; el.value = '';
  for (const f of files) {
    const blob = await resizeImage(f, 1600);
    await ctx.store.putPhoto({ id: `ph:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`, date: ctx.today(), slot: 'body', type: blob.type || 'image/jpeg', blob, note: '', createdAt: Date.now() });
  }
  if (files.length) { toast(`${files.length}枚を保存しました。日付とフィードバックを入れられます`); ctx.ui.scrollTo = window.scrollY; render(); }
});
on('bodyphoto-note', async (el) => { await ctx.store.updatePhoto(el.dataset.id, { note: el.value }); toast('フィードバックを保存しました'); });
on('bodyphoto-date', async (el) => { if (!el.value) return; await ctx.store.updatePhoto(el.dataset.id, { date: el.value }); toast('日付を変更しました'); ctx.ui.scrollTo = window.scrollY; render(); });
