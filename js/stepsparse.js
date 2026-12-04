// 歩数の文字（ショートカットのURL・コピーした文字）を読む（UIから独立。Nodeでテスト可能）
export function parseStepsText(text) {
  const out = [];
  const t = String(text || '').normalize('NFKC');
  const add = (d, n) => {
    const num = Number(String(n).replace(/[,\s]/g, ''));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !Number.isFinite(num) || num < 0 || num > 200000) return;
    out.push({ date: d, steps: Math.round(num) });
  };
  let m;
  const q = t.match(/[?&](?:d=([\d-]+)&n=([\d.,]+)|s=([^&#\s]+))/);
  if (q) {
    if (q[1]) add(q[1], q[2]);
    if (q[3]) for (const part of decodeURIComponent(q[3]).split(',')) { const [d, n] = part.split(':'); add(d, n); }
  }
  if (!out.length) {
    const re = /(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})日?[^\d\n]{0,8}?([\d,]+(?:\.\d+)?)\s*歩?/g;
    while ((m = re.exec(t))) add(`${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`, m[4]);
  }
  const seen = new Map();
  for (const x of out) seen.set(x.date, x);
  return [...seen.values()];
}

