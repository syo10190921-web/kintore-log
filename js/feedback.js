// 体型写真の自動フィードバック（記録から作る。写真の見た目そのものは判定しない）
import { dateNum, addDays, round, fmtNum, fmtMD } from './util.js';
import { nutrition, setCount } from './stats.js';

const BIG = [['胸', ['胸']], ['背中', ['背中']], ['肩', ['肩']], ['脚', ['脚']], ['腕', ['二頭', '三頭']], ['お腹', ['腹筋', '体幹']]];
const KEY_LOOKS = [
  { label: '肩の横（肩幅）', ex: ['ラテラルライズ', 'サイドレイズ'], tip: 'ラテラルライズ・サイドレイズ' },
  { label: '胸の上部', ex: ['インクラインチェストプレス'], tip: 'インクラインチェストプレス' },
  { label: '背中の広がり', ex: ['ラットプルダウン', '懸垂'], tip: 'ラットプルダウン' },
];

function weightAround(points, date, { before = 14, after = 0 } = {}) {
  const n = dateNum(date);
  const cand = points.filter(p => { const d = dateNum(p.date); return d <= n + after && d >= n - before; });
  return cand.sort((a, b) => Math.abs(dateNum(a.date) - n) - Math.abs(dateNum(b.date) - n) || b.date.localeCompare(a.date))[0] || null;
}

/**
 * date：この写真の日付 / prevDate：ひとつ前の体型写真の日付（なければ28日前から）
 * 戻り値：{ period:{from,to,days}, headline, items:[{icon, head, text}] }
 */
