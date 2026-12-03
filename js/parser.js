// 筋トレメモ / 過去ログの読み取り
// 推測で確定しない方針：曖昧な値は review（要確認）として理由付きで返す。
import { ymd, dateNum } from './util.js';

export const PARTS = ['胸', '背中', '肩', '二頭', '三頭', '腹筋', '脚', '体幹', 'その他'];
const PART_HEADERS = new Set(['胸', '背中', '肩', '二頭', '三頭', '腹筋', '脚', '体幹', '腕', 'お尻', '尻', '下半身', '上半身']);

export const DEFAULT_CHECKLIST = [
  { id: 'protein1', label: 'プロテイン1杯', protein: 21.8, kcal: null },
  { id: 'creatine', label: 'クレアチン', protein: 0, kcal: 0 },
  { id: 'nuts', label: 'ナッツ10粒以上', protein: null, kcal: null },
  { id: 'yogurt', label: 'はちみつヨーグルト', protein: 5.3, kcal: null },
  { id: 'miso', label: '味噌汁', protein: null, kcal: null },
  { id: 'natto', label: '納豆', protein: null, kcal: null },
  { id: 'broccoli', label: 'ブロッコリー', protein: null, kcal: null },
  { id: 'protein2', label: 'プロテイン1杯', protein: 18, kcal: null },
  { id: 'blueberry', label: 'ブルーベリー（50g）', protein: 0.3, kcal: 24, fat: 0.1, carb: 6.4 },
  { id: 'egg1', label: 'たまご1個', protein: 6.1, kcal: 71, fat: 5.1, carb: 0.2 },
  { id: 'egg2', label: 'たまご1個', protein: 6.1, kcal: 71, fat: 5.1, carb: 0.2 },
];

export const MEAL_SLOTS = [
  { id: 'breakfast', label: '朝' }, { id: 'lunch', label: '昼' },
  { id: 'dinner', label: '夜' }, { id: 'snack', label: '間食' },
];

export function norm(s) {
  return String(s ?? '').normalize('NFKC')
    .replace(/[〜～]/g, '~').replace(/[✕✖]/g, '×')
    .replace(/タンパク質|蛋白質/g, 'たんぱく質')
    .replace(/[ 　]/g, ' ');
}

// ---------- セット表記 ----------
const X = '\\s*[×xX*]\\s*';
const NUM = '(\\d+(?:\\.\\d+)?)';
const UNIT = '(kg|lbs?|g|キロ|ポンド)';
const RE_WEIGHT = new RegExp(`^(.*?)${NUM}\\s*${UNIT}\\s*(?:\\(([^)]*)\\))?${X}(\\d+)\\s*(?:回|reps?)?(?:(${X})(\\d+)?\\s*(?:セット|sets?)?)?(.*)$`, 'i');
const RE_WEIGHT2 = new RegExp(`^(.*?)${NUM}\\s*${UNIT}\\s*(?:\\(([^)]*)\\))?\\s+(\\d+)\\s*回(?:\\s*(\\d+)\\s*(?:セット|sets?))?(.*)$`, 'i');
const RE_SEC = new RegExp(`^(.*?)(\\d+)\\s*秒(?:${X}(\\d+)\\s*(?:セット|sets?)?)?(.*)$`);
const RE_REPS = new RegExp(`^(.*?)(\\d+)\\s*回(?:${X}(\\d+)\\s*(?:セット|sets?)?)?(.*)$`);

function unitOf(u) {
  u = u.toLowerCase();
  if (u === 'kg' || u === 'キロ') return 'kg';
  if (u.startsWith('lb') || u === 'ポンド') return 'lb';
  return 'g';
}

