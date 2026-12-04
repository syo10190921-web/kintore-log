// ヘルスケアの歩数を取り込む（iPhoneの「ショートカット」アプリから渡してもらう）
// 形式：#/steps?d=2026-12-03&n=8234  または  #/steps?s=2026-12-03:8234,2026-12-02:7012
//       クリップボードの文字（上のURL、または「2026-12-03 8234」の行）
import { ctx, route, on, go, render, toast } from './core.js';
import { esc, fmtDate, addDays, todayJST } from './util.js';
import { parseStepsText } from './stepsparse.js';
export { parseStepsText };

export const APP_URL = 'https://syo10190921-web.github.io/kintore-log/';

export async function importSteps(list) {
  const today = todayJST();
  const res = [];
  for (const { date, steps } of list) {
    if (date > today) continue;
    const d = ctx.store.ensureDay(date);
    const before = d.steps;
    d.steps = steps; d.stepsSource = 'health';
    await ctx.store.putDay(d);
    res.push({ date, steps, before });
  }
  return res;
}

route(/^\/steps$/, (m, q) => {
  const list = parseStepsText('?' + q.toString());
  const html = `<section class="card"><h2>歩数の取り込み</h2><div id="stepsres" class="small muted">取り込み中…</div>
    <button class="btn primary block" style="margin-top:10px" data-act="go" data-to="#/">ホームへ</button></section>`;
  return { title: '歩数の取り込み', back: '#/', nav: 'home', html, after: async () => {
    const r = await importSteps(list);
    history.replaceState(null, '', '#/steps-done');
    document.getElementById('stepsres').innerHTML = r.length
      ? r.map(x => `<div class="kv"><span>${fmtDate(x.date, true)}</span><span><b>${x.steps.toLocaleString()}歩</b>${x.before != null && x.before !== x.steps ? `<span class="tiny muted">（${x.before.toLocaleString()}歩から更新）</span>` : ''}</span></div>`).join('') + '<p class="tiny muted">ヘルスケアの歩数を記録しました。</p>'
      : '取り込める歩数がありませんでした。ショートカットの設定（URLの形）を確認してください。';
    if (r.length) toast(`${r.length}日分の歩数を取り込みました`);
  } };
});
route(/^\/steps-done$/, () => ({ title: '歩数の取り込み', back: '#/', nav: 'home', html: '<div class="empty">取り込みは完了しています</div><button class="btn block" data-act="go" data-to="#/">ホームへ</button>' }));

// クリップボードから（ホーム画面のアプリで使うとき）
on('steps-clip', async () => {
  let text = '';
  try { text = await navigator.clipboard.readText(); } catch { toast('クリップボードを読めませんでした。もう一度押して「ペースト」を選んでください'); return; }
  const list = parseStepsText(text);
  if (!list.length) { toast('クリップボードに歩数が見つかりませんでした（ショートカットを先に実行してください）'); return; }
  const r = await importSteps(list);
  toast(`${r.map(x => `${fmtDate(x.date)} ${x.steps.toLocaleString()}歩`).join('、')} を取り込みました`);
  ctx.ui.scrollTo = window.scrollY; render();
});

// 昨日の歩数がまだ無いときにホームに出すお知らせ
export function stepsBanner() {
  const y = addDays(todayJST(), -1);
  const d = ctx.store.day(y);
  if (d?.steps != null) return '';
  return `<div class="notice info" style="display:flex;gap:8px;align-items:center"><span style="flex:1">昨日（${fmtDate(y)}）の歩数がまだありません</span><button class="btn sm" data-act="steps-clip">📋 歩数を取り込む</button></div>`;
}

export function stepsGuideHtml() {
  const url = `${APP_URL}#/steps?d=［日付］&n=［歩数］`;
  return `<ol class="small" style="padding-left:1.3em;line-height:1.8">
    <li>iPhoneの「<b>ショートカット</b>」アプリ →「オートメーション」→「＋」→「<b>時刻</b>」→ 毎日 <b>0:30</b>、「すぐに実行」を選ぶ</li>
    <li>アクションを順に追加：
      <ul>
        <li>「<b>日付を調整</b>」：現在の日付 から <b>1日を減算</b>（＝昨日）</li>
        <li>「<b>日付をフォーマット</b>」：調整された日付、日付フォーマット「カスタム」で <code>yyyy-MM-dd</code></li>
        <li>「<b>ヘルスケアサンプルを検索</b>」：種類「歩数」、条件「開始日」が「昨日」（調整された日付と同じ日）</li>
        <li>「<b>統計を計算</b>」：ヘルスケアサンプル の「合計」</li>
        <li>「<b>テキスト</b>」：<code>${esc(url)}</code>（［日付］にフォーマット済みの日付、［歩数］に統計を変数で入れる）</li>
        <li>「<b>クリップボードにコピー</b>」：テキスト</li>
        <li>（Safariでこのアプリを使っている場合のみ）「<b>URLを開く</b>」：テキスト → 完全に自動で記録されます</li>
      </ul></li>
    <li>ホーム画面のアプリで使っている場合は、朝アプリを開いて「<b>📋 歩数を取り込む</b>」を押す（「ペースト」を許可）だけで昨日の歩数が入ります</li>
  </ol>
  <p class="tiny muted">iPhoneの仕組み上、Webアプリはヘルスケアを直接読めないため、ショートカットから渡します。ショートカットの画面の名前はiOSのバージョンで少し違うことがあります。</p>
  <div class="row"><button class="btn sm" data-act="steps-copy-url">取り込み用URLをコピー</button><button class="btn sm" data-act="steps-clip">📋 クリップボードから取り込む</button></div>`;
}
on('steps-copy-url', async () => {
  try { await navigator.clipboard.writeText(`${APP_URL}#/steps?d=&n=`); toast('コピーしました。ショートカットの「テキスト」に貼り付けて、d= と n= の後ろに変数を入れてください'); } catch { toast('コピーできませんでした'); }
});
