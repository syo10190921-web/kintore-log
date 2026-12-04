// 食べ物の検索（公式チェーン＋推定値＋自分の登録）
import { CHAIN_FOODS, CHAIN_SOURCES } from './food-db.js';
import { GENERIC_FOODS } from './food-generic.js';

// 検索用に表記をそろえる（全角半角・カタカナ/ひらがな・空白・記号）
export function fnorm(s) {
  return String(s || '').normalize('NFKC').toLowerCase()
    .replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/[\s()（）【】［］\[\]・、。,.\-ー～~＜＞<>]/g, '');
}

let ALL = null;
export function allFoods(custom = []) {
  if (!ALL) {
    ALL = [
      ...CHAIN_FOODS.map(([chain, name, kcal, p, f, c]) => ({ chain, name, kcal, p, f, c, src: 'official' })),
      ...GENERIC_FOODS.map(([chain, name, kcal, p, f, c]) => ({ chain, name, kcal, p, f, c, src: 'estimate' })),
    ];
    for (const x of ALL) x.key = fnorm(x.chain + x.name), x.nkey = fnorm(x.name);
  }
  const mine = custom.map(x => ({ ...x, chain: x.chain || '自分の登録', src: 'custom', key: fnorm((x.chain || '') + x.name), nkey: fnorm(x.name) }));
  return [...mine, ...ALL];
}
export const CHAIN_NAMES = [...new Set(CHAIN_FOODS.map(x => x[0]))];
export { CHAIN_SOURCES };

export function searchFoods(q, { chain = '', custom = [], limit = 60 } = {}) {
  const list = allFoods(custom).filter(x => !chain || (chain === '推定' ? x.src === 'estimate' : chain === '自分の登録' ? x.src === 'custom' : x.chain === chain));
  const toks = String(q || '').split(/\s+/).map(fnorm).filter(Boolean);
  if (!toks.length) return list.slice(0, limit);
  const scored = [];
  for (const x of list) {
    if (!toks.every(t => x.key.includes(t))) continue;
    let s = 0;
    for (const t of toks) { if (x.nkey.startsWith(t)) s += 3; else if (x.nkey.includes(t)) s += 2; else s += 1; }
    s += x.src === 'custom' ? 2 : x.src === 'official' ? 1 : 0;
    s -= x.name.length / 100;
    scored.push([s, x]);
  }
  return scored.sort((a, b) => b[0] - a[0]).slice(0, limit).map(v => v[1]);
}

// 写真から読み取った文字に含まれるメニュー名を探す（読み間違いがあっても近いものを拾う）
function lev(a, b) {
  const m = a.length, n = b.length;
  if (!m) return n; if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
export function suggestFromText(text, custom = []) {
  const full = fnorm(text);
  if (full.length < 3) return [];
  const lines = String(text).split(/\n+/).map(fnorm).filter(l => l.length >= 3);
  const chainsInText = CHAIN_NAMES.filter(c => full.includes(fnorm(c)));
  const hits = [];
  for (const x of allFoods(custom)) {
    const base = fnorm(x.name.replace(/[（(][^）)]*[）)]/g, ''));
    if (base.length < 3) continue;
    let score = -1;
    if (full.includes(base)) score = base.length + 2;
    else if (base.length >= 4) {
      for (const l of lines) {
        if (Math.abs(l.length - base.length) > Math.max(2, base.length * 0.4)) continue;
        const d = lev(l, base);
        if (d <= Math.max(1, Math.floor(base.length * 0.25))) { score = Math.max(score, base.length - d); }
      }
    }
    if (score < 0) continue;
    if (chainsInText.includes(x.chain)) score += 5;
    if (x.src === 'official') score += 1;
    hits.push([score, x]);
  }
  const seen = new Set();
  return hits.sort((a, b) => b[0] - a[0]).map(v => v[1]).filter(x => { const k = x.chain + x.name; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 8);
}

// 栄養成分表示（ラベル）の数字を読む
export function readLabel(text) {
  let s = String(text || '').normalize('NFKC').replace(/\s+/g, '')
    .replace(/kca[l1I|]/gi, 'kcal').replace(/[ｇ]/g, 'g')
    .replace(/(\d+\.\d)9(?=[^\dg]|$)/g, '$1g'); // 「23.1g」の g が 9 に読まれたとき（23.19 → 23.1g）
  const g = (re) => { const m = s.match(re); return m ? Number(m[1]) : null; };
  const r = {
    kcal: g(/(?:エネルギー|熱量)[:：]?(\d+(?:\.\d+)?)kcal/i) ?? g(/(\d+(?:\.\d+)?)kcal/i),
    // 読み取りで1文字崩れても拾えるように（例：「炭水化物」→「静水化物」）
    p: g(/(?:たんぱく質|タンパク質|蛋白質|ぱく質|パク質|白質|プロテイン)[:：]?(\d+(?:\.\d+)?)g/),
    f: g(/(?:脂質|脂肪)[:：]?(\d+(?:\.\d+)?)g/),
    c: g(/(?:水化物|炭水化|化物)[:：]?(\d+(?:\.\d+)?)g/) ?? g(/糖質[:：]?(\d+(?:\.\d+)?)g/),
  };
  if (r.p == null && r.kcal == null) return null;
  // 「100g当たり」の表示で内容量が分かれば、1袋（1個）あたりに直す
  r.basis = '';
  const per100 = /100(?:g|ml)(?:当たり|あたり|当り)/.test(s);
  const net = g(/内容量[:：]?(\d+(?:\.\d+)?)(?:g|ml)/);
  if (per100 && net) {
    const f = net / 100;
    for (const k of ['kcal', 'p', 'f', 'c']) if (r[k] != null) r[k] = Math.round(r[k] * f * 10) / 10;
    r.basis = `100gあたりの表示を内容量${net}gぶんに換算`;
  } else if (per100) r.basis = '100gあたりの値（食べた量が違えば量を調整してください）';
  // 1つだけ読めなかったときは、エネルギー＝4×P＋9×F＋4×C から計算で補う（計算値として表示）
  r.calc = [];
  if (r.c == null && r.kcal != null && r.p != null && r.f != null) { r.c = Math.max(0, Math.round((r.kcal - 4 * r.p - 9 * r.f) / 4 * 10) / 10); r.calc.push('炭水化物'); }
  if (r.f == null && r.kcal != null && r.p != null && r.c != null) { r.f = Math.max(0, Math.round((r.kcal - 4 * r.p - 4 * r.c) / 9 * 10) / 10); r.calc.push('脂質'); }
  return r;
}
