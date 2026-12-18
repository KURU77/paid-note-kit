// 画面に依存しない計算。ブラウザでは window.Core、node では require で使う。
(function (root) {
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  // 初期データ（defaults.js）から、保存する形を作る
  function initialState(d) {
    return {
      version: 1,
      tipCats: [...d.tipCats],
      tips: d.tips.map(([cat, text, src]) => ({ id: uid(), cat, text, src: src || '' })),
      checks: d.checks.map((text) => ({ id: uid(), text })),
      ideaTags: [...d.ideaTags],
      plans: [],
      ideas: [],
      money: [],
      incomeLine: d.incomeLine,
    };
  }

  // 読み込んだデータに足りない項目を補う（古い書き出しや手で直したファイルでも開けるように）
  function normalize(s, d) {
    const base = initialState(d);
    if (!s || typeof s !== 'object') return base;
    const arr = (v, fb) => (Array.isArray(v) ? v : fb);
    return {
      version: 1,
      tipCats: arr(s.tipCats, base.tipCats),
      tips: arr(s.tips, base.tips),
      checks: arr(s.checks, base.checks),
      ideaTags: arr(s.ideaTags, base.ideaTags),
      plans: arr(s.plans, []).map((p) => ({ checked: {}, ...p })),
      ideas: arr(s.ideas, []),
      money: arr(s.money, []),
      incomeLine: Number.isFinite(s.incomeLine) ? s.incomeLine : base.incomeLine,
    };
  }

  // 公開前チェックの進み具合（テンプレートにある項目だけ数える）
  function checkProgress(plan, checks) {
    const done = checks.filter((c) => plan.checked && plan.checked[c.id]).length;
    return { done, total: checks.length };
  }

  // ある年の売上・経費・所得の目安
  function yearSummary(money, year) {
    const ys = String(year);
    let sales = 0, cost = 0;
    for (const m of money) {
      if (!m.date || !m.date.startsWith(ys)) continue;
      const a = Number(m.amount) || 0;
      if (m.kind === '経費') cost += a; else sales += a;
    }
    return { sales, cost, income: sales - cost };
  }

  // 記録のある年（新しい順）。今年は記録がなくても入れる
  function years(money, thisYear) {
    const set = new Set([thisYear]);
    for (const m of money) if (/^\d{4}/.test(m.date || '')) set.add(Number(m.date.slice(0, 4)));
    return [...set].sort((a, b) => b - a);
  }

  // 公開予定日の近い順。日付のないものは後ろ、公開済みはさらに後ろ
  function sortPlans(plans) {
    const rank = (p) => (p.status === '公開済み' ? 2 : p.date ? 0 : 1);
    return [...plans].sort((a, b) => rank(a) - rank(b) || (a.date || '').localeCompare(b.date || '') || (b.created || 0) - (a.created || 0));
  }

  const api = { uid, initialState, normalize, checkProgress, yearSummary, years, sortPlans };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Core = api;
})(this);
