/* GD 業務總入口 前端 v0.1.0
 * 安全重點：
 * - 登入憑證只存在 sessionStorage（關掉分頁就消失），不存任何業務資料到瀏覽器。
 * - 所有畫面文字用 textContent 放入，不用 innerHTML，避免被插入惡意程式。
 * - 連結只接受 https。
 */
(function () {
  'use strict';

  const CFG = window.GD_CONFIG || {};
  const TOK_KEY = 'gd_portal_tok';
  const $ = (id) => document.getElementById(id);

  let token = null;
  let D = null;            // bootstrap 回來的資料
  let prefs = { hidden: {}, collapsed: { mywork: true }, order: [], openMode: 'remember' };
  let lastActive = Date.now();
  let saveTimer = null;

  /* ---------- 小工具 ---------- */

  function el(tag, attrs, kids) {
    const n = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach((k) => {
        const v = attrs[k];
        if (v === null || v === undefined || v === false) return;
        if (k === 'class') n.className = v;
        else if (k === 'text') n.textContent = v;
        else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), v);
        else n.setAttribute(k, v === true ? '' : String(v));
      });
    }
    (kids || []).forEach((c) => { if (c) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  const safeUrl = (u) => (/^https:\/\//i.test(u || '') ? u : '');
  function toast(msg) {
    const t = $('toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toast._t); toast._t = setTimeout(() => { t.hidden = true; }, 3000);
  }
  function linkOrSpan(url, cls, kids) {
    const u = safeUrl(url);
    return u ? el('a', { class: cls, href: u, target: '_blank', rel: 'noopener noreferrer' }, kids)
             : el('div', { class: cls + ' disabled', 'aria-disabled': 'true' }, kids);
  }

  /* ---------- 登入 ---------- */

  function tokenExp(t) {
    try {
      const p = JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      return (p.exp || 0) * 1000;
    } catch (e) { return 0; }
  }

  function showLogin(msg) {
    $('app').hidden = true; $('drawer').hidden = true; $('login').hidden = false;
    $('login-msg').textContent = msg || '';
    if (window.google && google.accounts) {
      google.accounts.id.renderButton($('gsi-btn'), { theme: 'outline', size: 'large', text: 'signin_with', locale: 'zh-TW' });
      google.accounts.id.prompt();
    }
  }

  function onCredential(resp) {
    token = resp.credential;
    sessionStorage.setItem(TOK_KEY, token);
    if (!D) load();               // 已經在畫面中時只換新憑證，不重新載入
  }

  function initGsi() {
    if (!window.google || !google.accounts) { setTimeout(initGsi, 200); return; }
    google.accounts.id.initialize({ client_id: CFG.CLIENT_ID, callback: onCredential, auto_select: true, cancel_on_tap_outside: false });
    const saved = sessionStorage.getItem(TOK_KEY);
    if (saved && tokenExp(saved) > Date.now() + 60000) { token = saved; load(); }
    else showLogin();
  }

  function logout(msg) {
    token = null; D = null;
    sessionStorage.removeItem(TOK_KEY);
    $('sections').textContent = ''; $('search-results').textContent = '';
    if (window.google && google.accounts) google.accounts.id.disableAutoSelect();
    showLogin(msg);
  }

  /* ---------- API ---------- */

  async function api(action, data) {
    if (!token || tokenExp(token) < Date.now() + 30000) { logout('登入已過期，請重新登入'); throw new Error('expired'); }
    const res = await fetch(CFG.API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ token: token, action: action, data: data || null }),
      credentials: 'omit',
      referrerPolicy: 'no-referrer'
    });
    const json = await res.json();
    if (!json.ok) {
      if (json.relogin) logout('這個帳號沒有使用權限，或登入已過期');
      throw new Error(json.error || '錯誤');
    }
    return json.data;
  }

  async function load() {
    $('login').hidden = true;
    try {
      D = await api('bootstrap');
    } catch (e) {
      if ($('login').hidden) showLogin(e.message === 'expired' ? '' : '無法載入：' + e.message);
      return;
    }
    if (D.prefs) prefs = Object.assign(prefs, D.prefs);
    if (prefs.openMode === 'expand') prefs.collapsed = {};
    if (prefs.openMode === 'collapse') { prefs.collapsed = {}; D.sections.forEach((s) => { prefs.collapsed[s.id] = true; }); }
    $('app').hidden = false;
    renderHeader();
    renderSections();
  }

  function savePrefs() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      api('savePrefs', prefs).catch(() => toast('設定沒有存成功，稍後再試'));
    }, 800);
  }

  /* ---------- 畫面 ---------- */

  function renderHeader() {
    const h = new Date().getHours();
    const hi = h < 11 ? '早安' : h < 18 ? '午安' : '晚安';
    $('hello-title').textContent = hi + '，' + D.me.name;
    const now = new Date();
    const month = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
    const newEol = D.eol.filter((x) => (x.date || '').slice(0, 7) === month).length;
    const today = new Date();
    $('hello-sub').textContent = (today.getMonth() + 1) + ' 月 ' + today.getDate() + ' 日' +
      (newEol ? ' · 本月新增 ' + newEol + ' 項停產' : '');
    $('me-name').textContent = D.me.name;
    $('me-role').textContent = D.me.role;
    $('me-avatar').textContent = (D.me.name || '?').slice(0, 2).toUpperCase();
    const o = safeUrl(D.orderUrl);
    $('btn-order').hidden = !o;
    if (o) $('btn-order').href = o;
    $('ver').textContent = D.version ? '版本 ' + D.version : '';
    $('foot').textContent = '隱藏的區塊可以在右上角「版面設定」打開';
  }

  function orderedSections() {
    const ids = D.sections.map((s) => s.id);
    const ord = (prefs.order || []).filter((x) => ids.indexOf(x) >= 0);
    ids.forEach((x) => { if (ord.indexOf(x) < 0) ord.push(x); });
    return ord.map((id) => D.sections.find((s) => s.id === id));
  }

  function renderSections() {
    const box = $('sections');
    box.textContent = '';
    orderedSections().forEach((s) => {
      if (prefs.hidden[s.id]) return;
      let body;
      if (s.id === 'core') body = coreBody();
      else if (s.id === 'recent') body = recentBody();
      else {
        const tools = D.tools.filter((t) => t.section === s.id);
        if (!tools.length) return;            // 這個角色看不到任何工具，整個區塊不顯示
        body = toolsBody(tools);
      }
      box.appendChild(sectionCard(s, body));
    });
  }

  function sectionCard(s, body) {
    const open = !prefs.collapsed[s.id];
    const head = el('button', { class: 'sec-head', 'aria-expanded': String(open), onclick: () => {
      prefs.collapsed[s.id] = !prefs.collapsed[s.id];
      renderSections();
      if (prefs.openMode === 'remember') savePrefs();
    } }, [
      el('span', { class: 'sec-title', text: s.title }),
      el('span', { class: 'sec-toggle', text: open ? '收合 ▴' : '展開 ▾' })
    ]);
    const card = el('section', { class: 'panel' }, [head]);
    if (open) card.appendChild(el('div', { class: 'sec-body' }, [body]));
    return card;
  }

  function row(left, right, rightCls, url) {
    const kids = [el('span', { text: left }), el('span', { class: 'row-r ' + (rightCls || ''), text: right || '' })];
    return url ? el('a', { class: 'row', href: url, target: '_blank', rel: 'noopener noreferrer' }, kids) : el('div', { class: 'row' }, kids);
  }

  function coreBody() {
    const grid = el('div', { class: 'core-grid' });

    // 業務訂貨
    grid.appendChild(el('article', { class: 'card' }, [
      el('h2', { text: '業務訂貨' }),
      el('p', { class: 'muted small', text: 'GD 訂貨平台 · 向原廠補貨申請、追蹤到貨' }),
      el('p', { class: 'small', text: '訂貨狀態請到訂貨平台查看（下一版會在這裡顯示你的待辦數量）。' }),
      linkOrSpan(D.orderUrl, 'card-link', ['進入訂貨平台 →'])
    ]));

    // 技術文件
    const brands = Array.from(new Set(D.docs.map((d) => d.brand).filter(Boolean)));
    let pick = '全部', showAll = false;
    const list = el('div', { class: 'rows' });
    const chips = el('div', { class: 'chips' });
    const more = el('button', { class: 'card-link as-btn' });
    function drawDocs() {
      chips.textContent = '';
      ['全部'].concat(brands).forEach((b) => chips.appendChild(el('button', {
        class: 'chip' + (b === pick ? ' on' : ''), text: b, onclick: () => { pick = b; drawDocs(); } })));
      const docs = D.docs.filter((d) => pick === '全部' || d.brand === pick);
      list.textContent = '';
      (showAll ? docs : docs.slice(0, 5)).forEach((d) => list.appendChild(row(d.name, [d.type, d.date].filter(Boolean).join(' · '), '', safeUrl(d.url))));
      if (!docs.length) list.appendChild(el('p', { class: 'muted small', text: '目前沒有文件' }));
      more.hidden = docs.length <= 5;
      more.textContent = showAll ? '收起' : '顯示全部（' + docs.length + '）';
    }
    more.addEventListener('click', () => { showAll = !showAll; drawDocs(); });
    drawDocs();
    grid.appendChild(el('article', { class: 'card' }, [
      el('h2', { text: '技術文件' }),
      el('p', { class: 'muted small', text: '規格書 · 說明書 · 標案規格 · 認證' }),
      chips, list, more
    ]));

    // 停產資訊
    let eolAll = false;
    const eolList = el('div', { class: 'rows' });
    const eolMore = el('button', { class: 'card-link as-btn' });
    function drawEol() {
      eolList.textContent = '';
      (eolAll ? D.eol : D.eol.slice(0, 5)).forEach((x) => eolList.appendChild(
        row(x.model + ' → ' + (x.replace || '無直接替代'), x.lastOrder ? '最後訂貨 ' + x.lastOrder : (x.status || ''), x.lastOrder ? 'warn' : '')));
      if (!D.eol.length) eolList.appendChild(el('p', { class: 'muted small', text: '目前沒有停產資料' }));
      eolMore.hidden = D.eol.length <= 5;
      eolMore.textContent = eolAll ? '收起' : '完整清單（' + D.eol.length + '）';
    }
    eolMore.addEventListener('click', () => { eolAll = !eolAll; drawEol(); });
    drawEol();
    grid.appendChild(el('article', { class: 'card' }, [
      el('h2', { text: '停產資訊' }),
      el('p', { class: 'muted small', text: '停產型號 · 替代品 · 最後訂貨日' }),
      eolList, eolMore
    ]));
    return grid;
  }

  function toolsBody(tools) {
    return el('div', { class: 'tool-grid' }, tools.map((t) =>
      linkOrSpan(t.url, 'tool', [
        el('strong', { text: t.name }),
        el('span', { class: 'muted small', text: t.desc }),
        safeUrl(t.url) ? null : el('span', { class: 'tag', text: '尚未上線' })
      ])));
  }

  function recentBody() {
    if (!D.recent.length) return el('p', { class: 'muted small', text: '目前沒有更新' });
    return el('div', { class: 'rows' }, D.recent.map((r) =>
      el('div', { class: 'row recent' }, [el('span', { class: 'muted', text: r.date }), el('b', { text: r.kind }), el('span', { text: r.text })])));
  }

  /* ---------- 搜尋（只在已載入、已依權限過濾的資料裡找） ---------- */

  function search(q) {
    const box = $('search-results');
    q = q.trim().toLowerCase();
    box.textContent = '';
    if (!q || !D) { box.hidden = true; return; }
    const hit = (s) => String(s || '').toLowerCase().indexOf(q) >= 0;
    const docs = D.docs.filter((d) => hit(d.name) || hit(d.brand) || hit(d.cat)).slice(0, 10);
    const eol = D.eol.filter((x) => hit(x.model) || hit(x.replace) || hit(x.brand)).slice(0, 10);
    const tools = D.tools.filter((t) => hit(t.name) || hit(t.desc)).slice(0, 10);
    box.appendChild(el('h2', { class: 'res-title', text: '搜尋「' + q + '」' }));
    if (!docs.length && !eol.length && !tools.length) box.appendChild(el('p', { class: 'muted', text: '找不到符合的項目' }));
    if (eol.length) box.appendChild(el('div', { class: 'rows' }, [el('div', { class: 'label', text: '停產資訊' })].concat(
      eol.map((x) => row(x.model + ' → ' + (x.replace || '無直接替代'), x.lastOrder ? '最後訂貨 ' + x.lastOrder : x.status, 'warn')))));
    if (docs.length) box.appendChild(el('div', { class: 'rows' }, [el('div', { class: 'label', text: '技術文件' })].concat(
      docs.map((d) => row(d.name, d.brand, '', safeUrl(d.url))))));
    if (tools.length) box.appendChild(el('div', { class: 'rows' }, [el('div', { class: 'label', text: '工具' })].concat(
      tools.map((t) => row(t.name, safeUrl(t.url) ? '開啟' : '尚未上線', '', safeUrl(t.url))))));
    box.hidden = false;
  }

  /* ---------- 設定抽屜 ---------- */

  function renderSettings() {
    const ul = $('set-list');
    ul.textContent = '';
    const list = orderedSections();
    list.forEach((s, i) => {
      const cb = el('input', { type: 'checkbox', id: 'vis-' + s.id, 'aria-label': '顯示' + s.title });
      cb.checked = !prefs.hidden[s.id];
      cb.addEventListener('change', () => { prefs.hidden[s.id] = !cb.checked; renderSections(); savePrefs(); });
      const move = (d) => () => {
        const ord = list.map((x) => x.id);
        const j = i + d;
        if (j < 0 || j >= ord.length) return;
        ord.splice(j, 0, ord.splice(i, 1)[0]);
        prefs.order = ord; renderSettings(); renderSections(); savePrefs();
      };
      ul.appendChild(el('li', { class: 'set-row' }, [
        el('label', { for: 'vis-' + s.id, class: 'set-name', text: s.title }),
        el('button', { class: 'mini', 'aria-label': s.title + ' 上移', text: '↑', disabled: i === 0, onclick: move(-1) }),
        el('button', { class: 'mini', 'aria-label': s.title + ' 下移', text: '↓', disabled: i === list.length - 1, onclick: move(1) }),
        cb
      ]));
    });
    Array.from($('set-open').children).forEach((b) => b.classList.toggle('on', b.dataset.v === prefs.openMode));
  }

  /* ---------- 事件 ---------- */

  function bind() {
    $('btn-settings').addEventListener('click', () => { renderSettings(); $('drawer').hidden = false; });
    $('btn-close').addEventListener('click', () => { $('drawer').hidden = true; });
    $('drawer').addEventListener('click', (e) => { if (e.target === $('drawer')) $('drawer').hidden = true; });
    $('btn-logout').addEventListener('click', () => logout('已登出'));
    $('btn-collapse-all').addEventListener('click', () => {
      D.sections.forEach((s) => { prefs.collapsed[s.id] = true; }); renderSections(); if (prefs.openMode === 'remember') savePrefs();
    });
    $('btn-expand-all').addEventListener('click', () => {
      prefs.collapsed = {}; renderSections(); if (prefs.openMode === 'remember') savePrefs();
    });
    Array.from($('set-open').children).forEach((b) => b.addEventListener('click', () => {
      prefs.openMode = b.dataset.v; renderSettings(); savePrefs();
    }));
    let qt;
    $('q').addEventListener('input', (e) => { clearTimeout(qt); qt = setTimeout(() => search(e.target.value), 200); });

    // 閒置自動登出
    ['click', 'keydown', 'touchstart', 'scroll'].forEach((ev) => document.addEventListener(ev, () => { lastActive = Date.now(); }, { passive: true }));
    setInterval(() => {
      if (!token) return;
      if (Date.now() - lastActive > (CFG.IDLE_HOURS || 8) * 3600e3) { logout('閒置太久，已自動登出'); return; }
      // 憑證約 1 小時到期：快到期且使用者還在用時，請 Google 無聲換一張新的
      if (tokenExp(token) - Date.now() < 5 * 60e3 && window.google && google.accounts) google.accounts.id.prompt();
    }, 60e3);
  }

  document.addEventListener('DOMContentLoaded', () => { bind(); initGsi(); });
})();
