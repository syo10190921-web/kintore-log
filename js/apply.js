// 読み取り結果 → 保存。貼り付け（プレビュー付き）と初期ログ取り込みの両方で使う。
import { parseLog, KNOWN_PARTS, MEAL_SLOTS, parseCardio } from './parser.js';
import { SEED_LOG } from './seed-log.js';
import { uid, fmtNum } from './util.js';
import { fmtSets, groupKey, kindOf } from './stats.js';

export function partResolver(store) {
  const map = { ...KNOWN_PARTS };
  for (const e of store.workouts.values()) if (e.part && e.part !== 'その他') map[e.exercise] = e.part;
  return (name) => map[name];
}

export function workoutFromRecord(r, id, source) {
  return {
    id, date: r.date, exercise: r.exercise, part: r.part || 'その他', machine: r.machine || '', unit: r.unit ?? null,
    sets: r.sets.map(s => ({ ...s })), pending: r.pending || [], status: r.status || 'done',
    memo: r.memo || '', form: r.form || '', hard: r.hard || '', backPain: r.backPain || '', nextNote: r.nextNote || '',
    raw: r.raw || '', review: r.review ? [...r.review] : null, source,
  };
}
export function cardioFromRecord(r, id, source) {
  return { id, date: r.date, kind: r.kind, incline: r.incline, speed: r.speed, speedRange: r.speedRange || null, sec: r.sec, kcal: r.kcal ?? null, memo: '', raw: r.raw, review: r.review ? [...r.review] : null, source };
}

const sameSets = (a, b) => JSON.stringify(a.map(s => [s.w, s.reps, s.sec, s.n || 1, s.side || null, !!s.q])) === JSON.stringify(b.map(s => [s.w, s.reps, s.sec, s.n || 1, s.side || null, !!s.q]));

/**
 * 貼り付け用：読み取り → 保存計画（既存データとの衝突を検出）
 */
