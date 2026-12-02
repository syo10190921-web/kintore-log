// たんぱく質含有量の早見表（日本食品標準成分表（八訂）などの一般的な値をもとにした目安。製品・調理で変わります）
// [分類, 食品, 100gあたりたんぱく質g, 100gあたりkcal, 1食の目安量の説明, 目安量のg]
import { ctx, toast } from './core.js';
import { esc, fmtNum } from './util.js';
import { addFoodToMeal } from './views-food.js';

export const PROTEIN_TABLE = [
  ['肉', '鶏むね肉（皮なし）', 23.3, 105, '1枚の半分', 150],
  ['肉', '鶏むね肉（皮つき）', 21.3, 133, '1枚の半分', 150],
  ['肉', '鶏ささみ', 23.9, 98, '2本', 100],
  ['肉', '鶏もも肉（皮なし）', 19.0, 113, '1枚の半分', 125],
  ['肉', '鶏もも肉（皮つき）', 16.6, 190, '1枚の半分', 125],
  ['肉', 'サラダチキン', 23.0, 110, '1個', 110],
  ['肉', '豚ヒレ', 22.2, 118, '1人前', 100],
  ['肉', '豚ロース', 19.3, 248, 'しょうが焼き1人前', 100],
  ['肉', '豚もも', 20.5, 171, '1人前', 100],
  ['肉', '豚バラ', 14.4, 366, '1人前', 100],
  ['肉', '牛もも（赤身）', 21.3, 130, 'ステーキ1枚', 150],
  ['肉', '牛肩ロース', 16.2, 295, '焼肉1人前', 100],
  ['肉', '牛ひき肉', 17.1, 251, '1人前', 100],
  ['肉', '牛100％ハンバーグ（焼いたもの）', 15.0, 260, '1個', 150],
  ['肉', '合いびきハンバーグ（惣菜）', 13.0, 200, '1個', 120],
  ['肉', 'ロースハム', 18.6, 211, '2枚', 20],
  ['肉', 'ウインナー', 11.5, 319, '2本', 40],
  ['肉', 'ベーコン', 12.9, 400, '2枚', 30],
  ['魚', 'まぐろ赤身（刺身）', 26.4, 115, '刺身6切れ', 80],
  ['魚', 'かつお（刺身）', 25.8, 108, '刺身6切れ', 80],
  ['魚', '鮭（焼き）', 29.1, 160, '1切れ', 70],
  ['魚', 'さば（焼き）', 25.2, 264, '半身', 100],
  ['魚', 'ぶり', 21.4, 222, '1切れ', 80],
  ['魚', 'たら', 17.6, 72, '1切れ', 90],
  ['魚', 'えび', 19.6, 82, '5尾', 75],
  ['魚', 'いか', 17.9, 76, '1人前', 80],
  ['魚', 'ツナ缶（水煮）', 16.0, 70, '1缶', 70],
  ['魚', 'さば缶（水煮）', 20.9, 174, '1缶', 190],
  ['魚', 'しらす干し', 24.5, 124, '大さじ2', 10],
  ['魚', 'かにかま', 12.1, 89, '3本', 30],
  ['卵・乳', '卵', 12.2, 142, '1個', 50],
  ['卵・乳', 'ゆで卵', 12.5, 134, '1個', 50],
  ['卵・乳', '牛乳', 3.3, 61, 'コップ1杯（200ml）', 206],
  ['卵・乳', 'ヨーグルト（無糖）', 3.6, 56, '1個', 100],
  ['卵・乳', 'ギリシャヨーグルト（無脂肪）', 10.0, 60, '1個', 100],
  ['卵・乳', 'プロセスチーズ', 22.7, 313, '1枚', 18],
  ['卵・乳', 'カッテージチーズ', 13.3, 99, '大さじ2', 30],
  ['卵・乳', 'プロテイン（ホエイ）', 75.0, 390, '1杯', 28],
  ['大豆', '納豆', 16.5, 184, '1パック', 45],
  ['大豆', '木綿豆腐', 7.0, 73, '1/2丁', 150],
  ['大豆', '絹ごし豆腐', 5.3, 56, '1/2丁', 150],
  ['大豆', '厚揚げ', 10.7, 143, '1/2枚', 100],
  ['大豆', '豆乳（無調整）', 3.6, 44, 'コップ1杯（200ml）', 210],
  ['大豆', '枝豆', 11.7, 125, '1皿', 70],
  ['大豆', '大豆ミート（乾燥）', 46.0, 340, '1食', 30],
  ['ナッツ', 'アーモンド', 19.6, 609, '20粒', 25],
  ['ナッツ', 'くるみ', 14.6, 713, 'ひとつかみ', 25],
  ['ナッツ', 'カシューナッツ', 19.8, 591, 'ひとつかみ', 25],
  ['ナッツ', 'ピーナッツ', 25.0, 613, 'ひとつかみ', 25],
  ['ナッツ', 'ミックスナッツ', 20.0, 610, 'ひとつかみ', 25],
  ['主食', 'ごはん', 2.5, 156, '茶碗1杯', 150],
  ['主食', 'ごはん（大盛）', 2.5, 156, '丼1杯', 250],
  ['主食', '食パン', 8.9, 248, '6枚切り1枚', 60],
  ['主食', 'オートミール', 13.7, 350, '1食', 30],
  ['主食', 'うどん（ゆで）', 2.6, 95, '1玉', 250],
  ['主食', 'そば（ゆで）', 4.8, 130, '1玉', 200],
  ['主食', 'パスタ（ゆで）', 5.8, 150, '1人前', 250],
  ['主食', '中華麺（ゆで）', 4.9, 133, '1玉', 200],
  ['野菜・その他', 'ブロッコリー', 5.4, 37, '1/4株', 80],
  ['野菜・その他', 'ほうれん草', 2.2, 18, '1/4束', 70],
  ['野菜・その他', 'じゃがいも', 1.8, 59, '1個', 135],
  ['野菜・その他', 'バナナ', 1.1, 93, '1本', 100],
];
const CATS = ['すべて', '肉', '魚', '卵・乳', '大豆', 'ナッツ', '主食', '野菜・その他'];

