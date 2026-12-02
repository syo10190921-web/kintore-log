// 集計・比較ロジック（UIから独立。Nodeでテスト可能）
import { dateNum, addDays, round, fmtNum } from './util.js';

// ---------- 筋トレ ----------
export function kindOf(e) {
  if (e.unit) return 'weight';
  if ((e.sets || []).some(s => s.sec != null)) return 'sec';
  return 'reps';
}
export function unitLabel(e) {
  const k = kindOf(e);
  return k === 'weight' ? e.unit : k === 'sec' ? '秒' : '自重(回)';
}
export function groupKey(e) {
  const k = kindOf(e);
  return `${e.exercise}|${e.machine || ''}|${k === 'weight' ? e.unit : k}`;
}
export function groupLabel(e) {
  return `${e.machine ? e.machine : 'マシン未指定'}・${unitLabel(e)}`;
}
export const hasOpenReview = (e) => !!(e.review && e.review.length);
export const confirmedSets = (e) => (e.sets || []).filter(s => !s.q);
export function isComparable(e) {
  return e.status === 'done' && !hasOpenReview(e) && confirmedSets(e).length > 0;
}

function metricOf(kind, s) { return kind === 'weight' ? s.w : kind === 'sec' ? s.sec : s.reps; }

export function setCount(e, confirmedOnly = true) {
  return (confirmedOnly ? confirmedSets(e) : e.sets || []).reduce((a, s) => a + (s.n || 1), 0);
}

// 総負荷量 = 重量 × 回数 × セット数 の合計（?付きは除外）
export function volume(e) {
  const k = kindOf(e);
  let v = 0;
  for (const s of confirmedSets(e)) {
    const n = s.n || 1;
    if (k === 'weight') v += s.w * s.reps * n;
    else if (k === 'sec') v += s.sec * n;
    else v += s.reps * n;
  }
  return round(v, 2);
}
export function volumeLabel(e) {
  const k = kindOf(e);
  if (k === 'weight') return `${fmtNum(volume(e), 1)}${e.unit}`;
  if (k === 'sec') return `合計${fmtNum(volume(e), 0)}秒`;
  return `合計${fmtNum(volume(e), 0)}回`;
}

// 1セットずつに展開（左右共通は左右それぞれに入れる）
function bySide(sets) {
  const sided = sets.some(s => s.side === 'R' || s.side === 'L');
  const out = new Map();
  const add = (k, s) => { if (!out.has(k)) out.set(k, []); out.get(k).push(s); };
  for (const s of sets) {
    const n = s.n || 1;
    for (let i = 0; i < n; i++) {
      if (!sided) add('', s);
      else if (s.side === 'R') add('R', s);
      else if (s.side === 'L') add('L', s);
      else { add('R', s); add('L', s); }
    }
  }
  return out;
}
const SIDE_LABEL = { '': '', R: '右', L: '左' };

export function fmtSet(s, unit) {
  const side = s.side === 'R' ? '右' : s.side === 'L' ? '左' : s.side === 'LR' ? '左右' : '';
  let body;
  if (s.w != null) body = `${fmtNum(s.w, 2)}${unit || ''}${s.orig?.unit === 'lb' ? `(${fmtNum(s.orig.w, 1)}lb)` : ''}${s.q ? '(?)' : ''} × ${s.reps}回`;
  else if (s.sec != null) body = `${s.sec}秒`;
  else body = `${s.reps}回`;
  const n = (s.n || 1) > 1 ? ` × ${s.n}` : '';
  return `${side}${body}${n}`;
}
export function fmtSets(e) {
  return (e.sets || []).map(s => fmtSet(s, e.unit)).join('、');
}

/**
 * 前回比較。prev/cur は同じグループのエントリ。?付きセットは除外。
 * 戻り値 { same, weight:[], reps:[], sets:[], other:[] }
 */