export function buildPlan(store, text, { today, defaultDate }) {
  const { records } = parseLog(text, { today, defaultDate, checklist: store.settings.checklist, partOf: partResolver(store) });
  const items = [];
  const meals = new Map(); // date|slot -> agg
  for (const r of records) {
    const day = r.date ? store.day(r.date) : null;
    switch (r.type) {
      case 'weight': case 'bodyFat': case 'muscleMass': case 'steps': {
        const label = { weight: '体重', bodyFat: '体脂肪率', muscleMass: '筋肉量', steps: '歩数' }[r.type];
        const unit = { weight: 'kg', bodyFat: '%', muscleMass: 'kg', steps: '歩' }[r.type];
        const cur = day?.[r.type];
        const it = { kind: r.type, date: r.date, rec: r, label, text: `${fmtNum(r.value, 2)}${unit}`, include: true };
        if (cur != null && cur !== r.value) { it.conflict = `保存済み：${fmtNum(cur, 2)}${unit}`; it.mode = 'keep'; }
        else if (cur === r.value) { it.same = true; it.include = false; }
        items.push(it); break;
      }
      case 'check': {
        if (!r.value && !day?.checks?.[r.id]) break; // 「□ 未チェック」の行は何もしない
        const item = store.settings.checklist.find(c => c.id === r.id);
        items.push({ kind: 'check', date: r.date, rec: r, label: '食事チェック', text: `${r.value ? '✓' : '×'} ${item?.label || r.id}${item?.protein ? `（たんぱく質${item.protein}g）` : ''}`, include: true, same: !!(day?.checks?.[r.id]) === r.value && day?.checks?.[r.id] != null });
        break;
      }
      case 'meal': {
        const k = `${r.date}|${r.slot}`;
        if (!meals.has(k)) {
          const agg = { kind: 'meal', date: r.date, slot: r.slot, lines: [], protein: null, kcal: null, raws: [], include: true };
          meals.set(k, agg); items.push(agg);
        }
        const a = meals.get(k);
        a.lines.push(r.text); a.raws.push(r.raw);
        if (r.protein != null) a.protein = (a.protein || 0) + r.protein;
        if (r.kcal != null) a.kcal = (a.kcal || 0) + r.kcal;
        break;
      }
      case 'note': if (r.attachTo) break;
        items.push({ kind: 'note', date: r.date, rec: r, label: '備考', text: r.text, include: true }); break;
      case 'rest': items.push({ kind: 'rest', date: r.date, rec: r, label: '休養日', text: '休養日として記録', include: true }); break;
      case 'cardio': {
        const dup = store.cardioList().some(c => c.date === r.date && c.raw === r.raw);
        items.push({ kind: 'cardio', date: r.date, rec: r, label: '有酸素', text: r.raw, include: !dup, same: dup, review: r.review });
        break;
      }
      case 'workout': {
        const existing = store.workoutList().filter(e => e.date === r.date && e.exercise === r.exercise && (e.machine || '') === (r.machine || '') && groupKey(e) === groupKey(r));
        const it = { kind: 'workout', date: r.date, rec: r, label: r.exercise, text: r.sets.length ? fmtSets(r) : (r.memo || r.raw), include: true, review: r.review };
        if (existing.length) {
          if (existing.some(e => sameSets(e.sets, r.sets))) { it.same = true; it.include = false; }
          else { it.conflict = `保存済み：${existing.map(fmtSets).join(' / ')}`; it.mode = 'keep'; it.existingIds = existing.map(e => e.id); }
        }
        items.push(it); break;
      }
      case 'setting': {
        const cur = store.settings[r.key];
        const text = r.key === 'targetWeight' ? `目標体重 ${r.value}kg` : `休憩 ${Object.entries(r.value).map(([k, v]) => `${k}${v}秒`).join('・')}`;
        const same = JSON.stringify(cur) === JSON.stringify(r.key === 'restTimes' ? { ...cur, ...r.value } : r.value);
        items.push({ kind: 'setting', rec: r, label: '設定', text, include: !same, same });
        break;
      }
      case 'skipped': items.push({ kind: 'skipped', rec: r, label: '読み飛ばし', text: r.raw, reason: r.reason, include: false }); break;
      case 'unparsed': items.push({ kind: 'unparsed', rec: r, label: '読み取れない行', text: r.raw, reason: r.reason, include: false, toNote: false }); break;
    }
  }
  for (const it of items) if (it.kind === 'meal') {
    const day = store.day(it.date);
    const cur = day?.meals?.[it.slot];
    it.label = `${MEAL_SLOTS.find(s => s.id === it.slot)?.label || ''}食`;
    it.text = it.lines.join('、') + (it.protein != null ? `（たんぱく質${fmtNum(it.protein)}g）` : '') + (it.kcal != null ? `（${it.kcal}kcal）` : '');
    if (cur && (cur.text || cur.protein != null)) { it.conflict = `保存済み：${cur.text || ''}${cur.protein != null ? `（${cur.protein}g）` : ''}`; it.mode = 'keep'; }
  }
  // 重複集計の注意（チェックリストのプロテイン × 食事欄のプロテイン）
  const warnings = [];
  const dates = [...new Set(items.filter(i => i.date).map(i => i.date))];
  for (const d of dates) {
    const protChecked = items.some(i => i.kind === 'check' && i.date === d && i.rec.value && /protein/.test(i.rec.id)) || Object.entries(store.day(d)?.checks || {}).some(([k, v]) => v && /protein/.test(k));
    const mealProt = items.filter(i => i.kind === 'meal' && i.date === d && /プロテイン|ホエイ/i.test(i.lines.join('')));
    if (protChecked && mealProt.length) warnings.push({ date: d, text: `${d} 食事欄にもプロテインがあります。チェックリストと同じものなら、保存後に食事欄の値を集計から除外してください。` });
  }
  return { items, warnings, dates };
}

