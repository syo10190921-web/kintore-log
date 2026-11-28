// OCR（画像の文字読み取り）結果の補正。UIから独立（Nodeでテスト可能）。
const JP = '\\u3040-\\u30ff\\u3400-\\u9fff\\uff66-\\uff9f々ー';
const RE_JP_SPACE = new RegExp(`([${JP}])\\s+(?=[${JP}])`, 'g');

const stripMarks = (s) => s.normalize('NFD').replace(/[゙゚]/g, '').normalize('NFC');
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
// 既知の種目名にいちばん近いものへ寄せる（似ていなければそのまま）
export function closestName(name, names) {
  const n = name.replace(/\s+/g, '');
  if (!n || names.includes(n)) return n;
  let best = null, bd = Infinity;
  for (const c of names) {
    const d = Math.min(lev(n, c), lev(stripMarks(n), stripMarks(c)) + 0.5);
    if (d < bd) { bd = d; best = c; }
  }
  const limit = Math.max(1, Math.floor(Math.max(n.length, best?.length || 0) * 0.3));
  return best && bd <= limit ? best : n;
}

export function cleanOcrText(text, names = []) {
  const lines = String(text || '').normalize('NFKC').split(/\r?\n/);
  const out = [];
  for (let line of lines) {
    line = line.replace(RE_JP_SPACE, '$1').replace(RE_JP_SPACE, '$1').trim();
    if (!line) continue;
    // 日付まわりの空白（「11 月 28 日 ( 土 )」→「11月28日(土)」）
    line = line.replace(/(\d)\s*([年月日/])\s*(?=\d|\(|$|\s)/g, '$1$2').replace(/\(\s*([^)\s]+)\s*\)/g, '($1)').replace(/(日|\))\s*\(/g, '$1(');
    // 「回」の誤読（@ [@] 口 など）
    line = line.replace(/(\d)\s*(?:\[@\]|\(@\)|@|口|囗|国|固|図|吉|ロ)(?=\s*(?:[x×*X]|[、,]|$))/g, '$1回');
    // 単位の誤読（Ib / 1b → lb、kq / Kg → kg）
    line = line.replace(/(\d)\s*(?:Ib|1b|IB|lB|Lb)(?![a-wyz])/g, '$1lb').replace(/(\d)\s*(?:kq|Kg|KG|k9)(?![a-wyz])/g, '$1kg');
    // 数字に混ざった O / l
    line = line.replace(/(\d)[Oo](?=\s*(?:kg|lb|回|[x×]|\.\d))/g, '$10').replace(/\b[lI](\d)(?=\s*(?:kg|lb|回))/g, '1$1');
    line = line.replace(/(\d)\s+(?=\d*\s*(?:kg|lb)\b)/g, (m, d) => d); // 「4 7kg」→「47kg」
    line = line.replace(/(\d)\s*[xX×*]\s*(?=\d)/g, '$1 × ').replace(/(kg|lb|回|秒|\))\s*[xX×*]\s*/g, '$1 × ');
    line = line.replace(/\s*回/g, '回');
    // 行頭の「●」の誤読（se / es / e / o / • など）→ ●
    const m = line.match(/^(?:[A-Za-z@•·・◦○◯〇]{1,3}\s*|[●■◆])\s*([゠-ヿー][^\d]*)$/);
    if (m) {
      const name = m[1].trim();
      const at = name.match(/^(.*?)\s*@\s*(.+)$/);
      line = '●' + (at ? `${closestName(at[1], names)}@${at[2]}` : closestName(name, names));
      out.push(line); continue;
    }
    // 「マルチブレス 55kg × 10回」のような行は先頭の種目名を寄せる
    const inl = line.match(/^([゠-ヿー]{3,})\s*(?=\d)/);
    if (inl) { const fixed = closestName(inl[1], names); if (fixed !== inl[1]) line = fixed + ' ' + line.slice(inl[0].length); }
    // 数字がなくカタカナだけの行（種目名だけ）も寄せる
    if (/^[゠-ヿー]{3,}$/.test(line)) { const fixed = closestName(line, names); if (fixed !== line && names.includes(fixed)) line = '●' + fixed; }
    out.push(line);
  }
  return out.join('\n');
}