export function compareEntries(prev, cur) {
  const kind = kindOf(cur);
  const u = kind === 'weight' ? cur.unit : kind === 'sec' ? '秒' : '回';
  const P = bySide(confirmedSets(prev)), C = bySide(confirmedSets(cur));
  const sides = [...new Set([...P.keys(), ...C.keys()])];
  const res = { same: true, weight: [], reps: [], sets: [], other: [] };
  for (const side of sides) {
    const ps = P.get(side) || [], cs = C.get(side) || [];
    const sig = (arr) => arr.map(s => `${s.w ?? ''}/${s.reps ?? ''}/${s.sec ?? ''}`).sort().join(',');
    if (sig(ps) === sig(cs)) continue;
    res.same = false;
    const pre = SIDE_LABEL[side] ? SIDE_LABEL[side] + '：' : '';
    if (kind === 'weight') {
      const maxP = Math.max(...ps.map(s => s.w), -Infinity), maxC = Math.max(...cs.map(s => s.w), -Infinity);
      if (maxP !== maxC && ps.length && cs.length) {
        const d = round(maxC - maxP, 2);
        res.weight.push(`${pre}最高重量 ${fmtNum(maxP, 2)}→${fmtNum(maxC, 2)}${u}（${d > 0 ? '+' : ''}${fmtNum(d, 2)}）`);
      }
      const ws = [...new Set([...ps, ...cs].map(s => s.w))].sort((a, b) => b - a);
      for (const w of ws) {
        const pw = ps.filter(s => s.w === w), cw = cs.filter(s => s.w === w);
        if (pw.length && cw.length) {
          const pr = Math.max(...pw.map(s => s.reps)), cr = Math.max(...cw.map(s => s.reps));
          if (pr !== cr) res.reps.push(`${pre}${fmtNum(w, 2)}${u}：最多回数 ${pr}→${cr}回（${cr - pr > 0 ? '+' : ''}${cr - pr}）`);
          else {
            const pt = pw.reduce((a, s) => a + s.reps, 0), ct = cw.reduce((a, s) => a + s.reps, 0);
            if (pw.length === cw.length && pt !== ct) res.reps.push(`${pre}${fmtNum(w, 2)}${u}：合計回数 ${pt}→${ct}回`);
          }
          if (pw.length !== cw.length) res.sets.push(`${pre}${fmtNum(w, 2)}${u}：${pw.length}→${cw.length}セット`);
        } else if (cw.length) res.weight.push(`${pre}${fmtNum(w, 2)}${u} が新しく加わった（${cw.length}セット）`);
        else res.weight.push(`${pre}${fmtNum(w, 2)}${u} は今回なし`);
      }
    } else {
      const key = kind === 'sec' ? 'sec' : 'reps';
      const mp = Math.max(...ps.map(s => s[key]), -Infinity), mc = Math.max(...cs.map(s => s[key]), -Infinity);
      if (mp !== mc && ps.length && cs.length) res.reps.push(`${pre}最高 ${mp}→${mc}${u}`);
      const tp = ps.reduce((a, s) => a + s[key], 0), tc = cs.reduce((a, s) => a + s[key], 0);
      if (tp !== tc) res.reps.push(`${pre}合計 ${tp}→${tc}${u}`);
    }
    if (ps.length !== cs.length) res.sets.push(`${pre}セット数 ${ps.length}→${cs.length}`);
  }
  if (!res.same) {
    const vp = volume(prev), vc = volume(cur);
    if (vp !== vc && kind === 'weight') res.other.push(`総負荷量 ${fmtNum(vp, 1)}→${fmtNum(vc, 1)}${u}`);
  }
  return res;
}