export async function commitPlan(store, plan) {
  const days = new Map();
  const prevDays = [];
  const getDay = (date) => { if (!days.has(date)) { const cur = store.day(date); prevDays.push({ date, prev: cur ? structuredClone(cur) : null }); days.set(date, store.ensureDay(date)); } return days.get(date); };
  const newWorkouts = [], newCardio = [], removeIds = [];
  let count = 0;
  for (const it of plan.items) {
    if (it.kind === 'unparsed' && it.toNote && plan.noteDate) {
      const d = getDay(plan.noteDate); d.notes = [d.notes, it.text].filter(Boolean).join('\n'); count++; continue;
    }
    if (!it.include) continue;
    if (it.conflict && it.mode === 'keep') continue;
    const r = it.rec;
    switch (it.kind) {
      case 'weight': case 'bodyFat': case 'muscleMass': case 'steps': {
        const d = getDay(it.date); d[it.kind] = r.value;
        if (it.kind === 'weight' && r.note) d.weightNote = r.note;
        count++; break;
      }
      case 'check': { const d = getDay(it.date); d.checks = { ...(d.checks || {}), [r.id]: r.value }; count++; break; }
      case 'meal': {
        const d = getDay(it.date); d.meals ||= {};
        const cur = d.meals[it.slot] || {};
        const text = it.lines.join('、');
        if (it.conflict && it.mode === 'append') {
          d.meals[it.slot] = { ...cur, text: [cur.text, text].filter(Boolean).join('、'), protein: cur.protein == null && it.protein == null ? null : (cur.protein || 0) + (it.protein || 0), kcal: cur.kcal == null && it.kcal == null ? null : (cur.kcal || 0) + (it.kcal || 0) };
        } else d.meals[it.slot] = { ...cur, text, protein: it.protein, kcal: it.kcal };
        count++; break;
      }
      case 'note': { const d = getDay(it.date); d.notes = [d.notes, r.text].filter(Boolean).join('\n'); count++; break; }
      case 'rest': { const d = getDay(it.date); d.rest = true; count++; break; }
      case 'cardio': newCardio.push(cardioFromRecord(r, uid('cd'), 'paste')); getDay(it.date); count++; break;
      case 'workout': {
        if (it.conflict && it.mode === 'replace') removeIds.push(...it.existingIds);
        { const w = workoutFromRecord(r, uid('wo'), 'paste'); newWorkouts.push(convertDraxSets(w) || w); }
        getDay(it.date); count++; break;
      }
      case 'setting': {
        if (r.key === 'restTimes') store.settings.restTimes = { ...store.settings.restTimes, ...r.value };
        else store.settings[r.key] = r.value;
        await store.saveSettings(); count++; break;
      }
    }
  }
  const removed = removeIds.map(id => store.workouts.get(id)).filter(Boolean).map(e => structuredClone(e));
  for (const id of removeIds) await store.deleteWorkout(id);
  if (days.size) await store.putDays([...days.values()]);
  if (newWorkouts.length) await store.putWorkouts(newWorkouts);
  if (newCardio.length) await store.putCardios(newCardio);
  store.emit();
  const undo = { days: prevDays, workoutIds: newWorkouts.map(e => e.id), cardioIds: newCardio.map(c => c.id), removed };
  return { count, workouts: newWorkouts.length, cardio: newCardio.length, dates: [...days.keys()], undo };
}

// 保存の取り消し（commitPlan の戻り値の undo を使う）
export async function undoCommit(store, undo) {
  for (const id of undo.workoutIds || []) await store.deleteWorkout(id);
  for (const id of undo.cardioIds || []) await store.deleteCardio(id);
  if (undo.removed?.length) await store.putWorkouts(undo.removed.map(e => structuredClone(e)));
  for (const { date, prev } of undo.days || []) {
    if (prev) await store.putDay(structuredClone(prev)); else await store.deleteDay(date);
  }
  for (const id of undo.photoIds || []) await store.deletePhoto(id);
  store.emit();
}

/**
 * 初期ログ取り込み。各レコードに決まったキーを付け、取り込み済みキーは二度と追加しない（再取り込みしても増えない）。
 */