function splitTop(s) { // 括弧の外側の「、」「,」で分割
  const out = []; let depth = 0, cur = '';
  for (const ch of s) {
    if (ch === '(') depth++;
    if (ch === ')') depth = Math.max(0, depth - 1);
    if ((ch === '、' || ch === ',') && depth === 0) { out.push(cur); cur = ''; continue; }
    cur += ch;
  }
  out.push(cur);
  return out.map(t => t.trim()).filter(Boolean);
}

function cleanNote(t) {
  t = (t || '').trim().replace(/^[→:\-・\s]+/, '').trim();
  const m = t.match(/^\((.*)\)$/);
  if (m) t = m[1].trim();
  return t;
}

function splitPrefix(pre) {
  let p = (pre || '').replace(/^[\s:・●■◆▼*\-]+/, '').replace(/[\s:]+$/, '');
  let side = null;
  const m = p.match(/(左右|両側|両手|右|左)$/);
  if (m) { side = m[1] === '右' ? 'R' : m[1] === '左' ? 'L' : 'LR'; p = p.slice(0, -m[1].length).trim(); }
  return { name: p.replace(/[:\s]+$/, ''), side };
}

// 1セグメント（例「55kg × 10回 × 3」）を読む
export function parseSegment(seg) {
  const s = norm(seg).trim();
  let m = s.match(RE_WEIGHT);
  if (m && !/\d/.test(m[1])) {
    const [, pre, w, u, paren, reps, xs, n, rest] = m;
    const { name, side } = splitPrefix(pre);
    const pn = (paren || '').trim();
    const q = /^\?+$/.test(pn);
    const set = { w: Number(w), unit: unitOf(u), reps: Number(reps), n: n ? Number(n) : 1, side, q };
    if (pn && !q) set.note = pn;
    const incomplete = !!xs && !n;
    return { ok: true, name, set, note: cleanNote(rest), incomplete };
  }
  m = s.match(RE_WEIGHT2);
  if (m && !/\d/.test(m[1])) {
    const [, pre, w, u, paren, reps, n, rest] = m;
    const { name, side } = splitPrefix(pre);
    const pn = (paren || '').trim();
    const q = /^\?+$/.test(pn);
    const set = { w: Number(w), unit: unitOf(u), reps: Number(reps), n: n ? Number(n) : 1, side, q };
    if (pn && !q) set.note = pn;
    return { ok: true, name, set, note: cleanNote(rest), incomplete: false };
  }
  m = s.match(RE_SEC);
  if (m && !/\d/.test(m[1])) {
    const [, pre, sec, n, rest] = m;
    const { name, side } = splitPrefix(pre);
    return { ok: true, name, set: { sec: Number(sec), n: n ? Number(n) : 1, side, q: false, unit: null }, note: cleanNote(rest) };
  }
  m = s.match(RE_REPS);
  if (m && !/\d/.test(m[1])) {
    const [, pre, reps, n, rest] = m;
    const { name, side } = splitPrefix(pre);
    return { ok: true, name, set: { reps: Number(reps), n: n ? Number(n) : 1, side, q: false, unit: null }, note: cleanNote(rest) };
  }
  return { ok: false };
}

// 1行分のセット列
export function parseSetLine(content) {
  const segs = splitTop(norm(content));
  const sets = [], notes = [], incomplete = [];
  let name = '', okCount = 0;
  segs.forEach((seg, i) => {
    const r = parseSegment(seg);
    if (!r.ok) { if (okCount > 0 || i > 0) notes.push(cleanNote(seg)); else notes.push(seg); return; }
    okCount++;
    if (i === 0 && r.name) name = r.name;
    else if (r.name) notes.push(r.name);
    if (r.incomplete) incomplete.push({ seg: seg.trim(), set: r.set });
    else sets.push(r.set);
    if (r.note) notes.push(r.note);
  });
  return { ok: okCount > 0, name, sets, notes: notes.filter(Boolean), incomplete };
}