// 全エントリをグループ別に整理し、各エントリの前回・自己ベスト判定を付ける
export function analyzeGroups(workouts) {
  const groups = new Map();
  for (const e of workouts) {
    const k = groupKey(e);
    if (!groups.has(k)) groups.set(k, { key: k, exercise: e.exercise, machine: e.machine || '', unit: e.unit, kind: kindOf(e), label: groupLabel(e), part: e.part, entries: [] });
    groups.get(k).entries.push(e);
  }
  const info = new Map(); // entryId -> { prev, cmp, pbWeight, pbReps:[] }
  for (const g of groups.values()) {
    g.entries.sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt || 0) - (b.createdAt || 0));
    let prev = null, maxW = -Infinity;
    const bestReps = new Map(); // side|w -> reps
    const bestByW = new Map();  // w -> {reps, date}
    let best = null;
    for (const e of g.entries) {
      const inf = { prev: null, cmp: null, pbWeight: false, pbReps: [] };
      info.set(e.id, inf);
      if (!isComparable(e)) continue;
      if (prev) { inf.prev = prev; inf.cmp = compareEntries(prev, e); }
      const cs = confirmedSets(e);
      const metric = (s) => metricOf(g.kind, s);
      const top = Math.max(...cs.map(metric));
      if (prev && top > maxW) inf.pbWeight = true;
      if (top > maxW) maxW = top;
      for (const s of cs) {
        const w = g.kind === 'weight' ? s.w : 0;
        const val = g.kind === 'sec' ? s.sec : s.reps;
        const k = `${s.side === 'R' || s.side === 'L' ? s.side : ''}|${w}`;
        if (bestReps.has(k) && val > bestReps.get(k) && g.kind === 'weight') {
          if (!inf.pbReps.some(x => x.w === w && x.side === s.side)) inf.pbReps.push({ w, reps: val, side: s.side, before: bestReps.get(k) });
        }
        if (!bestReps.has(k) || val > bestReps.get(k)) bestReps.set(k, val);
        const bw = bestByW.get(w);
        if (!bw || val > bw.reps) bestByW.set(w, { w, reps: val, date: e.date });
      }
      if (!best || top > best.value || (top === best.value && g.kind === 'weight' && Math.max(...cs.filter(s => s.w === top).map(s => s.reps)) > best.reps)) {
        best = { value: top, reps: g.kind === 'weight' ? Math.max(...cs.filter(s => s.w === top).map(s => s.reps)) : null, date: e.date };
      }
      prev = e;
    }
    g.best = best;
    g.bestByWeight = [...bestByW.values()].sort((a, b) => b.w - a.w);
    g.comparable = g.entries.filter(isComparable);
    g.last = g.entries[g.entries.length - 1];
    g.lastDate = g.last?.date;
  }
  return { groups, info };
}

// 次に記録するときの「前回」（日付より前の最新の比較可能エントリ）
export function previousFor(workouts, { exercise, machine = '', unit = null, kind = null }, beforeDate, excludeId) {
  const list = workouts.filter(e => e.exercise === exercise && (e.machine || '') === (machine || '') && e.id !== excludeId && e.date < beforeDate);
  const match = list.filter(e => {
    if (unit) return e.unit === unit;
    if (kind) return kindOf(e) === kind;
    return true;
  });
  match.sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));
  return match.find(isComparable) || null;
}

// ---------- 体重 ----------
export function weightPoints(days) {
  return days.filter(d => d.weight != null).map(d => ({ date: d.date, w: d.weight })).sort((a, b) => a.date.localeCompare(b.date));
}
// 計測がある日の値だけで計算した7日移動平均（その日を含む直近7日）
export function movingAverage(points, window = 7) {
  return points.map(p => {
    const n0 = dateNum(p.date) - (window - 1);
    const win = points.filter(q => dateNum(q.date) >= n0 && q.date <= p.date);
    return { date: p.date, avg: round(win.reduce((a, q) => a + q.w, 0) / win.length, 2), n: win.length };
  });
}
export function periodCompare(points, today, days = 7, minCount = 2) {
  const t = dateNum(today);
  const inRange = (a, b) => points.filter(p => { const n = dateNum(p.date); return n >= a && n <= b; });
  const cur = inRange(t - days + 1, t), prev = inRange(t - 2 * days + 1, t - days);
  const avg = (arr) => arr.length ? round(arr.reduce((a, p) => a + p.w, 0) / arr.length, 2) : null;
  const r = {
    days, cur: { avg: avg(cur), n: cur.length, from: addDays(today, -days + 1), to: today },
    prev: { avg: avg(prev), n: prev.length, from: addDays(today, -2 * days + 1), to: addDays(today, -days) },
  };
  r.insufficient = cur.length < minCount || prev.length < minCount;
  r.diff = r.insufficient ? null : round(r.cur.avg - r.prev.avg, 2);
  return r;
}

// ---------- 食事 ----------
/**
 * 数字が分かっている項目だけを合計。不明があれば partial=true（「記録済み分の合計」）。
 */