export function openProteinTable({ date = ctx.today(), slot = null } = {}) {
  const st = { cat: 'すべて', sort: 'serving', q: '' };
  const ov = document.createElement('div');
  ov.className = 'sheet-bg';
  ov.innerHTML = `<div class="sheet" role="dialog" aria-label="たんぱく質早見表">
    <div class="row"><h2 style="margin:0;font-size:18px">🥚 たんぱく質早見表</h2><span class="spacer"></span><button class="btn sm" data-close>閉じる</button></div>
    <input type="search" placeholder="食品名で探す（例：鶏、卵、納豆）" data-q style="margin-top:8px">
    <div class="chips" style="margin:8px 0">${CATS.map(c => `<button class="chip ${c === 'すべて' ? 'on' : ''}" data-cat="${c}">${c}</button>`).join('')}</div>
    <div class="chips" style="margin-bottom:6px">
      <button class="chip on" data-sort="serving">↓ 1食あたり多い順</button><button class="chip" data-sort="per100">↓ 100gあたり多い順</button><button class="chip" data-sort="lean">高たんぱく・低カロリー順</button></div>
    <div class="ptable"></div>
    <p class="tiny muted" style="margin-top:8px">日本食品標準成分表（八訂）などの一般的な値をもとにした目安です。製品や調理法で変わります（市販品はパッケージの表示を優先してください）。「1食」の量は一般的な目安量です。${slot ? '「追加」でその食事に記録できます。' : ''}</p>
  </div>`;
  document.body.appendChild(ov);
  const draw = () => {
    let rows = PROTEIN_TABLE.filter(r => (st.cat === 'すべて' || r[0] === st.cat) && (!st.q || r[1].includes(st.q)));
    const sv = (r) => r[2] * r[5] / 100;
    if (st.sort === 'serving') rows = [...rows].sort((a, b) => sv(b) - sv(a));
    if (st.sort === 'per100') rows = [...rows].sort((a, b) => b[2] - a[2]);
    if (st.sort === 'lean') rows = [...rows].sort((a, b) => (b[2] * 4 / b[3]) - (a[2] * 4 / a[3]));
    ov.querySelector('.ptable').innerHTML = `<table class="tbl ptbl"><tr><th>食品</th><th class="num">100g</th><th class="num">1食の目安</th>${slot ? '<th></th>' : ''}</tr>
      ${rows.map(r => { const i = PROTEIN_TABLE.indexOf(r); const p = sv(r), k = r[3] * r[5] / 100;
        return `<tr><td>${esc(r[1])}<div class="tiny muted">${esc(r[0])}</div></td><td class="num"><b>${fmtNum(r[2])}g</b><div class="tiny muted">${r[3]}kcal</div></td><td class="num"><b class="pbig">${fmtNum(p)}g</b><div class="tiny muted">${esc(r[4])}（${r[5]}g）・${fmtNum(k, 0)}kcal</div></td>${slot ? `<td><button class="btn sm" data-add="${i}">追加</button></td>` : ''}</tr>`; }).join('')}</table>`;
  };
  draw();
  ov.addEventListener('input', (e) => { if (e.target.matches('[data-q]')) { st.q = e.target.value.trim(); draw(); } });
  ov.addEventListener('click', async (e) => {
    const t = e.target;
    if (t === ov || t.closest('[data-close]')) { ov.remove(); return; }
    const c = t.closest('[data-cat]'); if (c) { st.cat = c.dataset.cat; ov.querySelectorAll('[data-cat]').forEach(x => x.classList.toggle('on', x === c)); draw(); return; }
    const s = t.closest('[data-sort]'); if (s) { st.sort = s.dataset.sort; ov.querySelectorAll('[data-sort]').forEach(x => x.classList.toggle('on', x === s)); draw(); return; }
    const a = t.closest('[data-add]');
    if (a && slot) {
      const r = PROTEIN_TABLE[Number(a.dataset.add)];
      const f = r[5] / 100;
      await addFoodToMeal(date, slot, { name: `${r[1]}（${r[4]}・${r[5]}g）`, chain: '早見表', src: 'estimate', p: r[2] * f, kcal: r[3] * f, f: null, c: null }, 1);
      toast(`「${r[1]}」を追加しました（P ${fmtNum(r[2] * f)}g）`); a.textContent = '追加済み';
    }
  });
}
