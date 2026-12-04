// 食べ物の写真 → メニューを選んで PFC を記録（無料・半自動）
import { ctx, on, render, toast } from './core.js';
import { esc, fmtNum, uid } from './util.js';
import { MEAL_SLOTS } from './parser.js';
import { searchFoods, suggestFromText, readLabel, CHAIN_NAMES } from './foodsearch.js';
import { resizeImage } from './views-record.js';

const SLOT_LABEL = Object.fromEntries(MEAL_SLOTS.map(s => [s.id, s.label + (s.id === 'snack' ? '' : '食')]));
const r1 = (v) => v == null ? null : Math.round(v * 10) / 10;

export function slotByTime(d = new Date()) {
  const h = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Tokyo', hour: 'numeric', hour12: false }).format(d));
  if (h >= 4 && h < 10) return 'breakfast';
  if (h >= 10 && h < 15) return 'lunch';
  if (h >= 17 || h < 4) return 'dinner';
  return 'snack';
}

// 食事にメニューを足す（数値は足し算。名前は内容欄に追記）
export async function addFoodToMeal(date, slot, food, qty = 1) {
  const d = ctx.store.ensureDay(date);
  d.meals ||= {};
  const m = { ...(d.meals[slot] || {}) };
  const mul = (v) => v == null ? null : r1(v * qty);
  const item = { id: uid('fd'), name: food.name, chain: food.chain || '', src: food.src || 'custom', qty, kcal: mul(food.kcal), p: mul(food.p), f: mul(food.f), c: mul(food.c) };
  m.items = [...(m.items || []), item];
  const add = (a, b) => b == null ? a : r1((a ?? 0) + b);
  m.protein = add(m.protein, item.p); m.kcal = add(m.kcal, item.kcal); m.fat = add(m.fat, item.f); m.carb = add(m.carb, item.c);
  if (item.f == null || item.c == null || item.kcal == null) m.partial = true; // 数字が分からない料理を含む
  const label = `${item.chain && item.src !== 'custom' && !/（推定）|^(ごはん|定食|丼|麺|天ぷら|寿司|洋食|中華|肉・魚|コンビニ|小鉢・汁|飲み物)$/.test(item.chain) ? item.chain + ' ' : ''}${item.name}${qty !== 1 ? ` ×${qty}` : ''}`;
  m.text = [m.text, label].filter(Boolean).join('、');
  m.dupOk = false;
  d.meals[slot] = m;
  await ctx.store.putDay(d);
  return item;
}
export async function removeFoodFromMeal(date, slot, id) {
  const d = ctx.store.ensureDay(date);
  const m = { ...(d.meals?.[slot] || {}) };
  const it = (m.items || []).find(x => x.id === id);
  if (!it) return;
  m.items = m.items.filter(x => x.id !== id);
  const sub = (a, b) => a == null || b == null ? a : r1(Math.max(0, a - b));
  m.protein = sub(m.protein, it.p); m.kcal = sub(m.kcal, it.kcal); m.fat = sub(m.fat, it.f); m.carb = sub(m.carb, it.c);
  if (!m.items.length && !m.text?.replace(it.name, '').trim()) { m.protein = m.protein || null; }
  m.text = (m.text || '').split('、').filter(t => !t.endsWith(it.name) && !t.includes(it.name + ' ×')).join('、');
  d.meals[slot] = m;
  await ctx.store.putDay(d);
}