export function nutrition(day, checklist) {
  const res = { protein: 0, kcal: 0, fat: 0, carb: 0, proteinKnown: 0, kcalKnown: 0, fatKnown: 0, carbKnown: 0, proteinPartial: false, kcalPartial: false, fatPartial: false, carbPartial: false, items: [], dup: [], any: false };
  if (!day) return res;
  const checks = day.checks || {};
  let proteinChecked = false;
  for (const it of checklist) {
    if (!checks[it.id]) continue;
    res.any = true;
    if (/プロテイン/.test(it.label)) proteinChecked = true;
    res.items.push({ src: 'check', label: it.label, protein: it.protein, kcal: it.kcal, fat: it.fat ?? null, carb: it.carb ?? null });
  }
  for (const [slot, m] of Object.entries(day.meals || {})) {
    if (!m) continue;
    const has = (m.text && m.text.trim()) || m.protein != null || m.kcal != null || m.items?.length;
    if (!has) continue;
    res.any = true;
    if (m.exclude) { res.items.push({ src: 'meal', slot, label: m.text || '', protein: m.protein, kcal: m.kcal, excluded: true }); continue; }
    res.items.push({ src: 'meal', slot, label: m.text || '', protein: m.protein, kcal: m.kcal, fat: m.fat ?? null, carb: m.carb ?? null });
    if (m.partial) { res.fatPartial = true; res.carbPartial = true; res.kcalPartial = true; }
    if (proteinChecked && !m.dupOk && /プロテイン|ホエイ|whey/i.test(m.text || '')) res.dup.push({ slot, text: m.text });
  }
  for (const it of res.items) {
    if (it.excluded) continue;
    if (it.protein == null) res.proteinPartial = true; else { res.protein += it.protein; res.proteinKnown++; }
    if (it.kcal == null) res.kcalPartial = true; else { res.kcal += it.kcal; res.kcalKnown++; }
    if (it.fat == null) res.fatPartial = true; else { res.fat += it.fat; res.fatKnown++; }
    if (it.carb == null) res.carbPartial = true; else { res.carb += it.carb; res.carbKnown++; }
  }
  res.fat = round(res.fat, 1);
  res.carb = round(res.carb, 1);
  res.protein = round(res.protein, 1);
  res.kcal = round(res.kcal, 0);
  return res;
}

// ---------- 次の目標（自動で少しずつ伸ばす） ----------
const mode = (arr) => { const m = new Map(); for (const v of arr) m.set(v, (m.get(v) || 0) + 1); let best = null, bc = -1; for (const [v, c] of m) if (c > bc || (c === bc && v > best)) { best = v; bc = c; } return best; };
const roundW = (w, unit) => unit === 'lb' ? Math.round(w) : Math.round(w * 2) / 2;

// 同じ重量・同じ左右のセットをまとめ直す
function compact(sets) {
  const out = [];
  for (const s of sets) {
    const last = out[out.length - 1];
    if (last && last.w === s.w && last.reps === s.reps && last.sec === s.sec && (last.side || null) === (s.side || null)) last.n += s.n || 1;
    else out.push({ ...s, n: s.n || 1, q: !!s.q });
  }
  return out;
}

/**
 * 前回の内容から「前回より少し多い」目標を作る。
 * 重量種目：トップ重量の全セットが目標回数に届いたら、次の重量を1セット追加。
 *          届いていなければ、セット数が少ない（3未満）ときはトップ重量のセットを1つ増やし、そうでなければ各セット+1回。
 * 次の重量は、過去に使ったより重い重量があればそれ、なければ過去の重量の刻み幅（中央値）を足す。
 * 目標回数は、この種目で一番多くやっている回数（例：10回、12回）。
 */
