// スクショの文字読み取り（端末内で処理。外部サービスには送らない）
let workerP = null;
let progressCb = null;

function loadScript(src) {
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = src; s.onload = res; s.onerror = () => rej(new Error('読み取り機能を読み込めませんでした'));
    document.head.appendChild(s);
  });
}
const abs = (p) => new URL(p, location.href).href;

async function getWorker() {
  if (!window.Tesseract) await loadScript(abs('vendor/tesseract/tesseract.min.js'));
  if (!workerP) {
    workerP = window.Tesseract.createWorker(['jpn', 'eng'], 1, {
      workerPath: abs('vendor/tesseract/worker.min.js'),
      corePath: abs('vendor/tesseract/'),
      langPath: abs('vendor/tesseract/lang'),
      gzip: true,
      logger: (m) => progressCb?.(m),
    }).catch(e => { workerP = null; throw e; });
  }
  return workerP;
}

// 白黒にして、暗い背景（ダークモードのスクショ）なら反転、小さい画像は拡大
async function prepare(file) {
  const bmp = await createImageBitmap(file);
  const long = Math.max(bmp.width, bmp.height);
  const scale = bmp.width < 900 ? 2 : long > 2600 ? 2600 / long : 1; // 小さい画像は拡大、大きい写真は読み取りやすい大きさに
  const c = document.createElement('canvas');
  c.width = bmp.width * scale; c.height = bmp.height * scale;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(bmp, 0, 0, c.width, c.height);
  const img = g.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  let sum = 0, n = 0;
  for (let i = 0; i < d.length; i += 4 * 37) { sum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; n++; }
  const invert = sum / n < 110;
  // 白黒にして、写真の暗い・薄い部分のコントラストを広げる（明るさの上下1%を切って伸ばす）
  const hist = new Array(256).fill(0); const ys = new Uint8ClampedArray(d.length / 4);
  for (let i = 0, j = 0; i < d.length; i += 4, j++) {
    let y = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    if (invert) y = 255 - y;
    ys[j] = y; hist[ys[j]]++;
  }
  const total = ys.length; let lo = 0, hi = 255, acc = 0;
  for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc > total * 0.01) { lo = v; break; } }
  acc = 0; for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc > total * 0.01) { hi = v; break; } }
  // ほぼ白い画面（スクショ）などで明るさの幅が狭いときは、伸ばすと文字が消えるので伸ばさない
  if (hi - lo < 80) { lo = 0; hi = 255; }
  const span = Math.max(1, hi - lo);
  for (let i = 0, j = 0; i < d.length; i += 4, j++) { const y = (ys[j] - lo) * 255 / span; d[i] = d[i + 1] = d[i + 2] = y; }
  g.putImageData(img, 0, 0);
  return c;
}

export async function ocrImage(file, onProgress) {
  progressCb = onProgress;
  onProgress?.({ status: '準備中' });
  const w = await getWorker();
  const canvas = await prepare(file);
  const { data } = await w.recognize(canvas);
  progressCb = null;
  return data.text || '';
}