export function deriveTags(memo) {
  const out = { form: '', hard: '', backPain: '', nextNote: '' };
  const parts = String(memo || '').split(/\s*\/\s*/).filter(Boolean);
  for (const p of parts) {
    if (/フォーム|崩れ|ブレ/.test(p)) out.form = out.form ? out.form + ' / ' + p : p;
    if (/きつ|キツ|無理|ギリ|限界|なんとか|ナントカ|重い/.test(p)) out.hard = 'きつい';
    if (/腰/.test(p)) out.backPain = out.backPain ? out.backPain + ' / ' + p : p;
    if (/来週|次回/.test(p)) out.nextNote = out.nextNote ? out.nextNote + ' / ' + p : p;
  }
  return out;
}

// ---------- 有酸素 ----------
function parseDuration(t, issues) {
  t = t.replace(/\s/g, '');
  let m;
  if ((m = t.match(/^(\d+)分(\d+)秒$/))) return Number(m[1]) * 60 + Number(m[2]);
  if ((m = t.match(/^(\d+)分$/))) return Number(m[1]) * 60;
  if ((m = t.match(/^(\d+):(\d{2})分?$/)) && Number(m[2]) < 60) return Number(m[1]) * 60 + Number(m[2]);
  if ((m = t.match(/^(\d+)秒$/))) return Number(m[1]);
  if ((m = t.match(/^(\d+)\.(\d+)分$/))) { issues.push(`時間「${t}」が「分.秒」か小数の分か不明`); return null; }
  if (/^分\d+秒$/.test(t)) { issues.push(`時間「${t}」の分が欠けている`); return null; }
  if (t) issues.push(`時間「${t}」を読み取れない`);
  return null;
}

export function parseCardio(content) {
  const c = norm(content);
  const issues = [];
  let kind = 'other';
  if (/階段/.test(c)) kind = 'stairs';
  else if (/傾斜|トレッドミル|ウォーキング|歩き|ラン|ジョグ|走/.test(c)) kind = 'treadmill';
  else if (/バイク/.test(c)) kind = 'bike';
  let incline = null, speed = null, speedRange = null, sec = null, m;
  if ((m = c.match(/傾斜\s*(\d+(?:\.\d+)?)/))) incline = Number(m[1]);
  if ((m = c.match(/速度\s*([\d.:~\-]+)/))) {
    const s = m[1];
    const v = (x) => Number(x.replace(/:00$/, ''));
    let r;
    if (/^\d+(\.\d+)?$/.test(s)) speed = Number(s);
    else if (/^\d+:00$/.test(s)) speed = v(s);            // 「8:00」は時速8（ユーザーの書き方）
    else if ((r = s.match(/^(\d+(?:\.\d+)?(?::00)?)[~\-](\d+(?:\.\d+)?(?::00)?)$/))) speedRange = [v(r[1]), v(r[2])]; // 「6:00〜10:00」は時速6〜10で変化
    else issues.push(`速度「${s}」の表記が曖昧（時速か時間表記か不明）`);
  }
  if ((m = c.match(/階段\s*([\d.:]+\s*分(?:\s*\d+\s*秒)?)/))) sec = parseDuration(m[1], issues);
  else if ((m = c.match(/時間\s*([\d.:]*\s*分?\s*(?:\d+\s*秒)?)/))) sec = parseDuration(m[1], issues);
  else if ((m = c.match(/(\d+)\s*分(?:\s*(\d+)\s*秒)?/))) sec = Number(m[1]) * 60 + Number(m[2] || 0);
  let kcal = null;
  if ((m = c.match(/(\d+(?:\.\d+)?)\s*(?:kcal|cal|キロカロリー)/i))) kcal = Number(m[1]);
  const ok = incline != null || speed != null || sec != null || issues.length > 0;
  return { ok, kind, incline, speed, speedRange, sec, kcal, issues };
}