export function progressTarget(g, beforeDate) {
  const hist = g.comparable.filter(e => !beforeDate || e.date < beforeDate);
  let last = hist.at(-1);
  const latestDone = g.entries.filter(e => e.status === 'done' && e.sets?.length && (!beforeDate || e.date < beforeDate)).at(-1);
  // 最新の記録が「?」付きだけなら、古い確定記録ではなく最新の内容をそのまま目標にする
  if (last && latestDone && latestDone.date > last.date && !confirmedSets(latestDone).length) last = null;
  if (!last) {
    // 確定した記録がない（?付きだけ等）→ 直近の記録をそのまま
    const any = g.entries.filter(e => e.status === 'done' && e.sets?.length && (!beforeDate || e.date < beforeDate)).at(-1);
    if (!any) return null;
    return { source: 'repeat', sets: any.sets.map(s => ({ ...s })), unit: any.unit, last: any, reason: '確定した重量の記録がないため、前回と同じ内容です（?を外すと自動で伸ばします）', nextNote: any.nextNote || '' };
  }
  const cs = confirmedSets(last).map(s => ({ ...s, q: false }));
  const base = { last, unit: last.unit, nextNote: last.nextNote || '', source: 'auto' };
  if (g.kind === 'sec') {
    const sets = compact(cs.map(s => ({ ...s, sec: s.sec + 5 })));
    return { ...base, sets, reason: `前回 ${last.date.slice(5).replace('-', '/')} より各セット+5秒` };
  }
  if (g.kind === 'reps') {
    const flat = cs.flatMap(s => Array.from({ length: s.n || 1 }, () => ({ ...s, n: 1 })));
    const min = Math.min(...flat.map(s => s.reps));
    const idx = flat.findIndex(s => s.reps === min);
    flat[idx] = { ...flat[idx], reps: min + 1 };
    return { ...base, sets: compact(flat), reason: `いちばん少なかったセット（${min}回）を+1回` };
  }
  const allSets = hist.slice(-12).flatMap(e => confirmedSets(e).flatMap(s => Array.from({ length: s.n || 1 }, () => s.reps)));
  const R = mode(allSets) || 10;
  const W = Math.max(...cs.map(s => s.w));
  const top = cs.filter(s => s.w === W && !s.side);
  const sided = cs.some(s => s.side === 'R' || s.side === 'L');
  const topCount = cs.filter(s => s.w === W).reduce((a, s) => a + (s.n || 1), 0);
  const topMinReps = Math.min(...cs.filter(s => s.w === W).map(s => s.reps));
  const u = last.unit;
  const fw = (w) => `${fmtNum(w, 2)}${u}`;
  const lbMachine = cs.length && cs.every(s => s.orig?.unit === 'lb');
  if (topMinReps >= R && !sided && lbMachine) {
    // DRAXなど lb 表記のマシン：lb の刻みで次の重さを決めて kg に換算
    const Wlb = Math.max(...cs.filter(s => s.w === W).map(s => s.orig.w));
    const usedLb = [...new Set(g.comparable.flatMap(e => confirmedSets(e).filter(s => s.orig?.unit === 'lb').map(s => s.orig.w)))].sort((a, b) => a - b);
    let nextLb = usedLb.find(w => w > Wlb);
    let how = '過去に使った重さ';
    if (nextLb == null) {
      const diffs = usedLb.slice(1).map((w, i) => w - usedLb[i]).filter(d => d > 0).sort((a, b) => a - b);
      const step = diffs.length ? diffs[Math.floor(diffs.length / 2)] : 5;
      nextLb = Math.round(Wlb + step);
      how = `これまでの刻み（約${step}lb）。マシンに無い重さなら一番近い重さで`;
    }
    const nextKg = Math.round(nextLb * 0.45359237 * 10) / 10;
    const sets = compact([...cs, { w: nextKg, reps: R, n: 1, side: null, q: false, orig: { w: nextLb, unit: 'lb' } }]);
    return { ...base, sets, reason: `前回 ${fw(W)}(${Wlb}lb) が全セット${R}回できたので、${fmtNum(nextKg, 1)}kg(${nextLb}lb) × ${R}回を1セット追加（${how}）` };
  }
  if (topMinReps >= R && !sided) {
    const used = [...new Set(g.comparable.flatMap(e => confirmedSets(e).map(s => s.w)))].sort((a, b) => a - b);
    let next = used.find(w => w > W);
    let how = '過去に使った重量';
    if (next == null) {
      const diffs = used.slice(1).map((w, i) => w - used[i]).filter(d => d > 0).sort((a, b) => a - b);
      const step = diffs.length ? diffs[Math.floor(diffs.length / 2)] : (u === 'lb' ? 5 : 2.5);
      next = roundW(W + Math.min(Math.max(step, u === 'lb' ? 2 : 1), W * 0.2 || step), u);
      how = `これまでの重量の刻み（約${fmtNum(step, 2)}${u}）`;
    }
    const sets = compact([...cs, { w: next, reps: R, n: 1, side: null, q: false }]);
    return { ...base, sets, reason: `前回 ${fw(W)} が全セット${R}回できたので、${fw(next)} × ${R}回を1セット追加（${how}）` };
  }
  if (topMinReps < 6) {
    // 回数が少なすぎる（筋肥大には6〜12回が目安）→ まず回数を増やす
    const sets = compact(cs.map(s => s.w === W && s.reps < 6 ? { ...s, reps: Math.min(R, s.reps + 2) } : s));
    return { ...base, sets, reason: `前回 ${fw(W)} が${topMinReps}回と少なめ。筋肉を大きくするには6〜12回が目安なので、まず回数を+2回` };
  }
  if (topCount < 3 && !sided) {
    const best = Math.max(...cs.filter(s => s.w === W).map(s => s.reps));
    const sets = compact([...cs, { w: W, reps: best, n: 1, side: null, q: false }]);
    return { ...base, sets, reason: `前回 ${fw(W)} は${topCount}セットだったので、${fw(W)} × ${best}回を1セット追加` };
  }
  const sets = compact(cs.map(s => s.w === W && s.reps < R ? { ...s, reps: s.reps + 1 } : s));
  return { ...base, sets, reason: `前回 ${fw(W)} が${R}回に届かなかったので、${fw(W)} のセットを各+1回（目標${R}回）` };
}

