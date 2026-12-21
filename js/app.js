// 画面。ルートは #/ #/series #/series/<id> #/timer #/tips #/ideas #/plans #/plan/<id> #/money #/data
(() => {
  const KEY = 'paid-note-kit';
  const D = window.DEFAULTS, C = window.Core;
  const $ = (s, el = document) => el.querySelector(s);
  const main = $('#main'), nav = $('#nav'), dialog = $('#dialog'), toastEl = $('#toast');
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const yen = (n) => (Number(n) || 0).toLocaleString('ja-JP') + ' 円';
  const today = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
  const fmtDate = (s) => (s ? s.replace(/^(\d{4})-(\d\d)-(\d\d)$/, (_, y, m, d) => `${y}/${+m}/${+d}`) : '');

  let state;
  try { state = C.normalize(JSON.parse(localStorage.getItem(KEY)), D); } catch { state = C.initialState(D); }
  const save = () => localStorage.setItem(KEY, JSON.stringify(state));
  if (C.applySeed(state, D.seed) || !localStorage.getItem(KEY)) save();

  // 削除は「元に戻す」で取り消せるようにする
  let undoSnap = null, toastTimer;
  function toast(msg, undo) {
    clearTimeout(toastTimer);
    undoSnap = undo ? JSON.stringify(state) : null;
    toastEl.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button data-act="undo">元に戻す</button>' : ''}`;
    toastEl.classList.add('show');
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), undo ? 6000 : 2500);
  }
  function snapThen(fn, msg) { const snap = JSON.stringify(state); fn(); save(); render(); toast(msg, true); undoSnap = snap; }

  // ---------- ナビ ----------
  const PAGES = [['', 'ホーム', 'ホーム'], ['series', 'note予定', '予定'], ['timer', '勉強タイマー', '計測'], ['tips', '心得', '心得'], ['ideas', 'ネタ帳', 'ネタ'], ['plans', '記事プラン', 'プラン'], ['money', 'お金', 'お金'], ['data', '設定・データ', '設定']];
  function renderNav(page) {
    nav.innerHTML = `<div class="brand">有料note<br>準備帳</div>` + PAGES.map(([k, wide, narrow]) => {
      const cur = page === k || (k === 'plans' && page === 'plan');
      const dot = k === 'timer' && state.timer ? '<i class="rec" aria-label="計測中"></i>' : '';
      return `<a href="#/${k}"${cur ? ' aria-current="page"' : ''}>${dot}<span class="wide">${wide}</span><span class="narrow">${narrow}</span></a>`;
    }).join('');
  }

  // ---------- 部品 ----------
  // 検索窓。右端の×で入力を一度に消せる（文字があるときだけ出す）
  const searchBox = (id, label, value, placeholder) => `<label class="field search">${label}<span class="search-wrap">
      <input type="search" id="${id}" value="${esc(value)}" placeholder="${esc(placeholder)}" autocomplete="off">
      <button type="button" class="search-clear" data-act="clear-search" data-for="${id}" aria-label="入力を消す"${value ? '' : ' hidden'}>×</button></span></label>`;
  const opts = (list, sel) => list.map((v) => `<option${v === sel ? ' selected' : ''}>${esc(v)}</option>`).join('');
  function planCard(p) {
    const pr = C.checkProgress(p, state.checks);
    return `<a class="card plan" href="#/plan/${p.id}">
      <header><b>${esc(p.title || '（無題）')}</b><span class="tag${p.status === '公開済み' ? ' done' : ''}">${esc(p.status)}</span></header>
      <p class="sub">${p.date ? '公開予定 ' + fmtDate(p.date) : '公開日未定'}${p.price ? '　' + yen(p.price) : ''}</p>
      <div class="meter"><span>公開前チェック</span><i><b style="width:${pr.total ? (pr.done / pr.total) * 100 : 0}%"></b></i><span class="num">${pr.done}/${pr.total}</span></div>
    </a>`;
  }
  function ideaItem(i) {
    return `<li><div><small>${fmtDate(i.date)}　<span class="tag">${esc(i.tag)}</span></small><p class="note">${esc(i.text)}</p></div>
      <span class="row-btns"><button class="ghost" data-act="edit-idea" data-id="${i.id}">直す</button><button class="ghost" data-act="del-idea" data-id="${i.id}">削除</button></span></li>`;
  }
  const ideaForm = () => `<form class="panel" data-form="idea">
      <h2>ネタ帳に書く</h2>
      <div class="grid2"><label class="field">分類<select name="tag">${opts(state.ideaTags)}</select></label>
      <label class="field">日付<input type="date" name="date" value="${today()}" required></label></div>
      <label class="field">メモ<textarea name="text" rows="3" required placeholder="詰まったこと、驚いたこと、数字など"></textarea></label>
      <div class="actions"><button class="btn">追加</button></div></form>`;
  function incomeMeter(year) {
    const s = C.yearSummary(state.money, year), line = state.incomeLine;
    const pct = line ? Math.min(100, Math.max(0, (s.income / line) * 100)) : 0;
    return `<p class="big">${year}年の所得の目安 <b>${(s.income).toLocaleString('ja-JP')}</b> 円</p>
      <p class="sub">売上 ${yen(s.sales)} − 経費 ${yen(s.cost)}</p>
      <div class="meter"><span>目安の線</span><i><b class="${s.income > line ? 'over' : ''}" style="width:${pct}%"></b></i><span class="num">${line.toLocaleString('ja-JP')} 円</span></div>
      ${s.income > line ? '<p class="warn">目安の線を超えました。確定申告と扶養について確認してください（心得の「お金・税金」）。</p>' : s.income > line * 0.7 ? '<p class="warn">目安の線の7割を超えています。</p>' : ''}`;
  }

  // ---------- 勉強タイマー ----------
  const hhmm = (ts) => { const d = new Date(ts); return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };
  function startTimer(cat) {
    let msg = `「${cat}」の計測を始めました`;
    if (state.timer) { const prev = stopTimer(true); msg = `「${cat}」に切り替えました` + (prev ? `（前の区分 ${C.hm(prev.min)}を記録）` : ''); }
    state.timer = { cat, start: Date.now() };
    save(); render(); toast(msg);
  }
  // 止めて記録する。1分未満は記録しない
  function stopTimer(silent) {
    const t = state.timer; if (!t) return null;
    state.timer = null;
    const end = Date.now(), min = C.minutesBetween(t.start, end);
    let x = null;
    if (min >= 1) {
      x = { id: C.uid(), created: end, date: C.localDate(t.start), cat: t.cat, start: t.start, end, min, memo: '', copied: false };
      state.sessions.push(x);
    }
    save();
    if (!silent) {
      render();
      toast(x ? `「${t.cat}」${C.hm(min)}を記録しました` : '1分未満だったので記録しませんでした');
      if (x && min > 240) editSession(x, '4時間を超えています。止め忘れなら時間を直してください');
    }
    return x;
  }
  function editSession(x, note) {
    ask(note ? '時間を確かめる' : '記録を直す', `${note ? `<p class="warn">${esc(note)}</p>` : ''}
      <div class="grid2"><label class="field">日付<input type="date" name="date" value="${esc(x.date)}" required></label>
      <label class="field">時間（分）<input type="number" name="min" min="1" value="${esc(x.min)}" required></label></div>
      <label class="field">区分<select name="cat">${opts(state.studyCats, x.cat)}</select></label>
      <label class="field">内容（教材・テーマなど）<input name="memo" value="${esc(x.memo)}" placeholder="例：スー過去 人文 日本史 テーマ1〜2"></label>`,
      (v) => Object.assign(x, { date: v.date, min: Math.max(1, Number(v.min) || 1), cat: v.cat, memo: v.memo.trim() }));
  }
  const elapsed = () => (state.timer ? C.clock(Date.now() - state.timer.start) : '0:00:00');
  function timerCard(compact) {
    const t = state.timer;
    return `<section class="panel timer-face${t ? ' on' : ''}">
      <div class="timer-top"><div><div class="elapsed" data-elapsed>${elapsed()}</div>
        <p class="sub">${t ? `<b>${esc(t.cat)}</b> を計測中（${hhmm(t.start)} から）` : '区分を押すと計測が始まります'}</p></div>
        ${t ? '<button class="btn stop" data-act="timer-stop">止めて記録</button>' : ''}</div>
      <div class="cat-grid${compact ? ' compact' : ''}">${state.studyCats.map((c) => {
        const on = t && t.cat === c;
        return `<button class="cat${on ? ' on' : ''}" data-act="timer-cat" data-cat="${esc(c)}" aria-pressed="${!!on}">${esc(c)}${on ? '<small>押すと止まる</small>' : ''}</button>`;
      }).join('')}</div></section>`;
  }
  function timer() {
    const sum = C.studySummary(state.sessions, today());
    const unsent = state.sessions.filter((x) => !x.copied).length;
    const recent = [...state.sessions].sort((a, b) => (b.start || b.created || 0) - (a.start || a.created || 0)).slice(0, 40);
    let lastDate = '';
    const items = recent.map((x) => {
      const head = x.date !== lastDate ? `<li class="date-head">${fmtDate(x.date)}</li>` : '';
      lastDate = x.date;
      return head + `<li><div><b>${esc(x.cat)}</b>　${C.hm(Number(x.min) || 0)}${x.copied ? ' <span class="tag done">転記済み</span>' : ''}
        <small>${x.start ? hhmm(x.start) + '〜' + hhmm(x.end) : '手で追加'}${x.memo ? '　' + esc(x.memo) : ''}</small></div>
        <span class="row-btns"><button class="ghost" data-act="edit-session" data-id="${x.id}">直す</button><button class="ghost" data-act="del-session" data-id="${x.id}">削除</button></span></li>`;
    }).join('');
    const cats = Object.entries(sum.byCat).sort((a, b) => b[1] - a[1]);
    return `<h1>勉強タイマー</h1>
      <p class="sub">区分を押すと計測が始まり、もう一度押すと止まって記録されます。計測中に別の区分を押すと、そこまでを記録して切り替わります。画面を閉じても計測は続きます。</p>
      ${timerCard(false)}
      <div class="split">
        <section class="panel"><h2>集計</h2>
          <p class="big">今日 <b>${C.hm(sum.today)}</b></p><p class="big">今週 <b>${C.hm(sum.week)}</b> <small>（${fmtDate(sum.weekStart)} の週）</small></p>
          ${cats.length ? `<ul class="list">${cats.map(([c, m]) => `<li><span>${esc(c)}</span><span class="num">${C.hm(m)}</span></li>`).join('')}</ul>` : ''}</section>
        <section class="panel"><h2>勉強記録.xlsx に写す</h2>
          <p class="sub">「日次ログ」シートの A 列（日付）で、空いている一番上のセルを選んで貼り付けてください。日付・区分・内容・時間（分）の 4 列が入ります。</p>
          <div class="actions"><button class="btn" data-act="copy-sessions"${unsent ? '' : ' disabled'}>まだ写していない記録をコピー（${unsent} 件）</button></div>
          <div class="actions"><button class="ghost" data-act="add-session">記録を手で追加</button></div></section>
      </div>
      <section><h2>記録</h2>${items ? `<ul class="list sessions">${items}</ul>` : '<p class="empty">まだありません。</p>'}</section>`;
  }

  // ---------- note予定 ----------
  const sortSeries = (list) => [...list].sort((a, b) => (Number(a.no) || 999) - (Number(b.no) || 999) || (a.date || '').localeCompare(b.date || ''));
  function seriesCard(x) {
    const done = x.needs.filter((n) => n.done).length;
    return `<a class="card plan" href="#/series/${x.id}">
      <header><b>${x.no ? `第${esc(x.no)}回　` : ''}${esc(x.title || '（無題）')}</b><span class="tag${x.status === '公開済み' ? ' done' : ''}">${esc(x.status)}</span></header>
      <p class="sub">${x.date ? (x.status === '公開済み' ? '公開 ' : '予定 ') + fmtDate(x.date) : '日付未定'}</p>
      ${x.needs.length ? `<div class="meter"><span>必要な情報・準備</span><i><b style="width:${(done / x.needs.length) * 100}%"></b></i><span class="num">${done}/${x.needs.length}</span></div>` : ''}
    </a>`;
  }
  function seriesList() {
    return `<div class="title-row"><h1>note予定</h1><button class="btn" data-act="new-series">回を追加</button></div>
      <p class="sub">連載の各回について、公開予定日・内容案・書くために必要な情報をまとめておきます。</p>
      ${state.series.length ? `<div class="cards">${sortSeries(state.series).map(seriesCard).join('')}</div>` : '<p class="empty">まだありません。「回を追加」から作るか、「設定・データ」の「追加で読み込む」で予定のファイルを読み込んでください。</p>'}`;
  }
  function seriesDetail(id) {
    const x = state.series.find((s) => s.id === id);
    if (!x) return '<h1>見つかりません</h1><p><a href="#/series">note予定へ戻る</a></p>';
    const done = x.needs.filter((n) => n.done).length;
    return `<p><a href="#/series">← note予定</a></p>
      <div class="split">
      <form class="panel" data-form="series" data-id="${x.id}"><h2>${x.no ? `第${esc(x.no)}回` : '内容'}</h2>
        <div class="grid3"><label class="field">回<input name="no" type="number" min="0" value="${esc(x.no)}"></label>
        <label class="field">状態<select name="status">${opts(D.seriesStatuses, x.status)}</select></label>
        <label class="field">${x.status === '公開済み' ? '公開日' : '公開予定日'}<input name="date" type="date" value="${esc(x.date)}"></label></div>
        <label class="field">タイトル（仮）<input name="title" value="${esc(x.title)}" required></label>
        <label class="field">URL（公開後）<input name="url" type="url" value="${esc(x.url)}" placeholder="https://note.com/..."></label>
        ${x.url ? `<p class="sub"><a href="${esc(x.url)}" target="_blank" rel="noopener">記事を開く</a></p>` : ''}
        <label class="field">ねらい・読んでほしい人<textarea name="aim" rows="2">${esc(x.aim)}</textarea></label>
        <label class="field">内容案（見出しの順）<textarea name="outline" rows="12">${esc(x.outline)}</textarea></label>
        <label class="field">メモ<textarea name="memo" rows="3">${esc(x.memo)}</textarea></label>
        <div class="actions"><button class="btn">保存</button><button type="button" class="ghost" data-act="del-series" data-id="${x.id}">この回を削除</button></div>
      </form>
      <section class="panel"><div class="title-row"><h2>必要な情報・準備</h2><span class="num">${done}/${x.needs.length}</span></div>
        ${x.needs.map((n) => `<div class="check-row"><label class="check"><input type="checkbox" data-act="toggle-need" data-series="${x.id}" data-id="${n.id}"${n.done ? ' checked' : ''}><span>${esc(n.text)}</span></label>
          <button class="ghost" data-act="del-need" data-series="${x.id}" data-id="${n.id}" aria-label="削除">×</button></div>`).join('')}
        <form data-form="need" data-id="${x.id}" class="inline-form"><input name="text" required placeholder="調べること・用意するものを足す"><button class="btn">追加</button></form>
      </section></div>`;
  }

  // ---------- 各ページ ----------
  function home() {
    const active = C.sortPlans(state.plans).filter((p) => p.status !== '公開済み').slice(0, 4);
    const recent = [...state.ideas].sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.created - a.created).slice(0, 5);
    const tip = state.tips.length ? state.tips[Math.floor(Math.random() * state.tips.length)] : null;
    const next = sortSeries(state.series).filter((x) => x.status !== '公開済み').slice(0, 2);
    return `<h1>有料note準備帳</h1>
      <p class="sub">有料記事を出すまでに気に留めておくこと、記事の材料、売上を一か所にまとめておくためのアプリです。</p>
      ${timerCard(true)}
      ${tip ? `<section class="hero"><div><small>今日の心得（${esc(tip.cat)}）</small><p class="tip-today">${esc(tip.text)}</p></div><a class="btn" href="#/tips">心得を見る</a></section>` : ''}
      <div class="split">
        <section>${next.length ? `<div class="title-row"><h2>次の note</h2><a href="#/series">すべて</a></div><div class="stack">${next.map(seriesCard).join('')}</div>` : ''}
          <div class="title-row spaced"><h2>進めている有料記事</h2><a href="#/plans">すべて</a></div>
          ${active.length ? `<div class="stack">${active.map(planCard).join('')}</div>` : '<p class="empty">まだありません。<a href="#/plans">記事プラン</a>から追加できます。</p>'}
          <section class="panel">${incomeMeter(new Date().getFullYear())}</section></section>
        <section>${ideaForm()}
          <div class="title-row"><h2>最近のネタ</h2><a href="#/ideas">すべて</a></div>
          ${recent.length ? `<ul class="list">${recent.map(ideaItem).join('')}</ul>` : '<p class="empty">まだありません。</p>'}</section>
      </div>`;
  }

  let tipQuery = '';
  const tipCatsAll = () => [...state.tipCats, ...new Set(state.tips.map((t) => t.cat).filter((c) => !state.tipCats.includes(c)))];
  function tipBlocks() {
    const q = tipQuery.trim();
    const blocks = tipCatsAll().map((cat) => {

      const items = state.tips.filter((t) => t.cat === cat && (!q || (t.text + t.src).includes(q)));
      if (!items.length) return '';
      return `<section class="panel"><h2>${esc(cat)}</h2><ul class="list">${items.map((t) => `<li><div><p class="note">${esc(t.text)}</p>${t.src ? `<small>${esc(t.src)}</small>` : ''}</div>
        <span class="row-btns"><button class="ghost" data-act="edit-tip" data-id="${t.id}">直す</button><button class="ghost" data-act="del-tip" data-id="${t.id}">削除</button></span></li>`).join('')}</ul></section>`;
    }).join('');
    return blocks || '<p class="empty">当てはまる心得がありません。</p>';
  }
  function tips() {
    const cats = tipCatsAll();
    return `<h1>心得</h1>
      <p class="sub">普段から気に留めておくこと。自分用に書き換えたり足したりしてください。税金や制度の話は年度で変わるので、出典の欄に確かめた日を残しておくと安心です。</p>
      ${searchBox('tip-q', '絞り込み', tipQuery, '例：引用、写真、扶養')}
      <form class="panel" data-form="tip"><h2>心得を足す</h2>
        <div class="grid2"><label class="field">分類<input name="cat" list="tip-cats" required value="${esc(state.tipCats[0] || '')}"><datalist id="tip-cats">${opts(cats)}</datalist></label>
        <label class="field">出典・確かめた日（任意）<input name="src" placeholder="例：国税庁 2027/1 確認"></label></div>
        <label class="field">内容<textarea name="text" rows="2" required></textarea></label>
        <div class="actions"><button class="btn">追加</button></div></form>
      <div id="tip-blocks">${tipBlocks()}</div>`;
  }

  let ideaTag = '';
  function ideas() {
    const list = [...state.ideas].filter((i) => !ideaTag || i.tag === ideaTag)
      .sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.created - a.created);
    return `<h1>ネタ帳</h1><p class="sub">勉強中に気づいたことや数字を、その場で書いておく場所です。有料記事の一番の材料になります。</p>
      <div class="split"><div>${ideaForm()}</div>
      <section><div class="tabs">${['', ...state.ideaTags].map((t) => `<button data-act="idea-tag" data-tag="${esc(t)}" aria-pressed="${t === ideaTag}">${t ? esc(t) : 'すべて'}</button>`).join('')}</div>
      <p class="sub count">${list.length} 件</p>
      ${list.length ? `<ul class="list">${list.map(ideaItem).join('')}</ul>` : '<p class="empty">まだありません。</p>'}</section></div>`;
  }

  function plans() {
    const list = C.sortPlans(state.plans);
    return `<div class="title-row"><h1>記事プラン</h1><button class="btn" data-act="new-plan">新しい記事</button></div>
      <p class="sub">出したい有料記事ごとに、無料部分・有料部分の中身と、公開前チェックを管理します。</p>
      ${list.length ? `<div class="cards">${list.map(planCard).join('')}</div>` : '<p class="empty">まだありません。「新しい記事」から追加してください。</p>'}`;
  }

  function plan(id) {
    const p = state.plans.find((x) => x.id === id);
    if (!p) return '<h1>見つかりません</h1><p><a href="#/plans">記事プランへ戻る</a></p>';
    const pr = C.checkProgress(p, state.checks);
    const sold = state.money.filter((m) => m.planId === p.id && m.kind !== '経費').reduce((a, m) => a + (Number(m.amount) || 0), 0);
    return `<p><a href="#/plans">← 記事プラン</a></p>
      <div class="split">
      <form class="panel" data-form="plan" data-id="${p.id}"><h2>記事の中身</h2>
        <label class="field">タイトル（仮）<input name="title" value="${esc(p.title)}" required></label>
        <div class="grid3"><label class="field">状態<select name="status">${opts(D.statuses, p.status)}</select></label>
        <label class="field">価格（円）<input name="price" type="number" min="0" step="10" value="${esc(p.price)}"></label>
        <label class="field">公開予定日<input name="date" type="date" value="${esc(p.date)}"></label></div>
        <label class="field">URL（公開後）<input name="url" type="url" value="${esc(p.url)}" placeholder="https://note.com/..."></label>
        <label class="field">無料部分に書くこと<textarea name="free" rows="4">${esc(p.free)}</textarea></label>
        <label class="field">有料部分に入れるもの（読者が手に入れるもの）<textarea name="paid" rows="5">${esc(p.paid)}</textarea></label>
        <label class="field">メモ<textarea name="memo" rows="3">${esc(p.memo)}</textarea></label>
        <div class="actions"><button class="btn">保存</button><button type="button" class="ghost" data-act="del-plan" data-id="${p.id}">この記事を削除</button></div>
        ${sold ? `<p class="sub">この記事の売上（記録した分）：${yen(sold)}</p>` : ''}
      </form>
      <section class="panel"><div class="title-row"><h2>公開前チェック</h2><span class="num">${pr.done}/${pr.total}</span></div>
        ${state.checks.map((c) => `<label class="check"><input type="checkbox" data-act="toggle-check" data-plan="${p.id}" data-id="${c.id}"${p.checked[c.id] ? ' checked' : ''}><span>${esc(c.text)}</span></label>`).join('')}
        <p class="sub">項目は「設定・データ」で変えられます。</p></section>
      </div>`;
  }

  let moneyYear = new Date().getFullYear();
  function money() {
    const ys = C.years(state.money, new Date().getFullYear());
    if (!ys.includes(moneyYear)) moneyYear = ys[0];
    const rows = state.money.filter((m) => (m.date || '').startsWith(String(moneyYear))).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    const title = (m) => (m.planId ? (state.plans.find((p) => p.id === m.planId) || {}).title : '') || m.label || '';
    return `<h1>お金</h1><p class="sub">売上は、手数料を引かれたあとの受取額で書くと所得の目安に近くなります。</p>
      <div class="tabs">${ys.map((y) => `<button data-act="money-year" data-year="${y}" aria-pressed="${y === moneyYear}">${y}年</button>`).join('')}</div>
      <div class="split">
        <section class="panel">${incomeMeter(moneyYear)}
          <label class="field inline">目安の線（円）<input type="number" id="income-line" min="0" step="10000" value="${state.incomeLine}"></label>
          <p class="sub">初期値の 20 万円は、給与以外の所得が年 20 万円以下なら所得税の確定申告が原則いらない、という目安です。条件があるので、心得の「お金・税金」も見てください。</p></section>
        <form class="panel" data-form="money"><h2>記録する</h2>
          <div class="grid2"><label class="field">種類<select name="kind"><option>売上</option><option>経費</option></select></label>
          <label class="field">日付<input type="date" name="date" value="${today()}" required></label></div>
          <label class="field">記事<select name="planId"><option value="">（記事を選ばない）</option>${state.plans.map((p) => `<option value="${p.id}">${esc(p.title || '（無題）')}</option>`).join('')}</select></label>
          <label class="field">内容<input name="label" placeholder="例：1月分の売上、参考書代"></label>
          <label class="field">金額（円）<input type="number" name="amount" min="0" required></label>
          <div class="actions"><button class="btn">追加</button></div></form>
      </div>
      <section><h2>${moneyYear}年の記録</h2>
      ${rows.length ? `<table><thead><tr><th>日付・内容</th><th>種類</th><th>金額</th><th></th></tr></thead><tbody>${rows.map((m) => `<tr><td>${fmtDate(m.date)}<small>${esc(title(m))}</small></td><td>${esc(m.kind)}</td><td class="num">${m.kind === '経費' ? '−' : ''}${yen(m.amount)}</td><td><button class="ghost" data-act="del-money" data-id="${m.id}">削除</button></td></tr>`).join('')}</tbody></table>` : '<p class="empty">この年の記録はありません。</p>'}</section>`;
  }

  function data() {
    return `<h1>設定・データ</h1>
      <section class="panel"><h2>公開前チェックの項目</h2>
        <ul class="list">${state.checks.map((c, i) => `<li><span>${esc(c.text)}</span><span class="row-btns">
          <button class="ghost" data-act="check-up" data-i="${i}"${i ? '' : ' disabled'} aria-label="上へ">↑</button>
          <button class="ghost" data-act="edit-check" data-id="${c.id}">直す</button>
          <button class="ghost" data-act="del-check" data-id="${c.id}">削除</button></span></li>`).join('')}</ul>
        <form data-form="check" class="inline-form"><input name="text" required placeholder="項目を足す"><button class="btn">追加</button></form></section>
      <section class="panel"><h2>勉強タイマーの区分</h2>
        <form data-form="studycats"><label class="field">読点（、）区切りで書く。勉強記録.xlsx の区分とそろえておくと、貼り付けたあとの集計がそのまま使えます<input name="cats" value="${esc(state.studyCats.join('、'))}" required></label>
        <div class="actions"><button class="btn">保存</button></div></form></section>
      <section class="panel"><h2>ネタ帳の分類</h2>
        <form data-form="tags"><label class="field">読点（、）区切りで書く<input name="tags" value="${esc(state.ideaTags.join('、'))}" required></label>
        <div class="actions"><button class="btn">保存</button></div></form></section>
      <section class="panel"><h2>バックアップ</h2>
        <p class="sub">記録はこのブラウザの中（localStorage）にだけ保存され、外部には送られません。別の端末に移すときや、念のための控えに使ってください。</p>
        <div class="actions"><button class="btn" data-act="export">書き出す（JSON）</button><button data-act="merge">追加で読み込む（今の記録は残す）</button><button data-act="import">読み込んで置き換える</button><button class="ghost" data-act="reset">すべて消して初期状態に戻す</button></div></section>`;
  }

  // ---------- 描画 ----------
  function render() {
    const [, page = '', arg] = location.hash.match(/^#\/([^/]*)\/?(.*)$/) || [];
    renderNav(page);
    const view = { '': home, series: () => (arg ? seriesDetail(arg) : seriesList()), timer, tips, ideas, plans, plan: () => plan(arg), money, data }[page] || home;
    const y = scrollY, sameView = main.dataset.page === page + arg;
    const bar = state.timer && page !== 'timer' && page !== ''
      ? `<div class="running"><a href="#/timer"><i class="rec"></i>${esc(state.timer.cat)}　<span data-elapsed>${elapsed()}</span></a><button class="btn" data-act="timer-stop">止めて記録</button></div>` : '';
    main.innerHTML = bar + view();
    main.dataset.page = page + arg;
    if (sameView) scrollTo(0, y); else { scrollTo(0, 0); main.focus({ preventScroll: true }); }
  }
  addEventListener('hashchange', render);
  // 経過時間だけを毎秒書き換える
  setInterval(() => {
    if (!state.timer) return;
    const t = elapsed();
    document.querySelectorAll('[data-elapsed]').forEach((el) => { el.textContent = t; });
  }, 1000);
  // 別のタブで記録が変わったら読み直す（2つのタブでタイマーが食い違わないように）
  addEventListener('storage', (e) => {
    if (e.key !== KEY) return;
    try { state = C.normalize(JSON.parse(e.newValue), D); render(); } catch { /* 壊れた値は無視 */ }
  });

  // ---------- ダイアログ ----------
  function ask(title, fields, onOk) {
    dialog.innerHTML = `<form method="dialog"><header><h2 id="dialog-title">${esc(title)}</h2></header>${fields}
      <div class="actions"><button class="btn" value="ok">保存</button><button value="cancel" formnovalidate class="ghost">やめる</button></div></form>`;
    const form = $('form', dialog);
    form.addEventListener('submit', (e) => {
      if (e.submitter && e.submitter.value === 'ok') { onOk(Object.fromEntries(new FormData(form))); save(); render(); }
    });
    dialog.showModal();
  }

  // ---------- 操作 ----------
  main.addEventListener('submit', (e) => {
    const f = e.target.closest('form[data-form]'); if (!f) return;
    e.preventDefault();
    const v = Object.fromEntries(new FormData(f)), kind = f.dataset.form;
    if (kind === 'idea') { state.ideas.push({ id: C.uid(), created: Date.now(), date: v.date, tag: v.tag, text: v.text.trim() }); toast('ネタ帳に追加しました'); }
    if (kind === 'tip') {
      const cat = v.cat.trim();
      if (!state.tipCats.includes(cat)) state.tipCats.push(cat);
      state.tips.push({ id: C.uid(), cat, text: v.text.trim(), src: v.src.trim() }); toast('心得を追加しました');
    }
    if (kind === 'plan') {
      const p = state.plans.find((x) => x.id === f.dataset.id);
      Object.assign(p, { title: v.title.trim(), status: v.status, price: v.price, date: v.date, url: v.url.trim(), free: v.free, paid: v.paid, memo: v.memo });
      toast('保存しました');
    }
    if (kind === 'money') { state.money.push({ id: C.uid(), created: Date.now(), kind: v.kind, date: v.date, planId: v.planId, label: v.label.trim(), amount: Number(v.amount) }); moneyYear = Number(v.date.slice(0, 4)); toast('記録しました'); }
    if (kind === 'series') {
      const x = state.series.find((s) => s.id === f.dataset.id);
      Object.assign(x, { no: v.no, title: v.title.trim(), status: v.status, date: v.date, url: v.url.trim(), aim: v.aim, outline: v.outline, memo: v.memo });
      toast('保存しました');
    }
    if (kind === 'need') { state.series.find((s) => s.id === f.dataset.id).needs.push({ id: C.uid(), text: v.text.trim(), done: false }); }
    if (kind === 'studycats') {
      const cats = v.cats.split(/[、,，]/).map((s) => s.trim()).filter(Boolean);
      if (cats.length) { state.studyCats = [...new Set(cats)]; toast('区分を保存しました'); }
    }
    if (kind === 'check') { state.checks.push({ id: C.uid(), text: v.text.trim() }); toast('項目を追加しました'); }
    if (kind === 'tags') {
      const tags = v.tags.split(/[、,，]/).map((s) => s.trim()).filter(Boolean);
      if (tags.length) { state.ideaTags = [...new Set(tags)]; toast('分類を保存しました'); }
    }
    save(); render();
  });

  main.addEventListener('input', (e) => {
    if (e.target.type === 'search') { const x = $(`.search-clear[data-for="${e.target.id}"]`); if (x) x.hidden = !e.target.value; }
    // 一覧だけ描き直す（入力欄を作り直すと日本語入力の変換が切れるため）
    if (e.target.id === 'tip-q') { tipQuery = e.target.value; $('#tip-blocks').innerHTML = tipBlocks(); }
  });
  main.addEventListener('change', (e) => {
    const t = e.target;
    if (t.id === 'income-line') { state.incomeLine = Math.max(0, Number(t.value) || 0); save(); render(); }
    if (t.dataset.act === 'toggle-need') {
      const n = state.series.find((x) => x.id === t.dataset.series).needs.find((x) => x.id === t.dataset.id);
      n.done = t.checked; save(); render();
    }
    if (t.dataset.act === 'toggle-check') {
      const p = state.plans.find((x) => x.id === t.dataset.plan);
      if (t.checked) p.checked[t.dataset.id] = true; else delete p.checked[t.dataset.id];
      save(); render();
    }
  });

  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]'); if (!b || b.dataset.act === 'toggle-check' || b.dataset.act === 'toggle-need') return;
    const id = b.dataset.id, act = b.dataset.act;
    const find = (list) => list.find((x) => x.id === id);
    switch (act) {
      case 'undo': if (undoSnap) { state = JSON.parse(undoSnap); undoSnap = null; save(); render(); toast('元に戻しました'); } break;
      case 'idea-tag': ideaTag = b.dataset.tag; render(); break;
      case 'money-year': moneyYear = Number(b.dataset.year); render(); break;
      case 'del-idea': snapThen(() => { state.ideas = state.ideas.filter((x) => x.id !== id); }, 'ネタを削除しました'); break;
      case 'del-tip': snapThen(() => { state.tips = state.tips.filter((x) => x.id !== id); }, '心得を削除しました'); break;
      case 'del-money': snapThen(() => { state.money = state.money.filter((x) => x.id !== id); }, '記録を削除しました'); break;
      case 'del-check': snapThen(() => { state.checks = state.checks.filter((x) => x.id !== id); }, '項目を削除しました'); break;
      case 'del-plan': snapThen(() => { state.plans = state.plans.filter((x) => x.id !== id); location.hash = '#/plans'; }, '記事を削除しました'); break;
      case 'timer-cat': {
        const cat = b.dataset.cat;
        if (state.timer && state.timer.cat === cat) stopTimer(); else startTimer(cat);
        break;
      }
      case 'timer-stop': stopTimer(); break;
      case 'clear-search': {
        const input = document.getElementById(b.dataset.for);
        input.value = '';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.focus();
        break;
      }
      case 'edit-session': editSession(find(state.sessions)); break;
      case 'del-session': snapThen(() => { state.sessions = state.sessions.filter((x) => x.id !== id); }, '記録を削除しました'); break;
      case 'add-session': {
        const x = { id: C.uid(), created: Date.now(), date: today(), cat: state.studyCats[0], min: 30, memo: '', copied: false };
        ask('記録を手で追加', `<div class="grid2"><label class="field">日付<input type="date" name="date" value="${x.date}" required></label>
          <label class="field">時間（分）<input type="number" name="min" min="1" value="30" required></label></div>
          <label class="field">区分<select name="cat">${opts(state.studyCats)}</select></label>
          <label class="field">内容<input name="memo"></label>`, (v) => {
          state.sessions.push(Object.assign(x, { date: v.date, min: Math.max(1, Number(v.min) || 1), cat: v.cat, memo: v.memo.trim() }));
        });
        break;
      }
      case 'copy-sessions': {
        const list = state.sessions.filter((x) => !x.copied);
        copyText(C.sessionsTSV(list)).then(() => {
          list.forEach((x) => { x.copied = true; }); save(); render();
          toast(`${list.length} 件をコピーしました。勉強記録.xlsx の日次ログに貼り付けてください`);
        }, () => toast('コピーできませんでした'));
        break;
      }
      case 'new-series': ask('回を追加', `<div class="grid2"><label class="field">回<input name="no" type="number" min="0" value="${state.series.reduce((m, x) => Math.max(m, Number(x.no) || 0), 0) + 1}"></label>
          <label class="field">公開予定日<input name="date" type="date"></label></div>
          <label class="field">タイトル（仮）<input name="title" required></label>`, (v) => {
          const x = { id: C.uid(), created: Date.now(), no: v.no, title: v.title.trim(), status: '予定', date: v.date, url: '', aim: '', outline: '', memo: '', needs: [] };
          state.series.push(x); save(); location.hash = '#/series/' + x.id;
        }); break;
      case 'del-series': snapThen(() => { state.series = state.series.filter((x) => x.id !== id); location.hash = '#/series'; }, '回を削除しました'); break;
      case 'del-need': snapThen(() => { const x = state.series.find((s) => s.id === b.dataset.series); x.needs = x.needs.filter((n) => n.id !== id); }, '項目を削除しました'); break;
      case 'merge': $('#file').dataset.mode = 'merge'; $('#file').click(); break;
      case 'check-up': { const i = Number(b.dataset.i); [state.checks[i - 1], state.checks[i]] = [state.checks[i], state.checks[i - 1]]; save(); render(); break; }
      case 'edit-idea': { const x = find(state.ideas); ask('ネタを直す', `
        <div class="grid2"><label class="field">分類<select name="tag">${opts(state.ideaTags, x.tag)}</select></label><label class="field">日付<input type="date" name="date" value="${esc(x.date)}" required></label></div>
        <label class="field">メモ<textarea name="text" rows="5" required>${esc(x.text)}</textarea></label>`, (v) => Object.assign(x, { tag: v.tag, date: v.date, text: v.text.trim() })); break; }
      case 'edit-tip': { const x = find(state.tips); ask('心得を直す', `
        <label class="field">分類<input name="cat" list="tip-cats" value="${esc(x.cat)}" required></label>
        <label class="field">内容<textarea name="text" rows="5" required>${esc(x.text)}</textarea></label>
        <label class="field">出典・確かめた日<input name="src" value="${esc(x.src)}"></label>`, (v) => {
          const cat = v.cat.trim(); if (!state.tipCats.includes(cat)) state.tipCats.push(cat);
          Object.assign(x, { cat, text: v.text.trim(), src: v.src.trim() });
        }); break; }
      case 'edit-check': { const x = find(state.checks); ask('項目を直す', `<label class="field">項目<input name="text" value="${esc(x.text)}" required></label>`, (v) => { x.text = v.text.trim(); }); break; }
      case 'new-plan': ask('新しい記事', `<label class="field">タイトル（仮）<input name="title" required placeholder="例：3か月で教養区分を受けた記録と実データ"></label>`, (v) => {
          const p = { id: C.uid(), created: Date.now(), title: v.title.trim(), status: 'アイデア', price: '', date: '', url: '', free: '', paid: '', memo: '', checked: {} };
          state.plans.push(p); save(); location.hash = '#/plan/' + p.id;
        }); break;
      case 'export': {
        const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
        const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `paid-note-kit-${today()}.json` });
        a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); break;
      }
      case 'import': $('#file').dataset.mode = 'replace'; $('#file').click(); break;
      case 'reset': if (confirm('すべての記録を消して、初期状態に戻します。先に書き出しておくことをおすすめします。続けますか？')) { snapThen(() => { state = C.initialState(D); }, '初期状態に戻しました'); } break;
    }
  });

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
    return new Promise((ok, ng) => {
      const ta = Object.assign(document.createElement('textarea'), { value: text });
      document.body.append(ta); ta.select();
      const done = document.execCommand('copy'); ta.remove();
      done ? ok() : ng();
    });
  }

  $('#file').addEventListener('change', async (e) => {
    const file = e.target.files[0]; e.target.value = '';
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!parsed || typeof parsed !== 'object') throw new Error();
      if (e.target.dataset.mode === 'merge') {
        const snap = JSON.stringify(state);
        const added = C.merge(state, parsed);
        save(); render();
        const names = { series: 'note予定', plans: '記事プラン', ideas: 'ネタ', sessions: '勉強記録', money: 'お金', tips: '心得' };
        const msg = Object.entries(added).map(([k, n]) => `${names[k]} ${n} 件`).join('、');
        toast(msg ? `追加しました：${msg}` : '新しく足すものはありませんでした', !!msg);
        if (msg) undoSnap = snap;
      } else {
        if (!Array.isArray(parsed.tips)) throw new Error();
        snapThen(() => { state = C.normalize(parsed, D); }, '読み込みました');
      }
    } catch { toast('読み込めませんでした。JSON ファイルを選んでください'); }
  });

  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
  render();
})();
