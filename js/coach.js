// 2〜3種目に絞ったメニュー選び（筋肥大・体重アップ向けの一般的な考え方）
// 方針：①その部位でいちばん重さを扱える多関節種目をメインに ②狙いが違う種目を組み合わせる
//       ③確定した記録があり、伸ばしやすい種目を優先 ④腰痛の記録がある種目は注意書きを付ける

// pattern：動きの種類（同じ種類は2つ選ばない） / prio：1が最優先 / role：説明
export const COACH = {
  // 胸
  'マルチプレス': { pattern: 'press', compound: true, prio: 1, role: 'メイン：胸全体に高重量をかける' },
  'ベンチプレス': { pattern: 'press', compound: true, prio: 1, role: 'メイン：胸全体に高重量をかける' },
  'マシンチェストプレス': { pattern: 'press', compound: true, prio: 2, role: '胸全体を安全に追い込む' },
  'インクラインチェストプレス': { pattern: 'incline', compound: true, prio: 1, role: '胸の上部。見た目の厚みに効く' },
  'シーテッドディップス': { pattern: 'dip', compound: true, prio: 2, role: '胸の下部＋三頭' },
  'ディップス': { pattern: 'dip', compound: true, prio: 2, role: '胸の下部＋三頭（自重）' },
  'ペックフライ': { pattern: 'fly', compound: false, prio: 3, role: '仕上げ：胸を伸ばして収縮させる' },
  'バタフライ': { pattern: 'fly', compound: false, prio: 3, role: '仕上げ：胸を伸ばして収縮させる' },
  'ダンベルフライ': { pattern: 'fly', compound: false, prio: 3, role: '仕上げ：胸のストレッチ' },
  'ケーブルクロスオーバー': { pattern: 'fly', compound: false, prio: 3, role: '仕上げ：胸の内側' },
  // 背中
  'ラットプルダウン': { pattern: 'vpull', compound: true, prio: 1, role: 'メイン：背中の広がり（逆三角形）' },
  '懸垂': { pattern: 'vpull', compound: true, prio: 1, role: 'メイン：背中の広がり' },
  'シーテッドロー': { pattern: 'row', compound: true, prio: 1, role: '背中の厚み' },
  'ストレートアームプルダウン': { pattern: 'pullover', compound: false, prio: 3, role: '仕上げ：広背筋だけを狙う' },
  'バックエクステンション': { pattern: 'lowback', compound: false, prio: 4, role: '腰まわり（腰痛があれば控えめに）' },
  'デッドリフト': { pattern: 'hinge', compound: true, prio: 4, role: '全身（腰痛歴があるので慎重に）' },
  // 肩
  'ショルダープレスマシン': { pattern: 'ohp', compound: true, prio: 1, role: 'メイン：肩全体に重さをかける' },
  'ショルダープレス': { pattern: 'ohp', compound: true, prio: 1, role: 'メイン：肩全体に重さをかける' },
  'サイドレイズ': { pattern: 'lateral', compound: false, prio: 1, role: '肩の横（肩幅）。体が大きく見える' },
  'ラテラルライズ': { pattern: 'lateral', compound: false, prio: 1, role: '肩の横（肩幅）。体が大きく見える' },
  'リアデルトフライ': { pattern: 'rear', compound: false, prio: 2, role: '肩の後ろ。横から見た厚み・姿勢' },
  // 腕
  'マシンアームカール': { pattern: 'curl', compound: false, prio: 1, role: '力こぶ' },
  'ダンベルカール': { pattern: 'curl2', compound: false, prio: 1, role: '力こぶ（左右差も確認）' },
  'ローププレスダウン': { pattern: 'pushdown', compound: false, prio: 1, role: '二の腕の外側' },
  'オーバーヘッドトライセプスエクステンション': { pattern: 'overhead', compound: false, prio: 1, role: '二の腕の太さ（長頭）' },
  // 腹・体幹
  'アブドミナルクランチ': { pattern: 'crunch', compound: false, prio: 1, role: '腹筋（重さで伸ばせる）' },
  'ナチュラル腹筋': { pattern: 'crunch2', compound: false, prio: 2, role: '腹筋（自重）' },
  'プランク': { pattern: 'plank', compound: false, prio: 1, role: '体幹の安定（腰に優しい）' },
  'アブローラー': { pattern: 'rollout', compound: false, prio: 2, role: '腹筋の強い刺激（腰が反らないように）' },
  '脚あげ腹筋': { pattern: 'legraise', compound: false, prio: 2, role: '下腹部' },
  // 脚
  'レッグプレス': { pattern: 'legpress', compound: true, prio: 1, role: 'メイン：脚全体・体重アップに効く' },
  'スクワット': { pattern: 'squat', compound: true, prio: 1, role: 'メイン：脚全体' },
  'レッグエクステンション': { pattern: 'ext', compound: false, prio: 2, role: '太もも前' },
  'レッグカール': { pattern: 'curlleg', compound: false, prio: 2, role: '太もも裏' },
  'カーフレイズマシン': { pattern: 'calf', compound: false, prio: 3, role: 'ふくらはぎ' },
};