// 自分で設定した目標があれば、それ以降にその種目を記録するまではそちらを優先
export function targetFor(g, targets = {}, beforeDate) {
  const t = progressTarget(g, beforeDate);
  if (!t) return null;
  const custom = targets[g.key];
  if (custom && custom.setAt >= t.last.date) {
    return { ...t, source: 'custom', sets: custom.sets, unit: custom.unit ?? g.unit, text: custom.text, reason: '自分で設定した目標' };
  }
  return t;
}

// 重さの目安（並び順にだけ使う。lb は kg に直して比べる）
const heavy = (x) => { const e = x.t?.last || x.g.last; const w = Math.max(0, ...confirmedSets(e).map(s => s.w || 0)); return x.g.unit === 'lb' ? w * 0.4536 : w; };

/**
 * 部位ごとのメニュー。90日以内に記録がある種目を、やる順に並べる。
 * order: 自分で並べ替えた順（種目名の配列）。なければ重い種目から（多関節・高重量を先に）。
 */
export function targetsForPart(groups, part, targets, today, { recentDays = 90, order = [], hidden = [] } = {}) {
  const byEx = new Map();
  for (const g of groups.values()) {
    if ((g.part || 'その他') !== part || !g.entries.some(e => e.status === 'done' && e.sets?.length)) continue;
    const lastOf = (x) => (x.entries.filter(e => e.status === 'done' && e.sets?.length).at(-1) || {}).date || '';
    const cur = byEx.get(g.exercise);
    if (!cur || lastOf(g) > lastOf(cur) || (lastOf(g) === lastOf(cur) && g.comparable.length > cur.comparable.length)) byEx.set(g.exercise, g);
  }
  const cutoff = addDays(today, -recentDays);
  let list = [...byEx.values()].map(g => ({ g, t: targetFor(g, targets, today), done: g.entries.filter(e => e.date === today && e.status === 'done') }))
    .filter(x => x.t || x.done.length);
  const lastDate = (x) => x.t?.last?.date || x.done[0]?.date || '';
  list.sort((a, b) => {
    const ia = order.indexOf(a.g.exercise), ib = order.indexOf(b.g.exercise);
    if (ia >= 0 || ib >= 0) return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
    return heavy(b) - heavy(a) || lastDate(b).localeCompare(lastDate(a));
  });
  const isRecent = (x) => x.done.length || lastDate(x) >= cutoff;
  return {
    recent: list.filter(x => isRecent(x) && !hidden.includes(x.g.exercise)),
    old: list.filter(x => !isRecent(x) && !hidden.includes(x.g.exercise)),
    hidden: list.filter(x => hidden.includes(x.g.exercise)),
  };
}

// 次に鍛える部位の候補：45日以内に鍛えた部位のうち、今日以外で最後に鍛えてから一番日が空いているもの
export function suggestPart(groups, today, parts) {
  const last = new Map();
  for (const g of groups.values()) {
    for (const e of g.comparable) {
      if (e.date >= today) continue;
      const p = g.part || 'その他';
      if (!last.has(p) || e.date > last.get(p)) last.set(p, e.date);
    }
  }
  const cutoff = addDays(today, -45);
  const cands = parts.filter(p => last.has(p) && last.get(p) >= cutoff);
  if (!cands.length) return { part: parts[0], last: null };
  const p = cands.sort((a, b) => last.get(a).localeCompare(last.get(b)) || parts.indexOf(a) - parts.indexOf(b))[0];
  return { part: p, last: last.get(p) };
}