export function mealItemsHtml(date, slot) {
  const m = ctx.store.day(date)?.meals?.[slot];
  const items = m?.items || [];
  const pfc = (m && (m.protein != null || m.fat != null || m.carb != null)) ? `<div class="tiny muted">この食事：P ${fmtNum(m.protein ?? 0)}g・F ${m.fat != null ? fmtNum(m.fat) + 'g' : '—'}・C ${m.carb != null ? fmtNum(m.carb) + 'g' : '—'}・${m.kcal != null ? fmtNum(m.kcal, 0) + 'kcal' : '—'}</div>` : '';
  return `${items.length ? `<div class="food-items">${items.map(it => `<div class="food-item"><div><div class="small">${esc(it.name)}${it.qty !== 1 ? ` ×${it.qty}` : ''}</div><div class="tiny muted">${esc(it.chain || '')}${it.src === 'estimate' ? '・推定' : it.src === 'official' ? '・公式' : it.src === 'label' ? '・成分表示' : ''}　P${fmtNum(it.p)} F${it.f != null ? fmtNum(it.f) : '—'} C${it.c != null ? fmtNum(it.c) : '—'}・${it.kcal != null ? fmtNum(it.kcal, 0) : '—'}kcal</div></div><button class="del" data-act="food-remove" data-date="${date}" data-slot="${slot}" data-id="${esc(it.id)}" aria-label="削除">×</button></div>`).join('')}</div>` : ''}
    ${pfc}
    <div class="row wrap" style="margin-top:6px">
      <button class="btn sm" data-act="food-pick" data-date="${date}" data-slot="${slot}">🔍 メニューから追加</button>
      <label class="btn sm filebtn">📷 写真から<input type="file" accept="image/*" data-change="food-photo" data-date="${date}" data-slot="${slot}"></label>
    </div>`;
}
on('food-remove', async (el) => { await removeFoodFromMeal(el.dataset.date, el.dataset.slot, el.dataset.id); toast('削除しました'); ctx.ui.scrollTo = window.scrollY; render(); });
on('food-pick', (el) => openFoodPicker({ date: el.dataset.date, slot: el.dataset.slot }));
on('ptable', (el) => import('./protein-table.js').then(m => m.openProteinTable({ date: el.dataset.date || ctx.today(), slot: el.dataset.slot || slotByTime() })));
on('food-photo', async (el) => {
  const f = el.files?.[0]; el.value = '';
  if (f) await photoFlow(f, el.dataset.date || ctx.today(), el.dataset.slot || slotByTime());
});

// 写真を保存して、読み取り＋メニュー選択の画面を開く
export async function photoFlow(file, date, slot) {
  const blob = await resizeImage(file);
  const id = uid('ph');
  await ctx.store.putPhoto({ id, date, slot, type: blob.type || 'image/jpeg', blob, createdAt: Date.now() });
  openFoodPicker({ date, slot, photo: blob, ocrSource: file }); // 文字の読み取りは元の大きさの写真で
}