export function bodyFeedback({ date, prevDate, days, workouts, info, settings }) {
  const from = prevDate && prevDate < date ? prevDate : addDays(date, -28);
  const span = Math.max(1, dateNum(date) - dateNum(from));
  const weeks = span / 7;
  const inRange = (d) => d > from && d <= date;
  const items = [];
  const head = [];

  // 体重
  const points = days.filter(d => d.weight != null).map(d => ({ date: d.date, w: d.weight })).sort((a, b) => a.date.localeCompare(b.date));
  const w0 = weightAround(points, from, { before: 14, after: 7 }), w1 = weightAround(points, date, { before: 14 });
  const target = settings.targetWeight || 73;
  if (w0 && w1 && w0.date !== w1.date) {
    const diff = round(w1.w - w0.w, 2);
    const perWeek = diff / Math.max(1, (dateNum(w1.date) - dateNum(w0.date)) / 7);
    head.push(`体重 ${diff >= 0 ? '+' : ''}${fmtNum(diff, 2)}kg`);
    let text = `${fmtMD(w0.date)} ${fmtNum(w0.w, 2)}kg → ${fmtMD(w1.date)} ${fmtNum(w1.w, 2)}kg（週あたり ${perWeek >= 0 ? '+' : ''}${fmtNum(perWeek, 2)}kg）。`;
    if (perWeek < 0.1) text += '筋肉を付けながら増やすには、週+0.2〜0.3kgが目安です。食べる量を1日+200〜300kcal（例：ご飯半膳とナッツひとつかみ）増やしましょう。';
    else if (perWeek <= 0.4) text += '筋肉を付けながら増やすのにちょうどいいペースです。この食事量を続けましょう。';
    else text += 'ペースが速めです。脂肪も増えやすいので、間食や油ものを少し減らして週+0.2〜0.3kgに近づけましょう。';
    if (w1.w < target) text += `目標${fmtNum(target, 2)}kgまであと${fmtNum(round(target - w1.w, 2), 2)}kg（週+0.25kgなら約${Math.ceil((target - w1.w) / 0.25)}週）。`;
    items.push({ icon: '⚖️', head: '体重', text });
  } else {
    items.push({ icon: '⚖️', head: '体重', text: 'この期間の始めと終わりの体重の記録が足りないため、比べられません（データ不足）。週2〜3回、朝に量ると変化が分かります。' });
  }

  // トレーニング
  const done = workouts.filter(e => e.status === 'done' && e.sets?.length && inRange(e.date));
  const sessions = new Set(done.map(e => e.date)).size;
  const perW = sessions / weeks;
  head.push(`トレーニング ${sessions}回`);
  const partDays = BIG.map(([name, parts]) => [name, new Set(done.filter(e => parts.includes(e.part)).map(e => e.date)).size]);
  const missing = partDays.filter(([n, c]) => c === 0 && ['胸', '背中', '肩', '脚'].includes(n)).map(([n]) => n);
  let ttext = `${span}日間で${sessions}回（週${fmtNum(perW, 1)}回）。部位別：${partDays.map(([n, c]) => `${n}${c}`).join('・')}回。`;
  if (sessions === 0) ttext = `${span}日間、筋トレの記録がありません。まずは週2回を目標に、ホームの「次のメニュー」から始めましょう。`;
  else if (perW < 1.5) ttext += '筋肉を増やすには週2回以上が目安です。1回2〜3種目でいいので回数を増やしましょう。';
  else ttext += '頻度は十分です。';
  if (sessions && missing.length) ttext += `${missing.join('・')}をこの期間やっていません。大きい部位を回すと、体全体が大きく見えるようになります。`;
  items.push({ icon: '🏋️', head: 'トレーニング', text: ttext });

  // 伸び（自己ベスト）
  const pbs = [];
  for (const e of done) {
    const inf = info?.get(e.id);
    if (!inf) continue;
    if (inf.pbWeight) pbs.push(`${e.exercise}（最高重量更新）`);
    for (const p of inf.pbReps || []) pbs.push(`${e.exercise} ${fmtNum(p.w, 2)}${e.unit}で${p.reps}回`);
  }
  head.push(`自己ベスト ${pbs.length}回`);
  items.push({ icon: '📈', head: '伸び', text: pbs.length ? `自己ベストを${pbs.length}回更新：${pbs.slice(0, 4).join('、')}${pbs.length > 4 ? ' など' : ''}。重量か回数が伸びていて、トレーニングがうまく進んでいます。` : (sessions ? 'この期間は自己ベストの更新がありませんでした。「次のメニュー」の目標（前回より少し多い内容）に挑戦しましょう。' : '記録がないため判定できません。') });

  // 見た目の重点
  const lacking = KEY_LOOKS.filter(k => !done.some(e => k.ex.includes(e.exercise)));
  items.push({ icon: '🎯', head: '見た目の重点', text: lacking.length ? `いい体に見せる効果が大きい ${lacking.map(k => k.label).join('・')} の種目をこの期間やっていません。次の期間は ${lacking.map(k => k.tip).join('、')} を入れましょう。` : '肩の横・胸の上部・背中の広がりの種目をすべてやっています。この調子で重量を伸ばしましょう。' });

  // 食事
  const dlist = days.filter(d => inRange(d.date));
  const nut = dlist.map(d => nutrition(d, settings.checklist)).filter(n => n.any && n.proteinKnown);
  const weightNow = w1?.w || points.at(-1)?.w;
  const pTarget = settings.proteinTarget || (weightNow ? Math.round(weightNow * 1.6) : null);
  if (nut.length >= 3) {
    const avg = round(nut.reduce((a, n) => a + n.protein, 0) / nut.length, 1);
    let text = `食事を記録した${nut.length}日の、記録済みたんぱく質の平均は${fmtNum(avg)}g/日。`;
    if (pTarget) text += avg >= pTarget ? `目安（${pTarget}g）に届いています。` : `目安（${pTarget}g${settings.proteinTarget ? '' : '＝体重×1.6g'}）まで約${fmtNum(pTarget - avg)}g足りません。卵・納豆・鶏肉・プロテインをもう1回足しましょう。`;
    items.push({ icon: '🍚', head: '食事', text });
  } else {
    items.push({ icon: '🍚', head: '食事', text: `この期間の食事の記録が${nut.length}日しかなく、判断できません（データ不足）。食事チェックをタップするだけでいいので、毎日つけましょう。` });
  }

  return { period: { from, to: date, days: span }, headline: head.join('・'), items };
}