// ---------- 食事チェック ----------
export function matchChecklist(line, checklist, used = new Set()) {
  const l = norm(line).replace(/^[\s*・\-✓✅☑□☐×✗]+/, '').trim();
  const core = l.split('(')[0].trim();
  if (!core) return null;
  const cands = checklist.filter(it => {
    const base = norm(it.label).split('(')[0].trim();
    return base && (l.includes(base) || base.includes(core));
  });
  if (!cands.length) return null;
  const nums = (l.match(/\d+(?:\.\d+)?/g) || []).map(Number);
  const byNum = cands.find(it => it.protein != null && it.protein !== 0 && nums.includes(it.protein));
  if (byNum) return byNum.id;
  return (cands.find(it => !used.has(it.id)) || cands[0]).id;
}

function isUnchecked(line) {
  const t = norm(line).trim();
  return /^[□☐×✗]/.test(t) || /(なし|×|飲んでない|食べてない)$/.test(t);
}

// ---------- 全体 ----------
const RE_DATE_ALONE = /^(?:(\d{4})[/年.-])?(\d{1,2})[/月](\d{1,2})日?\s*(?:\([^)]*\))?$/;
const RE_DATE_PREFIX = /(?:(\d{4})\/)?(\d{1,2})\/(\d{1,2})\s*:/g;
const RE_WEIGHT_LIST = /^(?:(\d{4})\/)?(\d{1,2})\/(\d{1,2})\s*\|\s*(\d{2,3}(?:\.\d+)?)\s*(?:kg|キロ)?\s*(.*)$/i;
const RE_SEPARATOR = /^[-━─=_~・*]{3,}$/;
const RE_PLACEHOLDER = /[◯○〇]/;

function headerSection(h) {
  if (/筋トレ|トレーニング|ワークアウト/.test(h)) return { sec: 'lift' };
  if (/体重|体組成/.test(h)) return { sec: 'weight' };
  if (/有酸素|カーディオ/.test(h)) return { sec: 'cardio' };
  if (/歩数/.test(h)) return { sec: 'steps' };
  if (/備考|メモ/.test(h)) return { sec: 'notes' };
  if (/休憩/.test(h)) return { sec: 'resttime' };
  if (/間食|おやつ/.test(h)) return { sec: 'meal', slot: 'snack' };
  if (/朝/.test(h)) return { sec: 'meal', slot: 'breakfast' };
  if (/昼/.test(h)) return { sec: 'meal', slot: 'lunch' };
  if (/夜|夕/.test(h)) return { sec: 'meal', slot: 'dinner' };
  if (/食事|サプリ|チェック/.test(h)) return { sec: 'checks' };
  return { sec: 'none' };
}

/**
 * テキストを読み取り、レコードの配列を返す。
 * opts: { today:'YYYY-MM-DD', defaultYear?:number, defaultDate?:string, checklist, partOf?:(name)=>part }
 * レコード: { type, date, raw, review?:[理由], ... }
 */
