// イラスト（食品・筋肉の部位）。すべてインラインSVG（外部ファイル・通信なし）

// ---------- 食品 ----------
const FOOD_SVG = {
  protein: `<rect x="44" y="22" width="32" height="10" rx="3" fill="#5b5b5b"/><rect x="40" y="30" width="40" height="52" rx="8" fill="#e9eef5"/><rect x="40" y="52" width="40" height="30" rx="8" fill="#c9a27a"/><rect x="48" y="40" width="24" height="14" rx="3" fill="#2a78d6"/><text x="60" y="51" font-size="10" text-anchor="middle" fill="#fff" font-weight="700">P</text>`,
  creatine: `<path d="M24 58 h56 a4 4 0 0 1 0 8 h-6 l-10 18 h-28 l-10 -18 h-2 a4 4 0 0 1 0 -8z" fill="#9aa8b8"/><ellipse cx="52" cy="58" rx="26" ry="10" fill="#fafafa"/><rect x="80" y="40" width="32" height="10" rx="5" fill="#9aa8b8" transform="rotate(-25 80 45)"/><circle cx="44" cy="54" r="2" fill="#e5e5e5"/><circle cx="58" cy="52" r="2" fill="#e5e5e5"/>`,
  nuts: [[38, 52, -20], [60, 46, 10], [82, 54, 30], [48, 70, 40], [72, 70, -10]].map(([x, y, r]) => `<ellipse cx="${x}" cy="${y}" rx="13" ry="8" fill="#b07a45" transform="rotate(${r} ${x} ${y})"/><ellipse cx="${x - 3}" cy="${y - 2}" rx="5" ry="2.5" fill="#cf9a62" transform="rotate(${r} ${x} ${y})"/>`).join(''),
  yogurt: `<path d="M34 40 h52 l-6 44 h-40z" fill="#f4f1ea"/><rect x="32" y="34" width="56" height="8" rx="3" fill="#e2dccf"/><path d="M44 40 q6 14 0 22 q8 -6 6 -22z" fill="#f0b429"/><path d="M62 40 q4 10 -2 16 q8 -2 7 -16z" fill="#f0b429"/><circle cx="74" cy="22" r="6" fill="#f0b429"/><path d="M74 28 v8" stroke="#f0b429" stroke-width="3" stroke-linecap="round"/>`,
  miso: `<path d="M20 50 h80 a40 34 0 0 1 -80 0z" fill="#8b3a2e"/><ellipse cx="60" cy="50" rx="40" ry="9" fill="#c98b4a"/><rect x="44" y="45" width="9" height="6" rx="1" fill="#f6f1e3"/><rect x="62" y="47" width="9" height="6" rx="1" fill="#f6f1e3"/>${[[50, 52], [70, 46], [58, 49], [80, 50], [40, 49]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.2" fill="#3e9b48"/>`).join('')}`,
  natto: `<rect x="26" y="34" width="68" height="48" rx="4" fill="#f2eee4" stroke="#d6cfbf"/>${Array.from({ length: 14 }, (_, i) => `<ellipse cx="${36 + (i % 7) * 8}" cy="${50 + Math.floor(i / 7) * 14 + (i % 2) * 3}" rx="5" ry="4" fill="#a8742f"/>`).join('')}<path d="M34 46 q20 -8 40 2 q10 6 12 -2" stroke="#e9dcc2" stroke-width="1.5" fill="none"/>`,
  broccoli: `<path d="M54 60 h12 l4 28 h-20z" fill="#7cb342"/>${[[44, 46, 14], [62, 38, 16], [78, 48, 13], [54, 56, 12], [70, 58, 12]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#2e7d32"/><circle cx="${x - 3}" cy="${y - 4}" r="${r / 3}" fill="#43a047"/>`).join('')}`,
  blueberry: [[44, 56], [66, 50], [56, 72], [80, 66], [36, 76]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="12" fill="#3d4f9a"/><circle cx="${x - 4}" cy="${y - 4}" r="3" fill="#7d8fd0"/><path d="M${x - 3} ${y - 11} l3 3 l3 -3" stroke="#1f2a5c" stroke-width="1.5" fill="none"/>`).join(''),
  egg: `<ellipse cx="46" cy="62" rx="20" ry="24" fill="#f6efe2"/><ellipse cx="80" cy="64" rx="22" ry="16" fill="#fafafa"/><circle cx="80" cy="64" r="9" fill="#f5b51b"/><circle cx="77" cy="61" r="2.5" fill="#fbd56a"/>`,
  plate: `<ellipse cx="60" cy="58" rx="40" ry="22" fill="#e9e9e4"/><ellipse cx="60" cy="56" rx="28" ry="14" fill="#f7f7f3"/>`,
};
const FOOD_KEY = [[/プロテイン|ホエイ/, 'protein'], [/クレアチン/, 'creatine'], [/ナッツ|アーモンド|くるみ/, 'nuts'], [/ヨーグルト/, 'yogurt'], [/味噌汁|みそ汁/, 'miso'], [/納豆/, 'natto'], [/ブロッコリー/, 'broccoli'], [/ブルーベリー/, 'blueberry'], [/たまご|卵|玉子/, 'egg']];
export function foodSvg(label) {
  const k = (FOOD_KEY.find(([re]) => re.test(label || '')) || [null, 'plate'])[1];
  return `<svg viewBox="0 0 120 100" class="food-illust" role="img" aria-label="${k}のイラスト">${FOOD_SVG[k]}</svg>`;
}

// ---------- 筋肉 ----------
export const MUSCLE_NAME = {
  chestU: '胸の上部', chestL: '胸（中部・下部）', deltF: '肩の前', deltS: '肩の横', deltR: '肩の後ろ', traps: '僧帽筋（首〜肩の上）',
  biceps: '二頭（力こぶ）', triceps: '三頭（二の腕）', forearm: '前腕', abs: '腹筋', obliques: '脇腹（腹斜筋）',
  lats: '広背筋（背中の広がり）', midback: '背中の中央（厚み）', lowback: '腰（脊柱起立筋）', glutes: 'お尻', quads: '太もも前', hams: '太もも裏', calves: 'ふくらはぎ',
};
export const EXERCISE_MUSCLES = {
  'マルチプレス': [['chestL', 'chestU'], ['deltF', 'triceps']],
  'ベンチプレス': [['chestL', 'chestU'], ['deltF', 'triceps']],
  'マシンチェストプレス': [['chestL', 'chestU'], ['deltF', 'triceps']],
  'インクラインチェストプレス': [['chestU'], ['deltF', 'triceps', 'chestL']],
  'シーテッドディップス': [['chestL', 'triceps'], ['deltF']],
  'ディップス': [['chestL', 'triceps'], ['deltF']],
  'ペックフライ': [['chestL', 'chestU'], ['deltF']],
  'バタフライ': [['chestL', 'chestU'], ['deltF']],
  'ダンベルフライ': [['chestL', 'chestU'], ['deltF']],
  'ケーブルクロスオーバー': [['chestL'], ['chestU', 'deltF']],
  'ラットプルダウン': [['lats'], ['midback', 'biceps', 'deltR']],
  '懸垂': [['lats'], ['midback', 'biceps', 'deltR']],
  'シーテッドロー': [['midback', 'lats'], ['deltR', 'biceps', 'traps']],
  'ストレートアームプルダウン': [['lats'], ['deltR', 'triceps']],
  'バックエクステンション': [['lowback'], ['glutes', 'hams']],
  'デッドリフト': [['lowback', 'glutes', 'hams'], ['traps', 'lats', 'quads']],
  'ショルダープレスマシン': [['deltF', 'deltS'], ['triceps', 'traps']],
  'ショルダープレス': [['deltF', 'deltS'], ['triceps', 'traps']],
  'サイドレイズ': [['deltS'], ['traps', 'deltF']],
  'ラテラルライズ': [['deltS'], ['traps', 'deltF']],
  'リアデルトフライ': [['deltR'], ['midback', 'traps']],
  'マシンアームカール': [['biceps'], ['forearm']],
  'ダンベルカール': [['biceps'], ['forearm']],
  'ローププレスダウン': [['triceps'], []],
  'オーバーヘッドトライセプスエクステンション': [['triceps'], []],
  'アブドミナルクランチ': [['abs'], ['obliques']],
  'ナチュラル腹筋': [['abs'], ['obliques']],
  'プランク': [['abs'], ['obliques', 'lowback']],
  'アブローラー': [['abs'], ['lats', 'obliques']],
  '脚あげ腹筋': [['abs'], ['obliques']],
  'レッグプレス': [['quads', 'glutes'], ['hams', 'calves']],
  'スクワット': [['quads', 'glutes'], ['hams', 'lowback']],
  'レッグエクステンション': [['quads'], []],
  'レッグカール': [['hams'], ['calves']],
  'カーフレイズマシン': [['calves'], []],
};
const PART_FALLBACK = { '胸': [['chestL', 'chestU'], []], '背中': [['lats', 'midback'], []], '肩': [['deltF', 'deltS', 'deltR'], []], '二頭': [['biceps'], []], '三頭': [['triceps'], []], '腹筋': [['abs'], []], '体幹': [['abs', 'obliques'], []], '脚': [['quads', 'hams'], []] };
export function musclesFor(exercise, part) {
  const m = EXERCISE_MUSCLES[exercise] || PART_FALLBACK[part] || [[], []];
  return { primary: m[0], secondary: m[1] };
}

// 片側（x>=100）の形。左右対称に描く。
const FRONT = {
  traps: '<path d="M104 58 L122 66 L106 68 Z"/>',
  deltF: '<ellipse cx="127" cy="79" rx="8" ry="11"/>',
  deltS: '<ellipse cx="138" cy="81" rx="6" ry="12"/>',
  chestU: '<path d="M102 70 L126 69 L129 82 L102 84 Z"/>',
  chestL: '<path d="M102 86 L129 84 L125 102 L104 106 Z"/>',
  biceps: '<ellipse cx="140" cy="111" rx="7" ry="16"/>',
  forearm: '<ellipse cx="146" cy="148" rx="6" ry="19"/>',
  abs: '<path d="M101 110 h13 v62 q-6 6 -13 6 z"/>',
  obliques: '<path d="M117 112 L127 108 L126 158 L117 170 Z"/>',
  quads: '<ellipse cx="115" cy="232" rx="13" ry="40"/>',
  calves: '<ellipse cx="116" cy="322" rx="7" ry="24"/>',
};
const BACK = {
  traps: '<path d="M100 56 L122 67 L112 74 L100 108 Z"/>',
  deltR: '<ellipse cx="128" cy="80" rx="9" ry="10"/>',
  deltS: '<ellipse cx="139" cy="83" rx="5" ry="11"/>',
  midback: '<path d="M102 78 L117 78 L113 104 L102 108 Z"/>',
  lats: '<path d="M118 84 L131 92 L126 140 L104 150 L112 108 Z"/>',
  lowback: '<path d="M101 140 h9 v38 h-9 z"/>',
  triceps: '<ellipse cx="141" cy="111" rx="7" ry="17"/>',
  forearm: '<ellipse cx="146" cy="148" rx="6" ry="19"/>',
  glutes: '<ellipse cx="114" cy="194" rx="14" ry="15"/>',
  hams: '<ellipse cx="115" cy="242" rx="12" ry="32"/>',
  calves: '<ellipse cx="116" cy="316" rx="9" ry="24"/>',
};
const SILHOUETTE = '<path d="M100 56 L118 60 L136 68 L146 84 L150 128 L156 168 L158 190 L148 192 L144 170 L138 132 L132 110 L128 150 L127 180 L131 202 L129 268 L124 300 L126 350 L123 380 L128 394 L106 394 L108 370 L104 300 L102 214 L100 214 Z"/>';
function figure(shapes, primary, secondary, ox, label) {
  const both = (inner) => `<g>${inner}</g><g transform="translate(200 0) scale(-1 1)">${inner}</g>`;
  const fill = (id) => primary.includes(id) ? 'var(--mus-primary)' : secondary.includes(id) ? 'var(--mus-secondary)' : 'var(--mus-base)';
  const muscles = Object.entries(shapes).map(([id, d]) => `<g fill="${fill(id)}" data-m="${id}">${d}</g>`).join('');
  return `<g transform="translate(${ox} 0)"><g fill="var(--mus-body)">${both(SILHOUETTE)}<circle cx="100" cy="32" r="18"/><rect x="92" y="46" width="16" height="14" rx="4"/></g>${both(muscles)}<text x="100" y="412" text-anchor="middle" font-size="13" fill="var(--muted)">${label}</text></g>`;
}
export function bodySvg(primary = [], secondary = []) {
  return `<svg viewBox="0 0 420 420" class="body-illust" role="img" aria-label="鍛える部位：${primary.map(m => MUSCLE_NAME[m]).join('、')}">
    ${figure(FRONT, primary, secondary, 0, '前')}${figure(BACK, primary, secondary, 220, '後ろ')}</svg>`;
}
