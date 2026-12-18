// 画面。ルートは #/ #/tips #/ideas #/plans #/plan/<id> #/money #/data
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
  if (!localStorage.getItem(KEY)) save();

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
  const PAGES = [['', 'ホーム', 'ホーム'], ['tips', '心得', '心得'], ['ideas', 'ネタ帳', 'ネタ帳'], ['plans', '記事プラン', 'プラン'], ['money', 'お金', 'お金'], ['data', '設定・データ', '設定']];
  function renderNav(page) {
    nav.innerHTML = `<div class="brand">有料note<br>準備帳</div>` + PAGES.map(([k, wide, narrow]) => {
      const cur = page === k || (k === 'plans' && page === 'plan');
      return `<a href="#/${k}"${cur ? ' aria-current="page"' : ''}><span class="wide">${wide}</span><span class="narrow">${narrow}</span></a>`;
    }).join('');
  }

  // ---------- 部品 ----------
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

  // ---------- 各ページ ----------
  function home() {
    const active = C.sortPlans(state.plans).filter((p) => p.status !== '公開済み').slice(0, 4);
    const recent = [...state.ideas].sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.created - a.created).slice(0, 5);
    const tip = state.tips.length ? state.tips[Math.floor(Math.random() * state.tips.length)] : null;
    return `<h1>有料note準備帳</h1>
      <p class="sub">有料記事を出すまでに気に留めておくこと、記事の材料、売上を一か所にまとめておくためのアプリです。</p>
      ${tip ? `<section class="hero"><div><small>今日の心得（${esc(tip.cat)}）</small><p class="tip-today">${esc(tip.text)}</p></div><a class="btn" href="#/tips">心得を見る</a></section>` : ''}
      <div class="split">
        <section><div class="title-row"><h2>進めている記事</h2><a href="#/plans">すべて</a></div>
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
      <label class="field search">絞り込み<input type="search" id="tip-q" value="${esc(tipQuery)}" placeholder="例：引用、写真、扶養"></label>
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
      <section class="panel"><h2>ネタ帳の分類</h2>
        <form data-form="tags"><label class="field">読点（、）区切りで書く<input name="tags" value="${esc(state.ideaTags.join('、'))}" required></label>
        <div class="actions"><button class="btn">保存</button></div></form></section>
      <section class="panel"><h2>バックアップ</h2>
        <p class="sub">記録はこのブラウザの中（localStorage）にだけ保存され、外部には送られません。別の端末に移すときや、念のための控えに使ってください。</p>
        <div class="actions"><button class="btn" data-act="export">書き出す（JSON）</button><button data-act="import">読み込む</button><button class="ghost" data-act="reset">すべて消して初期状態に戻す</button></div></section>`;
  }

  // ---------- 描画 ----------
  function render() {
    const [, page = '', arg] = location.hash.match(/^#\/([^/]*)\/?(.*)$/) || [];
    renderNav(page);
    const view = { '': home, tips, ideas, plans, plan: () => plan(arg), money, data }[page] || home;
    const y = scrollY, sameView = main.dataset.page === page + arg;
    main.innerHTML = view();
    main.dataset.page = page + arg;
    if (sameView) scrollTo(0, y); else { scrollTo(0, 0); main.focus({ preventScroll: true }); }
  }
  addEventListener('hashchange', render);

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
    if (kind === 'check') { state.checks.push({ id: C.uid(), text: v.text.trim() }); toast('項目を追加しました'); }
    if (kind === 'tags') {
      const tags = v.tags.split(/[、,，]/).map((s) => s.trim()).filter(Boolean);
      if (tags.length) { state.ideaTags = [...new Set(tags)]; toast('分類を保存しました'); }
    }
    save(); render();
  });

  main.addEventListener('input', (e) => {
    // 一覧だけ描き直す（入力欄を作り直すと日本語入力の変換が切れるため）
    if (e.target.id === 'tip-q') { tipQuery = e.target.value; $('#tip-blocks').innerHTML = tipBlocks(); }
  });
  main.addEventListener('change', (e) => {
    const t = e.target;
    if (t.id === 'income-line') { state.incomeLine = Math.max(0, Number(t.value) || 0); save(); render(); }
    if (t.dataset.act === 'toggle-check') {
      const p = state.plans.find((x) => x.id === t.dataset.plan);
      if (t.checked) p.checked[t.dataset.id] = true; else delete p.checked[t.dataset.id];
      save(); render();
    }
  });

  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]'); if (!b || b.dataset.act === 'toggle-check') return;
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
      case 'import': $('#file').click(); break;
      case 'reset': if (confirm('すべての記録を消して、初期状態に戻します。先に書き出しておくことをおすすめします。続けますか？')) { snapThen(() => { state = C.initialState(D); }, '初期状態に戻しました'); } break;
    }
  });

  $('#file').addEventListener('change', async (e) => {
    const file = e.target.files[0]; e.target.value = '';
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!parsed || !Array.isArray(parsed.tips)) throw new Error();
      snapThen(() => { state = C.normalize(parsed, D); }, '読み込みました');
    } catch { toast('読み込めませんでした。このアプリで書き出した JSON を選んでください'); }
  });

  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
  render();
})();
