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
  const scale = bmp.width < 900 ? 2 : 1;
  const c = document.createElement('canvas');
  c.width = bmp.width * scale; c.height = bmp.height * scale;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(bmp, 0, 0, c.width, c.height);
  const img = g.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  let sum = 0, n = 0;
  for (let i = 0; i < d.length; i += 4 * 37) { sum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; n++; }
  const invert = sum / n < 110;
  for (let i = 0; i < d.length; i += 4) {
    let y = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    if (invert) y = 255 - y;
    d[i] = d[i + 1] = d[i + 2] = y;
  }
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