export function parseLog(text, opts = {}) {
  const checklist = opts.checklist || DEFAULT_CHECKLIST;
  const today = opts.today;
  const recs = [];
  const st = {
    sec: 'none', slot: null, part: null, bullet: null, lastNamed: null, machine: '',
    date: opts.defaultDate || null, headerDate: null, lastEntry: {}, usedChecks: {},
  };

  const mkDate = (y, m, d) => {
    m = Number(m); d = Number(d);
    if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
    if (y) return ymd(Number(y), m, d);
    if (opts.defaultYear) return ymd(opts.defaultYear, m, d);
    const ty = Number((today || '2026').slice(0, 4));
    let s = ymd(ty, m, d);
    if (today && dateNum(s) > dateNum(today) + 1) s = ymd(ty - 1, m, d);
    return s;
  };
  const push = (r) => { recs.push(r); return r; };
  const needDate = (raw) => {
    if (st.date) return st.date;
    push({ type: 'unparsed', raw, reason: '日付が分からない' });
    return null;
  };

  const exerciseName = (n) => {
    let name = n.trim(), machine = '';
    const at = name.match(/^(.*?)\s*@\s*(.+)$/);
    if (at) { name = at[1].trim(); machine = at[2].trim(); }
    return { name, machine };
  };

  function handleLift(content, date, raw, dated) {
    const r = parseSetLine(content);
    if (r.ok) {
      let ex = r.name ? exerciseName(r.name) : null;
      if (ex && !ex.name) ex = null;
      let exName, machine, part;
      if (ex) {
        exName = ex.name; machine = ex.machine || '';
        if (!st.bullet) { st.lastNamed = ex.name; st.machine = ex.machine; }
        part = st.bullet === '体幹' ? '体幹' : (opts.partOf?.(ex.name) || st.part);
      } else {
        exName = st.lastNamed || st.bullet; machine = st.machine;
        part = (exName && opts.partOf?.(exName)) || st.part;
      }
      if (!exName) { push({ type: 'unparsed', raw, reason: '種目名が分からない（●種目名 の行を付けてください）' }); return; }
      if (!date) { needDate(raw); return; }
      part = part || opts.partOf?.(exName) || 'その他';
      const memo = r.notes.join(' / ');
      // 単位ごとに分ける（kgとlbを混ぜない）
      const groups = new Map();
      const keyOf = (s) => s.unit || (s.sec != null ? 'sec' : 'reps');
      for (const s of r.sets) { const k = keyOf(s); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(s); }
      for (const inc of r.incomplete) { const k = keyOf(inc.set); if (!groups.has(k)) groups.set(k, []); }
      for (const [k, sets] of groups) {
        const review = [];
        if (k === 'g') review.push('重量の単位が「g」（kgの誤記の可能性）');
        const inc = r.incomplete.filter(i => keyOf(i.set) === k);
        for (const i of inc) review.push(`セット数が欠けている：「${i.seg}」`);
        const unit = (k === 'sec' || k === 'reps') ? null : k;
        const e = push({
          type: 'workout', date, exercise: exName, part, machine: machine || '', unit,
          sets: sets.map(s => { const o = { ...s }; delete o.unit; return o; }),
          pending: inc.map(i => i.seg),
          status: 'done', memo, ...deriveTags(memo), raw, review: review.length ? review : null,
        });
        st.lastEntry[exName] = e;
      }
      return;
    }
    // セットが読めない行
    const exName = st.lastNamed || st.bullet;
    const text = norm(content).trim();
    if (dated && exName) {
      const status = /静養|休養|休み|ナシ|なし|オフ/.test(text) ? 'rest' : 'cancel';
      const e = push({ type: 'workout', date, exercise: exName, part: (st.bullet === '体幹' ? '体幹' : opts.partOf?.(exName)) || st.part || 'その他', machine: st.machine || '', unit: null, sets: [], status, memo: text, ...deriveTags(text), raw, review: null });
      st.lastEntry[exName] = e;
      return;
    }
    if (!dated && exName && st.lastEntry[exName]) {
      const e = st.lastEntry[exName];
      if (/次回|来週/.test(text)) e.nextNote = e.nextNote ? e.nextNote + ' / ' + text : text;
      else e.memo = e.memo ? e.memo + ' / ' + text : text;
      push({ type: 'note', date: e.date, exercise: exName, raw, text, attachTo: e });
      return;
    }
    push({ type: 'unparsed', raw, reason: '読み取れない行' });
  }

  function handleContent(content, date, raw, dated) {
    const c = norm(content).trim();
    if (!c) return;
    const sec = st.sec;
    if (sec === 'resttime' || /^休憩/.test(c)) {
      const pairs = [...c.matchAll(/([^\d\s秒休憩:]+?)\s*(\d+)\s*秒/g)];
      if (pairs.length) { push({ type: 'setting', key: 'restTimes', value: Object.fromEntries(pairs.map(p => [p[1].trim(), Number(p[2])])), raw }); return; }
      if (sec === 'resttime') { push({ type: 'unparsed', raw, reason: '休憩時間を読み取れない' }); return; }
    }
    let m;
    if ((m = c.match(/目標体重\s*(\d+(?:\.\d+)?)\s*(?:kg|キロ)?\s*(.*)$/))) {
      push({ type: 'setting', key: 'targetWeight', value: Number(m[1]), note: cleanNote(m[2]), raw }); return;
    }
    if (/体脂肪|筋肉量/.test(c)) {
      const bf = c.match(/体脂肪率?\s*:?\s*(\d+(?:\.\d+)?)\s*%?/);
      const mm = c.match(/筋肉量\s*:?\s*(\d+(?:\.\d+)?)/);
      if ((bf || mm) && (date || needDate(raw))) {
        if (bf) push({ type: 'bodyFat', date: date || st.date, value: Number(bf[1]), raw });
        if (mm) push({ type: 'muscleMass', date: date || st.date, value: Number(mm[1]), raw });
        if (/体重/.test(c)) { const w = c.match(/体重\s*:?\s*(\d{2,3}(?:\.\d+)?)/); if (w) push({ type: 'weight', date: date || st.date, value: Number(w[1]), raw, via: st.sec === 'weight' ? 'header' : 'line' }); }
        return;
      }
    }
    if (sec === 'weight' || /^体重/.test(c)) {
      if (RE_PLACEHOLDER.test(c)) { push({ type: 'skipped', raw, reason: '未記入（◯）' }); return; }
      m = c.match(/^(?:体重)?\s*:?\s*(\d{2,3}(?:\.\d+)?)\s*(?:kg|キロ)?\s*(.*)$/i);
      if (m) {
        const d = date || needDate(raw); if (!d) return;
        push({ type: 'weight', date: d, value: Number(m[1]), note: cleanNote(m[2]), raw, via: sec === 'weight' ? 'header' : 'line' });
        return;
      }
      if (sec === 'weight') { push({ type: 'unparsed', raw, reason: '体重を読み取れない' }); return; }
    }
    if (sec === 'checks') {
      if (RE_PLACEHOLDER.test(c)) { push({ type: 'skipped', raw, reason: '未記入（◯）' }); return; }
      const d = date || needDate(raw); if (!d) return;
      const used = (st.usedChecks[d] ||= new Set());
      const id = matchChecklist(c, checklist, used);
      if (id) { used.add(id); push({ type: 'check', date: d, id, value: !isUnchecked(c), raw }); return; }
      push({ type: 'unparsed', raw, reason: 'チェック項目に該当しない（食事欄に書く場合は【間食】などの見出しを付けてください）' });
      return;
    }
    if (sec === 'meal') {
      if (RE_PLACEHOLDER.test(c)) { push({ type: 'skipped', raw, reason: '未記入（◯）' }); return; }
      if (/^\(?記載画像/.test(c) || /^\(.*画像.*\)$/.test(c)) { push({ type: 'skipped', raw, reason: '画像の参照（写真は記録画面で添付）' }); return; }
      const d = date || needDate(raw); if (!d) return;
      const p = c.match(/たんぱく質\s*:?\s*(\d+(?:\.\d+)?)\s*g/i) || c.match(/\bP\s*:?\s*(\d+(?:\.\d+)?)\s*g?/);
      const k = c.match(/(\d+(?:\.\d+)?)\s*(?:kcal|キロカロリー)/i);
      const text = c.replace(/^[・*\-\s]+/, '');
      push({ type: 'meal', date: d, slot: st.slot, text, protein: p ? Number(p[1]) : null, kcal: k ? Number(k[1]) : null, raw });
      return;
    }
    if (sec === 'steps' || /歩数|\d\s*歩$/.test(c)) {
      if (RE_PLACEHOLDER.test(c)) { push({ type: 'skipped', raw, reason: '未記入（◯）' }); return; }
      if (/画像/.test(c)) { push({ type: 'skipped', raw, reason: '画像の参照（スクショは記録画面で添付）' }); return; }
      m = c.match(/([\d,]+)\s*歩?/);
      if (m) { const d = date || needDate(raw); if (!d) return; push({ type: 'steps', date: d, value: Number(m[1].replace(/,/g, '')), raw }); return; }
      if (sec === 'steps') { push({ type: 'unparsed', raw, reason: '歩数を読み取れない' }); return; }
    }
    if (sec === 'notes' || /^(備考|メモ)\s*:?/.test(c)) {
      const d = date || needDate(raw); if (!d) return;
      push({ type: 'note', date: d, text: c.replace(/^(備考|メモ)\s*:?\s*/, ''), raw });
      return;
    }
    if (/^(休養日?|休み|オフ|完全休養|rest)$/i.test(c)) {
      const d = date || needDate(raw); if (!d) return;
      push({ type: 'rest', date: d, raw }); return;
    }
    const looksCardio = /傾斜|階段|速度|ウォーキング|トレッドミル|ジョグ|バイク|有酸素/.test(c) && !/×|kg|lb/.test(c);
    if (sec === 'cardio' || looksCardio) {
      const r = parseCardio(c.replace(/^有酸素\s*:?/, ''));
      if (r.ok) {
        const d = date || needDate(raw); if (!d) return;
        push({ type: 'cardio', date: d, kind: r.kind, incline: r.incline, speed: r.speed, sec: r.sec, kcal: r.kcal, raw, review: r.issues.length ? r.issues : null });
        return;
      }
      if (sec === 'cardio') { push({ type: 'unparsed', raw, reason: '有酸素を読み取れない' }); return; }
    }
    handleLift(content, date, raw, dated);
  }

  const lines = String(text).split(/\r?\n/);
  for (const rawLine of lines) {
    const raw = rawLine.replace(/\s+$/, '');
    let line = norm(raw).trim();
    if (!line || RE_SEPARATOR.test(line)) continue;

    let m = line.match(/^【([^】]*)】\s*(.*)$/);
    if (m) {
      const h = headerSection(m[1]);
      st.sec = h.sec; st.slot = h.slot || null;
      if (h.sec === 'lift') { st.bullet = null; st.lastNamed = null; st.part = null; }
      if (!m[2]) continue;
      line = m[2];
    }
    if ((m = line.match(RE_DATE_ALONE))) {
      const d = mkDate(m[1], m[2], m[3]);
      if (d) { st.date = d; st.headerDate = d; continue; }
    }
    // 「11/28 トレーニング」「11月28日(土) 胸」のように日付のあとに文字だけが続く行
    if ((m = line.match(/^(?:(\d{4})[/年.-])?(\d{1,2})[/月](\d{1,2})日?\s*(?:\([^)]*\))?\s+([^\d×]+)$/))) {
      const d = mkDate(m[1], m[2], m[3]);
      if (d) {
        st.date = d; st.headerDate = d;
        const rest = m[4].trim();
        if (PART_HEADERS.has(rest)) { st.part = rest; st.sec = 'lift'; st.bullet = null; st.lastNamed = null; }
        continue;
      }
    }
    // 「今日(11/28)の筋トレ」のように、日付以外に数字のない見出し行
    if ((m = line.match(/^[^\d×]*?(?:(\d{4})[/年.-])?(\d{1,2})[/月](\d{1,2})日?[^\d×]*$/)) && !/[:：]\s*$/.test(line)) {
      const d = mkDate(m[1], m[2], m[3]);
      if (d) { st.date = d; st.headerDate = d; continue; }
    }
    if ((m = line.match(/^[●■◆▼]\s*(.+)$/))) {
      const ex = exerciseName(m[1]);
      st.bullet = ex.name; st.lastNamed = ex.name; st.machine = ex.machine; st.sec = 'lift';
      if (ex.name === '体幹') st.part = '体幹';
      else if (opts.partOf?.(ex.name) && !st.part) st.part = opts.partOf(ex.name);
      continue;
    }
    { // 「マルチプレス」「マルチプレス：」だけの行は種目名として扱う（既知の種目、または末尾がコロン）
      const cand = line.replace(/[:]\s*$/, '').trim();
      const ex = exerciseName(cand);
      if (!/\d/.test(cand) && cand.length <= 30 && (opts.partOf?.(ex.name) || (/:\s*$/.test(line) && st.sec === 'lift'))) {
        st.bullet = ex.name; st.lastNamed = ex.name; st.machine = ex.machine; st.sec = 'lift';
        continue;
      }
    }
    if (PART_HEADERS.has(line)) { st.part = line; st.sec = 'lift'; st.bullet = null; st.lastNamed = null; continue; }
    if (line === '有酸素') { st.sec = 'cardio'; continue; }
    if (line === '休憩') { st.sec = 'resttime'; continue; }
    if ((m = line.match(RE_WEIGHT_LIST))) {
      const d = mkDate(m[1], m[2], m[3]);
      if (d) { push({ type: 'weight', date: d, value: Number(m[4]), note: cleanNote(m[5]), raw, via: 'list' }); continue; }
    }
    // 日付付きの行（1行に複数日付があれば分割）
    const starts = [...line.matchAll(RE_DATE_PREFIX)];
    if (starts.length && starts[0].index === 0) {
      for (let i = 0; i < starts.length; i++) {
        const s = starts[i];
        const content = line.slice(s.index + s[0].length, i + 1 < starts.length ? starts[i + 1].index : undefined);
        const d = mkDate(s[1], s[2], s[3]);
        const chunkRaw = starts.length > 1 ? norm(line.slice(s.index, i + 1 < starts.length ? starts[i + 1].index : undefined)).trim() : raw;
        if (!d) { push({ type: 'unparsed', raw: chunkRaw, reason: '日付が不正' }); continue; }
        if (st.sec === 'none' || st.sec === 'lift' || st.sec === 'cardio') handleContent(content, d, chunkRaw, true);
        else { const save = st.date; st.date = d; handleContent(content, d, chunkRaw, true); st.date = save; }
      }
      continue;
    }
    handleContent(line, st.date, raw, false);
  }
  return { records: recs, headerDate: st.headerDate };
}