export async function importSeed(store, text = SEED_LOG) {
  const { records } = parseLog(text, { defaultYear: 2026, checklist: store.settings.checklist, partOf: (n) => KNOWN_PARTS[n] });
  const report = { items: [], counts: { imported: 0, review: 0, skipped: 0 }, detail: {}, uncertainEntries: 0, added: 0, at: new Date().toISOString() };
  const add = (status, category, date, raw, reason) => { report.items.push({ status, category, date: date || '', raw, reason: reason || '' }); report.counts[status]++; report.detail[category] = report.detail[category] || { imported: 0, review: 0, skipped: 0 }; report.detail[category][status]++; };
  const days = new Map();
  const getDay = (date) => { if (!days.has(date)) days.set(date, store.ensureDay(date)); return days.get(date); };
  const newW = [], newC = [];
  const seen = new Map();
  const keyN = (base) => { const n = (seen.get(base) || 0) + 1; seen.set(base, n); return `${base}#${n}`; };
  const headerChecks = [];
  for (const r of records) {
    switch (r.type) {
      case 'weight': {
        if (r.via === 'list') {
          const key = `seed:weight:${r.date}`;
          if (!store.applied.has(key)) { const d = getDay(r.date); d.weight = r.value; if (r.note) d.weightNote = r.note; store.applied.add(key); report.added++; }
          add('imported', '体重', r.date, r.raw);
        } else {
          const key = `seed:proposal:weight:${r.date}`;
          if (!store.applied.has(key)) { store.proposals.push({ id: key, type: 'weight', date: r.date, value: r.value, note: r.note || '', raw: r.raw, reason: '体重一覧（27件）に無い日付の計測値です。この日の体重として取り込むか確認してください。', status: 'open' }); store.applied.add(key); }
          add('review', '体重', r.date, r.raw, '体重一覧に無い値（11/20の記録欄）');
        }
        break;
      }
      case 'check': headerChecks.push(r); break;
      case 'setting': {
        const key = `seed:setting:${r.key}`;
        if (!store.applied.has(key)) {
          if (r.key === 'restTimes') store.settings.restTimes = { ...store.settings.restTimes, ...r.value };
          else store.settings[r.key] = r.value;
          store.applied.add(key); report.added++;
        }
        add('imported', '設定', '', r.raw, r.key === 'targetWeight' ? '目標体重' : '休憩時間');
        break;
      }
      case 'cardio': {
        const key = keyN(`seed:cardio:${r.date}`);
        if (!store.applied.has(key)) {
          if (!store.cardioList().some(c => c.date === r.date && c.raw === r.raw)) { newC.push(cardioFromRecord(r, key, 'seed')); report.added++; }
          store.applied.add(key);
        }
        add(r.review ? 'review' : 'imported', '有酸素', r.date, r.raw, r.review?.join(' / '));
        break;
      }
      case 'workout': {
        const key = keyN(`seed:wo:${r.date}:${r.exercise}:${r.unit || kindOf(r)}`);
        if (!store.applied.has(key)) {
          // 貼り付けやスクショですでに記録してある同じ日・同じ種目（同じマシン・単位）があれば追加しない
          const dup = store.workoutList().some(e => e.date === r.date && e.exercise === r.exercise && groupKey(e) === groupKey(r));
          if (dup) report.skippedExisting = (report.skippedExisting || 0) + 1;
          else { newW.push(workoutFromRecord(r, key, 'seed')); report.added++; }
          store.applied.add(key);
        }
        if (r.sets.some(s => s.q)) report.uncertainEntries++;
        const cat = r.status === 'done' ? '筋トレ' : '休養・中止';
        add(r.review ? 'review' : 'imported', cat, r.date, `【${r.exercise}】${r.raw}`, r.review?.join(' / '));
        break;
      }
      case 'note': add('imported', '次回へのメモ', r.date, `【${r.exercise}】${r.raw}`, `${r.date}の記録に付けました`); break;
      case 'skipped': add('skipped', '未記入・画像参照', '', r.raw, r.reason); break;
      case 'unparsed': add('skipped', '読み取れない行', r.date, r.raw, r.reason); break;
      case 'meal': case 'steps': case 'bodyFat': case 'muscleMass': case 'rest':
        add('skipped', '記録欄', r.date, r.raw, '初期取り込みの対象外'); break;
    }
  }
  if (headerChecks.length) {
    const date = headerChecks[0].date;
    const key = `seed:proposal:checks:${date}`;
    if (!store.applied.has(key)) {
      store.proposals.push({ id: key, type: 'checks', date, checks: Object.fromEntries(headerChecks.map(c => [c.id, c.value])), raw: headerChecks.map(c => c.raw).join('\n'), reason: '11/20の記録欄にある食事リストです。毎日のチェックリストとして登録しました。11/20に実際に全部とったかは不明なため、記録として取り込むか確認してください。', status: 'open' });
      store.applied.add(key);
    }
    add('review', '食事チェック', date, headerChecks.map(c => c.raw.trim()).join(' '), 'チェックリストのひな形か、11/20の実績か不明');
  }
  if (days.size) await store.putDays([...days.values()]);
  if (newW.length) await store.putWorkouts(newW);
  if (newC.length) await store.putCardios(newC);
  await store.saveSettings();
  await store.saveApplied();
  await store.saveProposals();
  report.totalWorkouts = records.filter(r => r.type === 'workout').length;
  await store.saveImportReport(report);
  store.emit();
  return report;
}