// 一日にやる部位の回し方（2〜3種目なら、大きい部位を順番に回すのが効率的）
export const ROTATION = ['胸', '背中', '肩', '脚'];

const info = (name) => COACH[name] || { pattern: name, compound: false, prio: 3, role: '' };

let ALL = [];
function hasBackPain(g) {
  const list = ALL.length ? ALL.filter(e => e.exercise === g.exercise) : g.entries;
  return list.some(e => /腰/.test([e.memo, e.backPain].join(' ')));
}
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
// 60日以上空いた種目は、前回の約8割の重量から再開（ケガ予防）
function comeback(t, today) {
  if (!t || t.source === 'custom' || !t.last?.date) return t;
  const gap = daysBetween(t.last.date, today);
  if (gap < 60) return t;
  const u = t.unit;
  const r = (w) => u === 'lb' ? Math.round(w * 0.8) : Math.round(w * 0.8 * 2) / 2;
  const sets = (t.last.sets || []).filter(s => !s.q).map(s => ({ ...s, q: false, ...(s.w != null ? { w: r(s.w) } : {}) }));
  if (!sets.length) return t;
  return { ...t, sets, reason: `${gap}日ぶりなので、前回の約8割の重量から再開（慣れたらまた伸ばします）` };
}

function score(x, today) {
  const c = info(x.g.exercise);
  let s = { 1: 30, 2: 20, 3: 10, 4: 0 }[c.prio] ?? 10;
  if (c.compound) s += 5;
  const last = x.t?.last?.date || '';
  if (last && last >= addDays(today, -30)) s += 6;          // 最近やっている（器具がある・慣れている）
  else if (last && last >= addDays(today, -90)) s += 3;
  if (x.t?.source === 'repeat') s -= 8;                      // 重量が未確認（?付きだけ）は伸ばしにくい
  if (hasBackPain(x.g)) s -= 4;
  return s;
}
function addDays(d, k) { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + k); return t.toISOString().slice(0, 10); }

/**
 * 候補（targetsForPart の recent + old）から n 種目を選ぶ。
 * pinned：自分でメニューに入れた種目名（優先して入れる）
 * 戻り値：[{ ...x, coach: { role, caution, main } }]（やる順：多関節→単関節）
 */
export function pickMenu(cands, n, today, pinned = [], allEntries = []) {
  ALL = allEntries;
  const pool = cands.filter(x => x.t || x.done.length).map(x => ({ ...x, t: comeback(x.t, today) }));
  const picked = [];
  const patterns = new Set();
  const take = (x) => { picked.push(x); patterns.add(info(x.g.exercise).pattern); };
  // 今日もうやった種目は必ず残す（チェック済みが消えないように）
  for (const x of pool) if (x.done.length) take(x);
  for (const name of pinned) { const x = pool.find(y => y.g.exercise === name && !picked.includes(y)); if (x && picked.length < n) take(x); }
  const ranked = pool.filter(x => !picked.includes(x)).map(x => ({ x, s: score(x, today) })).sort((a, b) => b.s - a.s);
  // 1つ目：多関節を優先
  if (picked.length < n) { const first = ranked.find(r => info(r.x.g.exercise).compound) || ranked[0]; if (first) take(first.x); }
  // 2つ目以降：動きの種類がかぶらないもの
  for (const r of ranked) { if (picked.length >= n) break; if (picked.includes(r.x) || patterns.has(info(r.x.g.exercise).pattern)) continue; take(r.x); }
  for (const r of ranked) { if (picked.length >= n) break; if (!picked.includes(r.x)) take(r.x); }
  const order = (x) => (info(x.g.exercise).compound ? 0 : 1) * 10 + (info(x.g.exercise).prio || 3);
  picked.sort((a, b) => order(a) - order(b));
  return picked.map((x, i) => ({
    ...x,
    coach: {
      role: info(x.g.exercise).role,
      main: i === 0,
      caution: hasBackPain(x.g) ? '腰痛の記録がある種目です。軽めから始めて、違和感があれば中止してください。' : '',
    },
  }));
}

// 次に鍛える部位：大きい部位（胸・背中・肩・脚）のうち、今日以外で最後に鍛えてからいちばん空いている部位
export function suggestRotation(groups, today) {
  const last = new Map();
  for (const g of groups.values()) for (const e of g.entries) {
    if (e.status !== 'done' || !e.sets?.length || e.date >= today) continue;
    const p = g.part || 'その他';
    if (!last.has(p) || e.date > last.get(p)) last.set(p, e.date);
  }
  const p = [...ROTATION].sort((a, b) => (last.get(a) || '').localeCompare(last.get(b) || '') || ROTATION.indexOf(a) - ROTATION.indexOf(b))[0];
  return { part: p, last: last.get(p) || null };
}