// 種目名 → 部位（既知の種目）
export const KNOWN_PARTS = {
  'ラットプルダウン': '背中', 'シーテッドロー': '背中', 'バックエクステンション': '背中', 'ストレートアームプルダウン': '背中', 'デッドリフト': '背中', '懸垂': '背中',
  'マシンアームカール': '二頭', 'ダンベルカール': '二頭',
  'ショルダープレスマシン': '肩', 'ショルダープレス': '肩', 'リアデルトフライ': '肩', 'サイドレイズ': '肩', 'ラテラルライズ': '肩',
  'アブドミナルクランチ': '腹筋', 'ナチュラル腹筋': '腹筋',
  'マシンチェストプレス': '胸', 'マルチプレス': '胸', 'シーテッドディップス': '胸', 'ディップス': '胸', 'バタフライ': '胸', 'ベンチプレス': '胸', 'ダンベルフライ': '胸', 'ケーブルクロスオーバー': '胸', 'インクラインチェストプレス': '胸', 'ペックフライ': '胸',
  'ローププレスダウン': '三頭', 'オーバーヘッドトライセプスエクステンション': '三頭',
  'レッグプレス': '脚', 'レッグカール': '脚', 'レッグエクステンション': '脚', 'カーフレイズマシン': '脚', 'スクワット': '脚',
  'プランク': '体幹', 'アブローラー': '体幹', '脚あげ腹筋': '体幹',
};
