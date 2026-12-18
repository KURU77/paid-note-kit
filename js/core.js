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
      studyCats: [...d.studyCats],
      series: [],
      sessions: [],
      timer: null,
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
      studyCats: arr(s.studyCats, base.studyCats),
      series: arr(s.series, []).map((x) => ({ needs: [], ...x })),
      sessions: arr(s.sessions, []),
      timer: s.timer && Number.isFinite(s.timer.start) ? s.timer : null,
      plans: arr(s.plans, []).map((p) => ({ checked: {}, ...p })),
      ideas: arr(s.ideas, []),
      money: arr(s.money, []),
      incomeLine: Number.isFinite(s.incomeLine) ? s.incomeLine : base.incomeLine,
      seedVersion: Number(s.seedVersion) || 0,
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

  // 別のデータを今の記録に足す。同じ id のものは足さない（同じファイルを二度読んでも増えない）
  const MERGE_KEYS = ['series', 'plans', 'ideas', 'sessions', 'money', 'tips'];
  function merge(s, add) {
    const added = {};
    for (const k of MERGE_KEYS) {
      if (!Array.isArray(add && add[k])) continue;
      const have = new Set(s[k].map((x) => x.id));
      const fresh = add[k].filter((x) => x && x.id && !have.has(x.id));
      s[k].push(...fresh.map((x) => (k === 'series' ? { needs: [], ...x } : k === 'plans' ? { checked: {}, ...x } : x)));
      if (fresh.length) added[k] = fresh.length;
    }
    return added;
  }

  // 初期データ（連載の予定など）を、まだ入れていない版のときだけ足す
  function applySeed(s, seed) {
    if (!seed || (s.seedVersion || 0) >= seed.version) return false;
    merge(s, JSON.parse(JSON.stringify(seed)));
    s.seedVersion = seed.version;
    return true;
  }

  // ---- 勉強時間 ----
  const pad = (n) => String(n).padStart(2, '0');
  const localDate = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const minutesBetween = (start, end) => Math.round((end - start) / 60000);
  // その日を含む週の月曜日
  function weekStart(dateStr) {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    dt.setDate(dt.getDate() - ((dt.getDay() + 6) % 7));
    return localDate(dt.getTime());
  }
  const clock = (ms) => { const t = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(t / 3600)}:${pad(Math.floor(t / 60) % 60)}:${pad(t % 60)}`; };
  const hm = (min) => (min >= 60 ? `${Math.floor(min / 60)}時間${min % 60 ? (min % 60) + '分' : ''}` : `${min}分`);

  function studySummary(sessions, dateStr) {
    const wk = weekStart(dateStr);
    let today = 0, week = 0; const byCat = {};
    for (const x of sessions) {
      const m = Number(x.min) || 0;
      if (x.date === dateStr) today += m;
      if (x.date && weekStart(x.date) === wk) { week += m; byCat[x.cat] = (byCat[x.cat] || 0) + m; }
    }
    return { today, week, byCat, weekStart: wk };
  }

  // 勉強記録.xlsx の「日次ログ」A〜D列（日付・区分・内容・時間）にそのまま貼れる形
  function sessionsTSV(sessions) {
    return [...sessions].sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.start || 0) - (b.start || 0))
      .map((x) => [x.date.replace(/-/g, '/'), x.cat, (x.memo || '').replace(/[\t\r\n]+/g, ' '), Number(x.min) || 0].join('\t')).join('\n');
  }

  const api = { applySeed, merge, localDate, minutesBetween, weekStart, clock, hm, studySummary, sessionsTSV, uid, initialState, normalize, checkProgress, yearSummary, years, sortPlans };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Core = api;
})(this);