export async function resolveProposal(store, id, accept) {
  const p = store.proposals.find(x => x.id === id);
  if (!p) return;
  if (accept) {
    const d = store.ensureDay(p.date);
    if (p.type === 'weight') { d.weight = p.value; if (p.note) d.weightNote = p.note; }
    if (p.type === 'checks') d.checks = { ...(d.checks || {}), ...p.checks };
    await store.putDay(d);
  }
  p.status = accept ? 'accepted' : 'dismissed';
  await store.saveProposals();
  store.emit();
}

// 要確認の一覧（未解決のみ）
export function openReviews(store) {
  const out = [];
  for (const e of store.workoutList()) if (e.review?.length) out.push({ type: 'workout', id: e.id, date: e.date, title: e.exercise, raw: e.raw, reasons: e.review });
  for (const c of store.cardioList()) if (c.review?.length) out.push({ type: 'cardio', id: c.id, date: c.date, title: '有酸素', raw: c.raw, reasons: c.review });
  for (const p of store.proposals) if (p.status === 'open') out.push({ type: 'proposal', id: p.id, date: p.date, title: p.type === 'weight' ? '体重' : '食事チェック', raw: p.raw, reasons: [p.reason] });
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

// 「kg（?）」の記録は DRAX のマシンの lb 表記だった → lb を kg に換算し、「?」を外して比較対象にする。
// 元の値は sets[].orig に残す。全セットが該当する記録はマシン名を「DRAX」にする（ほかのマシンの記録とは分けて比較）。
export const LB_TO_KG = 0.45359237;
export function convertDraxSets(e) {
  if (!(e.sets || []).some(s => s.q) || e.unit !== 'kg') return null;
  const all = e.sets.every(s => s.q);
  const sets = e.sets.map(s => s.q ? { ...s, w: Math.round(s.w * LB_TO_KG * 10) / 10, q: false, orig: { w: s.w, unit: 'lb' } } : s);
  const note = `重量はDRAXのlb表記（${[...new Set(e.sets.filter(s => s.q).map(s => s.w))].join('・')}lb）をkgに換算`;
  return { ...e, sets, machine: all ? 'DRAX' : e.machine, memo: [e.memo, note].filter(Boolean).join(' / ') };
}
export async function convertDraxAll(store) {
  const changed = [];
  for (const e of store.workoutList()) { const n = convertDraxSets(e); if (n) changed.push(n); }
  if (changed.length) await store.putWorkouts(changed);
  return changed.length;
}

// 有酸素の速度「8:00」「10:00」＝時速8・10（「6:00〜10:00」は6〜10で変化）として読み直し、速度の要確認を外す。
// 速度以外（時間の書き方など）の要確認は残す。
export async function fixCardioSpeeds(store) {
  const changed = [];
  for (const c of store.cardioList()) {
    if (!c.review?.some(x => x.startsWith('速度'))) continue;
    const content = String(c.raw || '').normalize('NFKC').replace(/^.*?\d{1,2}\/\d{1,2}\s*:/, '');
    const r = parseCardio(content);
    const rest = c.review.filter(x => !x.startsWith('速度'));
    changed.push({ ...c, speed: c.speed ?? r.speed, speedRange: c.speedRange ?? r.speedRange ?? null, review: rest.length ? rest : null });
  }
  if (changed.length) await store.putCardios(changed);
  return changed.length;
}