const CHIPS = ['', ...CHAIN_NAMES, '推定', '自分の登録'];
export function openFoodPicker({ date, slot, photo = null, ocrSource = null }) {
  const st = { date, slot, q: '', chain: '', qty: 1, ocr: null, label: null, sugg: [], added: 0 };
  const ov = document.createElement('div');
  ov.className = 'sheet-bg';
  const url = photo ? URL.createObjectURL(photo) : null;
  ov.innerHTML = `<div class="sheet food-sheet" role="dialog" aria-label="メニューを選ぶ">
    <div class="row"><h2 style="margin:0;font-size:18px">メニューを選ぶ</h2><span class="spacer"></span><button class="btn sm" data-close>完了</button></div>
    <div class="row wrap small" style="margin:6px 0">
      <span class="muted">記録先：</span>
      <input type="date" value="${date}" data-f="date" style="width:auto;min-height:36px;padding:4px 8px">
      <select data-f="slot" style="width:auto;min-height:36px;padding:4px 8px">${MEAL_SLOTS.map(s => `<option value="${s.id}" ${s.id === slot ? 'selected' : ''}>${SLOT_LABEL[s.id]}</option>`).join('')}</select>
    </div>
    ${url ? `<img src="${url}" alt="食事の写真" class="food-photo"><div class="ocr small muted">写真の文字を読み取り中…（栄養成分表示が写っていれば自動で記録します）</div><div class="auto"></div>` : ''}
    <div class="sugg"></div>
    <input type="search" placeholder="お店やメニュー名で検索（例：すき家 牛丼、しょうが焼）" data-f="q" style="margin-top:8px">
    <button class="btn sm" style="margin-top:6px" data-ptable>🥚 たんぱく質早見表から選ぶ（鶏むね・卵・納豆など）</button>
    <div class="chips" style="margin:8px 0">${CHIPS.map(c => `<button class="chip ${c === '' ? 'on' : ''}" data-chain="${esc(c)}">${c || 'すべて'}</button>`).join('')}</div>
    <div class="row small" style="gap:6px;margin-bottom:6px"><span class="muted">量</span>${[0.5, 1, 1.5, 2].map(q => `<button class="chip ${q === 1 ? 'on' : ''}" data-qty="${q}">×${q}</button>`).join('')}</div>
    <div class="results"></div>
    <details style="margin-top:10px"><summary>見つからないとき：自分で入力（値が分からなければ推定でOK）</summary>
      <div class="stack" style="margin-top:6px">
        <input type="text" placeholder="料理名" data-m="name">
        <div class="grid2"><input type="number" inputmode="decimal" placeholder="たんぱく質 g" data-m="p"><input type="number" inputmode="decimal" placeholder="kcal" data-m="kcal"></div>
        <div class="grid2"><input type="number" inputmode="decimal" placeholder="脂質 g" data-m="f"><input type="number" inputmode="decimal" placeholder="炭水化物 g" data-m="c"></div>
        <label class="row small"><input type="checkbox" data-m="save" checked> 次から検索に出す（自分の登録）</label>
        <button class="btn primary block" data-manual>この内容で追加</button>
      </div>
    </details>
    <p class="tiny muted" style="margin-top:8px">「公式」は各チェーンの公式サイトの公開値、「推定」は一般的な1人前から見積もった値です（個人店や、たんぱく質を公開していないお店）。</p>
  </div>`;
  document.body.appendChild(ov);
  const $ = (s) => ov.querySelector(s);
  const custom = () => ctx.store.settings.customFoods || [];
  const row = (x, i, kind) => `<div class="food-row"><div class="body"><div>${esc(x.name)}</div><div class="tiny muted">${esc(x.chain)}・<span class="${x.src === 'official' ? 'tag-official' : x.src === 'estimate' ? 'tag-est' : ''}">${x.src === 'official' ? '公式' : x.src === 'estimate' ? '推定' : x.src === 'label' ? '成分表示' : '自分の登録'}</span>　P ${fmtNum(x.p)}g・F ${x.f != null ? fmtNum(x.f) + 'g' : '—'}・C ${x.c != null ? fmtNum(x.c) + 'g' : '—'}・${x.kcal != null ? fmtNum(x.kcal, 0) : '—'}kcal</div></div><button class="btn sm primary" data-add="${kind}:${i}">追加</button></div>`;
  let results = [];
  const resetQty = () => { st.qty = 1; ov.querySelectorAll('[data-qty]').forEach(c => c.classList.toggle('on', c.dataset.qty === '1')); };
  const draw = () => {
    results = searchFoods(st.q, { chain: st.chain, custom: custom(), limit: 50 });
    $('.results').innerHTML = results.map((x, i) => row(x, i, 'r')).join('') || '<div class="empty">見つかりません。下の「自分で入力」から追加できます</div>';
    const sug = [...(st.label ? [st.label] : []), ...st.sugg];
    $('.sugg').innerHTML = sug.length ? `<h3 style="margin:8px 0 4px">写真から見つかった候補</h3>${sug.map((x, i) => row(x, i, 's')).join('')}` : '';
  };
  draw();
  ov.addEventListener('input', (e) => { if (e.target.dataset.f === 'q') { st.q = e.target.value; draw(); } });
  ov.addEventListener('change', (e) => { const f = e.target.dataset.f; if (f === 'date' && e.target.value) st.date = e.target.value; if (f === 'slot') st.slot = e.target.value; });
  ov.addEventListener('click', async (e) => {
    const t = e.target;
    if (t === ov || t.closest('[data-close]')) { ov.remove(); if (url) URL.revokeObjectURL(url); render(); return; }
    const chip = t.closest('[data-chain]');
    if (chip) { st.chain = chip.dataset.chain; ov.querySelectorAll('[data-chain]').forEach(c => c.classList.toggle('on', c === chip)); draw(); return; }
    if (t.closest('[data-undo-auto]') && st.autoItem) {
      const { date: d, slot: sl } = st.autoWhere;
      await removeFoodFromMeal(d, sl, st.autoItem.id); st.autoItem = null;
      $('.auto').innerHTML = '<div class="notice warn" style="margin-top:8px">自動の記録を取り消しました</div>'; return;
    }
    if (t.closest('[data-double]') && st.autoItem) {
      const it = st.autoItem;
      await addFoodToMeal(st.autoWhere.date, st.autoWhere.slot, { name: '栄養成分表示（写真）2個目', chain: it.chain, src: 'label', kcal: it.kcal, p: it.p, f: it.f, c: it.c }, 1);
      t.closest('[data-double]').textContent = '2個目も記録しました'; t.closest('[data-double]').disabled = true; return;
    }
    if (t.closest('[data-ptable]')) { import('./protein-table.js').then(m => m.openProteinTable({ date: st.date, slot: st.slot })); return; }
    const q = t.closest('[data-qty]');
    if (q) { st.qty = Number(q.dataset.qty); ov.querySelectorAll('[data-qty]').forEach(c => c.classList.toggle('on', c === q)); return; }
    const a = t.closest('[data-add]');
    if (a) {
      const [kind, i] = a.dataset.add.split(':');
      const sug = [...(st.label ? [st.label] : []), ...st.sugg];
      const food = kind === 's' ? sug[Number(i)] : results[Number(i)];
      await addFoodToMeal(st.date, st.slot, food, st.qty);
      st.added++; toast(`${SLOT_LABEL[st.slot]}に「${food.name}」${st.qty !== 1 ? ` ×${st.qty}` : ''}を追加しました（P ${fmtNum(food.p * st.qty)}g）`);
      a.textContent = '追加済み'; a.classList.remove('primary');
      resetQty();
      return;
    }
    if (t.closest('[data-manual]')) {
      const v = (k) => ov.querySelector(`[data-m=${k}]`);
      const num = (k) => { const s = v(k).value.trim(); return s === '' ? null : Number(s); };
      const name = v('name').value.trim();
      if (!name || num('p') == null) { toast('料理名とたんぱく質を入れてください（分からなければ推定でOK）'); return; }
      const food = { name, chain: '自分の登録', src: 'custom', p: num('p'), kcal: num('kcal'), f: num('f'), c: num('c') };
      if (v('save').checked) { const s = ctx.store.settings; s.customFoods = [{ name, chain: '自分の登録', p: food.p, kcal: food.kcal, f: food.f, c: food.c }, ...(s.customFoods || []).filter(x => x.name !== name)]; await ctx.store.saveSettings(); }
      await addFoodToMeal(st.date, st.slot, food, st.qty);
      toast(`「${name}」を追加しました`); v('name').value = ''; resetQty(); draw();
    }
  });
  if (photo) {
    import('./ocr.js').then(({ ocrImage }) => ocrImage(ocrSource || photo)).then(async (text) => {
      st.sugg = suggestFromText(text, custom());
      const lab = readLabel(text);
      const el = $('.ocr');
      if (lab && lab.p != null) {
        // 栄養成分表示が読めたら、確認なしでそのまま記録（取り消しできる）
        const notes = [lab.basis, lab.calc.length ? `${lab.calc.join('・')}はカロリーからの計算値` : ''].filter(Boolean).join('・');
        const food = { name: '栄養成分表示（写真）', chain: notes || '写真から読み取り', src: 'label', kcal: lab.kcal, p: lab.p, f: lab.f, c: lab.c };
        const item = await addFoodToMeal(st.date, st.slot, food, 1);
        st.autoItem = item; st.autoWhere = { date: st.date, slot: st.slot };
        $('.auto').innerHTML = `<div class="notice good" style="margin-top:8px">✅ 栄養成分表示を読み取って、${SLOT_LABEL[st.slot]}に自動で記録しました<br><b>P ${fmtNum(lab.p)}g・F ${lab.f != null ? fmtNum(lab.f) + 'g' : '—'}・C ${lab.c != null ? fmtNum(lab.c) + 'g' : '—'}・${lab.kcal != null ? fmtNum(lab.kcal, 0) + 'kcal' : '—'}</b>${notes ? `<div class="tiny">${esc(notes)}</div>` : ''}<div class="row wrap" style="margin-top:6px"><button class="btn sm" data-undo-auto>取り消す</button><button class="btn sm" data-double>2個（2袋）食べた</button></div></div>`;
        if (el) el.textContent = '数字が写真と違うときは「取り消す」を押して、下の「自分で入力」で直してください。';
      } else if (el) {
        el.textContent = st.sugg.length ? '写真の文字から候補を見つけました。合っていれば「追加」を押してください。' : '写真から栄養成分表示やメニュー名は読み取れませんでした。下で検索して選んでください。';
      }
      if (el) {
        if (text.trim()) el.insertAdjacentHTML('afterend', `<details class="tiny muted"><summary>読み取った文字</summary><pre class="raw ocr-raw">${esc(text)}</pre></details>`);
      }
      draw();
    }).catch(() => { const el = $('.ocr'); if (el) el.textContent = '写真の文字は読み取れませんでした。下で検索して選んでください。'; });
  }
  setTimeout(() => { if (!photo) $('[data-f=q]').focus(); }, 50);
}
