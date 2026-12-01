/* ==========================================================================
   Bilancio mensile – logica dell'app
   Nessuna dipendenza esterna. I dati sono salvati nel localStorage del browser.
   ========================================================================== */
'use strict';

(() => {
  // ---------------------------------------------------------------------------
  // Configurazione
  // ---------------------------------------------------------------------------
  const STORAGE_KEY = 'bilancio-mensile:v1';
  const MONTHS_IN_TREND = 6;
  const MAX_CATEGORY_ROWS = 8;
  const MAX_CENTS = 100_000_000_00; // 100 milioni di euro: limite di sicurezza

  const DEFAULT_CATEGORIES = {
    spesa: [
      'Casa', 'Bollette', 'Spesa alimentare', 'Trasporti', 'Ristoranti e bar',
      'Svago', 'Salute', 'Abbigliamento', 'Abbonamenti', 'Studio', 'Regali', 'Altro',
    ],
    entrata: ['Stipendio', 'Lavoro extra', 'Borsa di studio', 'Regali', 'Rimborsi', 'Vendite', 'Altro'],
  };

  // ---------------------------------------------------------------------------
  // Formattazione (italiano, euro)
  // ---------------------------------------------------------------------------
  const fmtMoney = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' });
  const fmtMoney0 = new Intl.NumberFormat('it-IT', {
    style: 'currency', currency: 'EUR', minimumFractionDigits: 0, maximumFractionDigits: 0,
  });
  const fmtPct = new Intl.NumberFormat('it-IT', { style: 'percent', maximumFractionDigits: 0 });
  const fmtMonthYear = new Intl.DateTimeFormat('it-IT', { month: 'long', year: 'numeric' });
  const fmtMonthName = new Intl.DateTimeFormat('it-IT', { month: 'long' });
  const fmtMonthShort = new Intl.DateTimeFormat('it-IT', { month: 'short' });
  const fmtDay = new Intl.DateTimeFormat('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });

  const MINUS = '−';
  const money = (cents) => fmtMoney.format(cents / 100);
  const signedMoney = (cents) => (cents < 0 ? MINUS : '') + fmtMoney.format(Math.abs(cents) / 100);
  const capitalize = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  // ---------------------------------------------------------------------------
  // Date
  // ---------------------------------------------------------------------------
  const pad = (n) => String(n).padStart(2, '0');
  const isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const todayISO = () => isoOf(new Date());
  const monthKeyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
  const monthKeyFromISO = (iso) => iso.slice(0, 7);
  const currentMonthKey = () => monthKeyOf(new Date());

  function dateFromMonthKey(key) {
    const [y, m] = key.split('-').map(Number);
    return new Date(y, m - 1, 1);
  }

  function shiftMonth(key, delta) {
    const d = dateFromMonthKey(key);
    d.setMonth(d.getMonth() + delta);
    return monthKeyOf(d);
  }

  function parseISODate(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d);
  }

  const monthTitle = (key) => capitalize(fmtMonthYear.format(dateFromMonthKey(key)));
  const monthName = (key) => fmtMonthName.format(dateFromMonthKey(key));

  // ---------------------------------------------------------------------------
  // Riferimenti al DOM
  // ---------------------------------------------------------------------------
  const $ = (id) => document.getElementById(id);
  const ui = {
    monthLabel: $('monthLabel'),
    prevMonth: $('prevMonth'),
    nextMonth: $('nextMonth'),
    todayBtn: $('todayBtn'),
    storageBanner: $('storageBanner'),
    totIncome: $('totIncome'),
    totExpense: $('totExpense'),
    totBalance: $('totBalance'),
    deltaIncome: $('deltaIncome'),
    deltaExpense: $('deltaExpense'),
    balanceNote: $('balanceNote'),
    formCard: $('formCard'),
    formTitle: $('formTitle'),
    form: $('txForm'),
    amount: $('amount'),
    date: $('date'),
    category: $('category'),
    categoryList: $('categoryList'),
    categoryChips: $('categoryChips'),
    note: $('note'),
    formError: $('formError'),
    submitBtn: $('submitBtn'),
    cancelEdit: $('cancelEdit'),
    trendChart: $('trendChart'),
    categoryChart: $('categoryChart'),
    catSub: $('catSub'),
    listFilter: $('listFilter'),
    txList: $('txList'),
    emptyList: $('emptyList'),
    exportJson: $('exportJson'),
    exportCsv: $('exportCsv'),
    importFile: $('importFile'),
    clearAll: $('clearAll'),
    tooltip: $('tooltip'),
    toast: $('toast'),
    toastText: $('toastText'),
    toastAction: $('toastAction'),
  };

  // ---------------------------------------------------------------------------
  // Stato
  // ---------------------------------------------------------------------------
  let transactions = [];
  let viewMonth = currentMonthKey();
  let editingId = null;
  let listFilter = 'tutti';
  let storageAvailable = true;

  // ---------------------------------------------------------------------------
  // Salvataggio
  // ---------------------------------------------------------------------------
  const newId = () =>
    (window.crypto && typeof crypto.randomUUID === 'function')
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

  /** Tiene solo i movimenti validi e normalizza i campi. */
  function sanitize(list) {
    if (!Array.isArray(list)) return [];
    const out = [];
    const seen = new Set();
    for (const raw of list) {
      if (!raw || typeof raw !== 'object') continue;
      const type = raw.type === 'entrata' || raw.type === 'spesa' ? raw.type : null;
      const amount = Number(raw.amount);
      const date = typeof raw.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.date) ? raw.date : null;
      const category = typeof raw.category === 'string' ? raw.category.trim().slice(0, 40) : '';
      if (!type || !date || !category || !Number.isInteger(amount) || amount <= 0 || amount > MAX_CENTS) continue;
      let id = typeof raw.id === 'string' && raw.id ? raw.id.slice(0, 64) : newId();
      if (seen.has(id)) id = newId();
      seen.add(id);
      out.push({
        id,
        type,
        amount,
        date,
        category,
        note: typeof raw.note === 'string' ? raw.note.trim().slice(0, 80) : '',
        createdAt: Number.isFinite(raw.createdAt) ? raw.createdAt : 0,
      });
    }
    return out;
  }

  function load() {
    let raw = null;
    try {
      raw = window.localStorage.getItem(STORAGE_KEY);
    } catch {
      storageAvailable = false;
      return [];
    }
    if (!raw) return [];
    try {
      const data = JSON.parse(raw);
      return sanitize(Array.isArray(data) ? data : data.transactions);
    } catch {
      // Dati illeggibili: li mettiamo da parte invece di sovrascriverli.
      try { localStorage.setItem(`${STORAGE_KEY}:illeggibile:${Date.now()}`, raw); } catch { /* ignora */ }
      return [];
    }
  }

  function save() {
    if (!storageAvailable) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, transactions }));
    } catch {
      showToast('Non sono riuscito a salvare: memoria del browser piena o bloccata.');
    }
  }

  // ---------------------------------------------------------------------------
  // Importi: accetta "12,50", "12.50", "1.234,56", "1234", "€ 8"
  // ---------------------------------------------------------------------------
  function parseAmountToCents(input) {
    let s = String(input).trim().replace(/[€\s ]/g, '');
    if (!s) return NaN;
    const hasComma = s.includes(',');
    const hasDot = s.includes('.');
    if (hasComma && hasDot) {
      // L'ultimo separatore è quello dei decimali.
      s = s.lastIndexOf(',') > s.lastIndexOf('.')
        ? s.replace(/\./g, '').replace(',', '.')
        : s.replace(/,/g, '');
    } else if (hasComma) {
      s = s.replace(',', '.');
    } else if (hasDot && /^\d{1,3}(\.\d{3})+$/.test(s)) {
      s = s.replace(/\./g, ''); // "1.500" = millecinquecento
    }
    if (!/^\d+(\.\d{1,2})?$/.test(s)) return NaN;
    return Math.round(parseFloat(s) * 100);
  }

  const centsToInput = (cents) =>
    (cents / 100).toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false });

  // ---------------------------------------------------------------------------
  // Calcoli
  // ---------------------------------------------------------------------------
  function totalsFor(monthKey) {
    let income = 0;
    let expense = 0;
    for (const t of transactions) {
      if (monthKeyFromISO(t.date) !== monthKey) continue;
      if (t.type === 'entrata') income += t.amount;
      else expense += t.amount;
    }
    return { income, expense, balance: income - expense };
  }

  function categoriesFor(type) {
    // Categorie dell'utente ordinate per uso, poi quelle predefinite.
    const counts = new Map();
    for (const t of transactions) {
      if (t.type !== type) continue;
      const key = t.category.toLocaleLowerCase('it');
      const entry = counts.get(key) || { name: t.category, n: 0 };
      entry.n += 1;
      counts.set(key, entry);
    }
    const used = [...counts.values()].sort((a, b) => b.n - a.n).map((e) => e.name);
    const all = [...used];
    for (const c of DEFAULT_CATEGORIES[type]) {
      if (!all.some((u) => u.toLocaleLowerCase('it') === c.toLocaleLowerCase('it'))) all.push(c);
    }
    return all;
  }

  // ---------------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------------
  function render() {
    hideTooltip();
    const isCurrent = viewMonth === currentMonthKey();
    ui.monthLabel.textContent = monthTitle(viewMonth);
    ui.todayBtn.hidden = isCurrent;
    ui.storageBanner.hidden = storageAvailable;
    renderTiles();
    renderTrend();
    renderCategories();
    renderList();
  }

  function renderTiles() {
    const cur = totalsFor(viewMonth);
    const prevKey = shiftMonth(viewMonth, -1);
    const prev = totalsFor(prevKey);

    ui.totIncome.textContent = money(cur.income);
    ui.totExpense.textContent = money(cur.expense);
    ui.totBalance.textContent = (cur.balance > 0 ? '+' : '') + signedMoney(cur.balance);
    ui.totBalance.classList.toggle('negative', cur.balance < 0);

    setDelta(ui.deltaIncome, cur.income, prev.income, monthName(prevKey), true);
    setDelta(ui.deltaExpense, cur.expense, prev.expense, monthName(prevKey), false);

    const note = ui.balanceNote;
    note.className = 'tile-note';
    if (cur.income === 0 && cur.expense === 0) {
      note.textContent = 'Nessun movimento registrato in questo mese.';
    } else if (cur.income === 0) {
      note.textContent = 'Nessuna entrata registrata in questo mese.';
      note.classList.add('bad');
    } else if (cur.balance >= 0) {
      const rate = cur.balance / cur.income;
      note.textContent = `▲ Hai messo da parte il ${fmtPct.format(rate)} delle entrate.`;
      note.classList.add('good');
    } else {
      note.textContent = `▼ Hai speso ${money(-cur.balance)} più di quanto è entrato.`;
      note.classList.add('bad');
    }
  }

  function setDelta(node, cur, prev, prevName, upIsGood) {
    node.className = 'tile-delta';
    if (prev === 0) {
      node.textContent = cur === 0 ? '' : `Nessun dato a ${prevName}`;
      return;
    }
    const change = (cur - prev) / prev;
    if (Math.abs(change) < 0.005) {
      node.textContent = `= come a ${prevName}`;
      return;
    }
    const up = change > 0;
    node.textContent = `${up ? '▲' : '▼'} ${fmtPct.format(Math.abs(change))} rispetto a ${prevName}`;
    node.classList.add(up === upIsGood ? 'good' : 'bad');
  }

  // ----- Grafico 1: entrate e spese degli ultimi mesi (colonne affiancate) -----

  const SVG_NS = 'http://www.w3.org/2000/svg';
  function svg(tag, attrs = {}) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
    return node;
  }

  function niceStep(raw) {
    if (raw <= 0) return 1;
    const base = 10 ** Math.floor(Math.log10(raw));
    const f = raw / base;
    const nice = f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10;
    return nice * base;
  }

  function formatAxis(eur) {
    if (eur >= 10000) {
      const k = eur / 1000;
      return `${k.toLocaleString('it-IT', { maximumFractionDigits: 1 })}k €`;
    }
    return fmtMoney0.format(eur);
  }

  /** Colonna con angoli superiori arrotondati (4px) e base squadrata. */
  function columnPath(x, w, yTop, yBase) {
    const h = yBase - yTop;
    const r = Math.min(4, h, w / 2);
    return [
      `M${x},${yBase}`,
      `V${yTop + r}`,
      `Q${x},${yTop} ${x + r},${yTop}`,
      `H${x + w - r}`,
      `Q${x + w},${yTop} ${x + w},${yTop + r}`,
      `V${yBase}`,
      'Z',
    ].join(' ');
  }

  let lastTrendWidth = 0;

  function renderTrend() {
    const box = ui.trendChart;
    box.replaceChildren();

    const keys = [];
    for (let i = MONTHS_IN_TREND - 1; i >= 0; i -= 1) keys.push(shiftMonth(viewMonth, -i));
    const data = keys.map((key) => ({ key, ...totalsFor(key) }));
    const maxCents = Math.max(0, ...data.map((d) => Math.max(d.income, d.expense)));

    if (maxCents === 0) {
      box.append(emptyNote('Aggiungi entrate e spese per confrontare i mesi.'));
      return;
    }

    const maxEur = maxCents / 100;
    const step = Math.max(1, niceStep(maxEur / 4));
    const top = Math.ceil(maxEur / step) * step;
    const ticks = [];
    for (let v = 0; v <= top + 1e-9; v += step) ticks.push(v);
    const tickLabels = ticks.map(formatAxis);

    const W = Math.max(280, Math.floor(box.clientWidth));
    lastTrendWidth = W;
    const H = 220;
    const m = {
      top: 10,
      right: 2,
      bottom: 28,
      left: Math.ceil(8 + Math.max(...tickLabels.map((s) => s.length)) * 6.4),
    };
    const pw = W - m.left - m.right;
    const ph = H - m.top - m.bottom;
    const yOf = (eur) => m.top + ph - (eur / top) * ph;
    const baseY = m.top + ph;

    const root = svg('svg', {
      width: W,
      height: H,
      viewBox: `0 0 ${W} ${H}`,
      role: 'group',
      'aria-label': `Entrate e spese da ${monthTitle(keys[0])} a ${monthTitle(keys[keys.length - 1])}`,
    });

    // Griglia ed etichette dell'asse Y
    ticks.forEach((v, i) => {
      const y = Math.round(yOf(v)) + 0.5;
      if (i > 0) root.append(svg('line', { x1: m.left, x2: W - m.right, y1: y, y2: y, class: 'grid' }));
      const label = svg('text', {
        x: m.left - 8, y, 'text-anchor': 'end', 'dominant-baseline': 'middle', class: 'tick',
      });
      label.textContent = tickLabels[i];
      root.append(label);
    });

    // Colonne
    const band = pw / data.length;
    const barW = Math.max(6, Math.min(24, Math.floor((band - 14) / 2)));
    const gap = 2;

    data.forEach((d, i) => {
      const gx = m.left + i * band;
      const cx = gx + band / 2;
      const g = svg('g', { class: `bar-group${d.key === viewMonth ? ' is-current' : ''}` });

      const hit = svg('rect', {
        x: gx + 1, y: m.top - 6, width: band - 2, height: ph + 6 + m.bottom, rx: 8,
        class: 'hit',
        tabindex: 0,
        role: 'button',
        'aria-label': `${monthTitle(d.key)}: entrate ${money(d.income)}, spese ${money(d.expense)}, saldo ${signedMoney(d.balance)}. Apri il mese.`,
      });
      g.append(hit);

      const series = [
        { value: d.income, cls: 'income', x: cx - gap / 2 - barW },
        { value: d.expense, cls: 'expense', x: cx + gap / 2 },
      ];
      for (const s of series) {
        if (s.value <= 0) continue; // un valore a zero non disegna niente
        const yTop = Math.min(yOf(s.value / 100), baseY - 2); // almeno 2px se > 0
        g.append(svg('path', { d: columnPath(s.x, barW, yTop, baseY), class: `bar ${s.cls}` }));
      }

      const label = svg('text', { x: cx, y: H - 8, 'text-anchor': 'middle', class: 'month-tick' });
      label.textContent = fmtMonthShort.format(dateFromMonthKey(d.key)).replace('.', '');
      g.append(label);

      const showTip = (evt) => showTooltip(trendTooltip(d), evt, hit);
      g.addEventListener('pointerenter', showTip);
      g.addEventListener('pointermove', showTip);
      g.addEventListener('pointerleave', hideTooltip);
      hit.addEventListener('focus', () => showTooltip(trendTooltip(d), null, hit));
      hit.addEventListener('blur', hideTooltip);
      const open = () => {
        if (viewMonth === d.key) return;
        viewMonth = d.key;
        onMonthChanged();
      };
      g.addEventListener('click', open);
      hit.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); }
      });

      root.append(g);
    });

    // Linea di base sopra le colonne
    root.append(svg('line', {
      x1: m.left, x2: W - m.right, y1: baseY + 0.5, y2: baseY + 0.5, class: 'axis',
    }));

    box.append(root);
  }

  function trendTooltip(d) {
    const frag = document.createDocumentFragment();
    const title = document.createElement('strong');
    title.textContent = monthTitle(d.key);
    frag.append(title);
    frag.append(ttRow('Entrate', money(d.income), 'income'));
    frag.append(ttRow('Spese', money(d.expense), 'expense'));
    const hr = document.createElement('hr');
    hr.className = 'tt-sep';
    frag.append(hr);
    frag.append(ttRow('Saldo', (d.balance > 0 ? '+' : '') + signedMoney(d.balance)));
    return frag;
  }

  function ttRow(label, value, dotClass) {
    const row = document.createElement('div');
    row.className = 'tt-row';
    const left = document.createElement('span');
    if (dotClass) {
      const dot = document.createElement('span');
      dot.className = `dot ${dotClass}`;
      left.append(dot);
    }
    left.append(label);
    const right = document.createElement('b');
    right.textContent = value;
    row.append(left, right);
    return row;
  }

  // ----- Grafico 2: spese per categoria (barre orizzontali) -----

  function renderCategories() {
    const box = ui.categoryChart;
    box.replaceChildren();
    ui.catSub.textContent = `Spese per categoria a ${monthName(viewMonth)}`;

    const groups = new Map();
    for (const t of transactions) {
      if (t.type !== 'spesa' || monthKeyFromISO(t.date) !== viewMonth) continue;
      const key = t.category.toLocaleLowerCase('it');
      const g = groups.get(key) || { name: t.category, amount: 0, count: 0 };
      g.amount += t.amount;
      g.count += 1;
      groups.set(key, g);
    }

    let rows = [...groups.values()].sort((a, b) => b.amount - a.amount);
    if (!rows.length) {
      box.append(emptyNote('Nessuna spesa registrata in questo mese.'));
      return;
    }

    const total = rows.reduce((s, r) => s + r.amount, 0);
    if (rows.length > MAX_CATEGORY_ROWS) {
      const head = rows.slice(0, MAX_CATEGORY_ROWS - 1);
      const rest = rows.slice(MAX_CATEGORY_ROWS - 1);
      head.push({
        name: `Altre ${rest.length} categorie`,
        amount: rest.reduce((s, r) => s + r.amount, 0),
        count: rest.reduce((s, r) => s + r.count, 0),
      });
      rows = head;
    }
    const max = Math.max(...rows.map((r) => r.amount));

    const list = document.createElement('ul');
    list.className = 'cat-list';
    for (const r of rows) {
      const share = r.amount / total;
      const li = document.createElement('li');
      li.className = 'cat-row';
      li.tabIndex = 0;
      li.setAttribute('aria-label', `${r.name}: ${money(r.amount)}, ${fmtPct.format(share)} delle spese, ${r.count} ${r.count === 1 ? 'movimento' : 'movimenti'}`);

      const name = document.createElement('div');
      name.className = 'cat-name';
      const nameText = document.createElement('span');
      nameText.textContent = r.name;
      const count = document.createElement('span');
      count.className = 'cat-count';
      count.textContent = `${r.count} ${r.count === 1 ? 'movimento' : 'movimenti'}`;
      name.append(nameText, count);

      const track = document.createElement('div');
      track.className = 'cat-track';
      const bar = document.createElement('div');
      bar.className = 'cat-bar';
      bar.style.setProperty('--f', String(r.amount / max));
      const value = document.createElement('span');
      value.className = 'cat-value';
      value.append(fmtMoney0.format(Math.round(r.amount / 100)) + ' ');
      const pct = document.createElement('small');
      pct.textContent = `· ${fmtPct.format(share)}`;
      value.append(pct);
      track.append(bar, value);

      li.append(name, track);

      const tip = () => {
        const frag = document.createDocumentFragment();
        const title = document.createElement('strong');
        title.textContent = r.name;
        frag.append(title);
        frag.append(ttRow('Totale', money(r.amount), 'expense'));
        frag.append(ttRow('Quota delle spese', fmtPct.format(share)));
        frag.append(ttRow('Movimenti', String(r.count)));
        return frag;
      };
      li.addEventListener('pointerenter', (e) => showTooltip(tip(), e, bar));
      li.addEventListener('pointermove', (e) => showTooltip(tip(), e, bar));
      li.addEventListener('pointerleave', hideTooltip);
      li.addEventListener('focus', () => showTooltip(tip(), null, bar));
      li.addEventListener('blur', hideTooltip);

      list.append(li);
    }
    box.append(list);
  }

  function emptyNote(text) {
    const p = document.createElement('p');
    p.className = 'chart-empty';
    p.textContent = text;
    return p;
  }

  // ----- Tooltip -----

  function showTooltip(content, evt, anchor) {
    // Sui touch il tooltip è superfluo: i valori sono già visibili.
    if (evt && evt.pointerType === 'touch') return;
    const tip = ui.tooltip;
    tip.replaceChildren(content);
    tip.hidden = false;
    const rect = tip.getBoundingClientRect();
    let x;
    let y;
    if (evt) {
      x = evt.clientX + 14;
      y = evt.clientY - rect.height - 12;
    } else {
      const a = anchor.getBoundingClientRect();
      x = a.left + a.width / 2 - rect.width / 2;
      y = a.top - rect.height - 8;
    }
    const vw = document.documentElement.clientWidth;
    if (x + rect.width > vw - 8) x = (evt ? evt.clientX - rect.width - 14 : vw - rect.width - 8);
    x = Math.max(8, x);
    if (y < 8) y = (evt ? evt.clientY + 18 : anchor.getBoundingClientRect().bottom + 8);
    tip.style.left = `${Math.round(x)}px`;
    tip.style.top = `${Math.round(y)}px`;
  }

  function hideTooltip() {
    ui.tooltip.hidden = true;
  }

  // ----- Elenco movimenti -----

  const ICON_EDIT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>';
  const ICON_DELETE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/></svg>';

  function renderList() {
    const items = transactions
      .filter((t) => monthKeyFromISO(t.date) === viewMonth && (listFilter === 'tutti' || t.type === listFilter))
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);

    ui.txList.replaceChildren();
    ui.emptyList.hidden = items.length > 0;
    ui.emptyList.textContent = listFilter === 'tutti'
      ? 'Nessun movimento in questo mese.'
      : `Nessuna ${listFilter === 'entrata' ? 'entrata' : 'spesa'} in questo mese.`;

    let lastDate = null;
    for (const t of items) {
      if (t.date !== lastDate) {
        lastDate = t.date;
        const day = document.createElement('li');
        day.className = 'tx-day';
        day.textContent = fmtDay.format(parseISODate(t.date));
        ui.txList.append(day);
      }

      const li = document.createElement('li');
      li.className = `tx${t.id === editingId ? ' is-editing' : ''}`;
      li.dataset.id = t.id;

      const dot = document.createElement('span');
      dot.className = `dot ${t.type === 'entrata' ? 'income' : 'expense'}`;
      dot.setAttribute('aria-hidden', 'true');

      const main = document.createElement('div');
      main.className = 'tx-main';
      const cat = document.createElement('p');
      cat.className = 'tx-cat';
      cat.textContent = t.category;
      main.append(cat);
      if (t.note) {
        const note = document.createElement('p');
        note.className = 'tx-note';
        note.textContent = t.note;
        main.append(note);
      }

      const amount = document.createElement('p');
      amount.className = 'tx-amount';
      amount.textContent = `${t.type === 'entrata' ? '+' : MINUS}${money(t.amount)}`;
      amount.setAttribute('aria-label', `${t.type === 'entrata' ? 'Entrata' : 'Spesa'} di ${money(t.amount)}`);

      const actions = document.createElement('div');
      actions.className = 'tx-actions';
      actions.innerHTML =
        `<button type="button" data-action="edit" aria-label="Modifica" title="Modifica">${ICON_EDIT}</button>` +
        `<button type="button" data-action="delete" aria-label="Elimina" title="Elimina">${ICON_DELETE}</button>`;

      li.append(dot, main, amount, actions);
      ui.txList.append(li);
    }
  }

  // ---------------------------------------------------------------------------
  // Form
  // ---------------------------------------------------------------------------
  const selectedType = () => ui.form.elements.type.value;

  function defaultDateForView() {
    return viewMonth === currentMonthKey() ? todayISO() : `${viewMonth}-01`;
  }

  function refreshCategoryOptions() {
    const type = selectedType();
    const cats = categoriesFor(type);

    ui.categoryList.replaceChildren(...cats.map((c) => {
      const o = document.createElement('option');
      o.value = c;
      return o;
    }));

    const current = ui.category.value.trim().toLocaleLowerCase('it');
    ui.categoryChips.replaceChildren(...cats.slice(0, 8).map((c) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.textContent = c;
      b.setAttribute('aria-pressed', String(c.toLocaleLowerCase('it') === current));
      b.addEventListener('click', () => {
        ui.category.value = c;
        ui.category.removeAttribute('aria-invalid');
        refreshCategoryOptions();
      });
      return b;
    }));

    ui.category.placeholder = type === 'entrata' ? 'es. Stipendio' : 'es. Spesa alimentare';
  }

  function setFormError(message, field) {
    ui.formError.textContent = message;
    for (const f of [ui.amount, ui.date, ui.category]) f.removeAttribute('aria-invalid');
    if (field) {
      field.setAttribute('aria-invalid', 'true');
      field.focus();
    }
  }

  function resetForm() {
    editingId = null;
    ui.form.reset();
    ui.form.elements.type.value = lastType;
    ui.date.value = defaultDateForView();
    ui.formTitle.textContent = 'Nuovo movimento';
    ui.submitBtn.textContent = 'Aggiungi';
    ui.cancelEdit.hidden = true;
    setFormError('');
    refreshCategoryOptions();
  }

  let lastType = 'spesa';

  function startEdit(id) {
    const t = transactions.find((x) => x.id === id);
    if (!t) return;
    editingId = id;
    ui.form.elements.type.value = t.type;
    ui.amount.value = centsToInput(t.amount);
    ui.date.value = t.date;
    ui.category.value = t.category;
    ui.note.value = t.note;
    ui.formTitle.textContent = 'Modifica movimento';
    ui.submitBtn.textContent = 'Salva modifiche';
    ui.cancelEdit.hidden = false;
    setFormError('');
    refreshCategoryOptions();
    renderList();
    ui.formCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function onSubmit(e) {
    e.preventDefault();
    const type = selectedType();
    const amount = parseAmountToCents(ui.amount.value);
    const date = ui.date.value;
    const category = ui.category.value.trim().slice(0, 40);
    const note = ui.note.value.trim().slice(0, 80);

    if (!Number.isFinite(amount) || amount <= 0) {
      setFormError('Inserisci un importo valido, ad esempio 12,50.', ui.amount);
      return;
    }
    if (amount > MAX_CENTS) {
      setFormError('Importo troppo grande.', ui.amount);
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setFormError('Scegli una data.', ui.date);
      return;
    }
    if (!category) {
      setFormError('Scrivi o scegli una categoria.', ui.category);
      return;
    }

    const wasEditing = Boolean(editingId);
    if (wasEditing) {
      const t = transactions.find((x) => x.id === editingId);
      if (t) Object.assign(t, { type, amount, date, category, note });
    } else {
      transactions.push({ id: newId(), type, amount, date, category, note, createdAt: Date.now() });
    }
    lastType = type;
    save();

    const txMonth = monthKeyFromISO(date);
    const moved = txMonth !== viewMonth;
    viewMonth = txMonth;
    resetForm();
    render();

    let msg;
    if (wasEditing) msg = 'Movimento aggiornato';
    else msg = type === 'entrata' ? `Entrata di ${money(amount)} aggiunta` : `Spesa di ${money(amount)} aggiunta`;
    if (moved) msg += ` (${monthTitle(txMonth)})`;
    showToast(msg);
  }

  // ---------------------------------------------------------------------------
  // Eliminazione con "Annulla"
  // ---------------------------------------------------------------------------
  function deleteTransaction(id) {
    const index = transactions.findIndex((t) => t.id === id);
    if (index === -1) return;
    const [removed] = transactions.splice(index, 1);
    if (editingId === id) resetForm();
    save();
    render();
    refreshCategoryOptions();
    showToast('Movimento eliminato', 'Annulla', () => {
      transactions.splice(Math.min(index, transactions.length), 0, removed);
      save();
      render();
      refreshCategoryOptions();
    });
  }

  // ---------------------------------------------------------------------------
  // Toast
  // ---------------------------------------------------------------------------
  let toastTimer = null;
  let toastHandler = null;

  function showToast(text, actionLabel, onAction) {
    clearTimeout(toastTimer);
    ui.toastText.textContent = text;
    toastHandler = onAction || null;
    ui.toastAction.hidden = !onAction;
    if (actionLabel) ui.toastAction.textContent = actionLabel;
    ui.toast.hidden = false;
    toastTimer = setTimeout(hideToast, onAction ? 6000 : 3000);
  }

  function hideToast() {
    ui.toast.hidden = true;
    toastHandler = null;
  }

  // ---------------------------------------------------------------------------
  // Backup: esporta / importa
  // ---------------------------------------------------------------------------
  function download(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportJson() {
    if (!transactions.length) { showToast('Non ci sono ancora movimenti da esportare.'); return; }
    const payload = {
      app: 'bilancio-mensile',
      version: 1,
      exportedAt: new Date().toISOString(),
      transactions,
    };
    download(`bilancio-backup-${todayISO()}.json`, JSON.stringify(payload, null, 2), 'application/json');
  }

  function csvCell(value) {
    let s = String(value);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // evita formule indesiderate in Excel
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }

  function exportCsv() {
    if (!transactions.length) { showToast('Non ci sono ancora movimenti da esportare.'); return; }
    const rows = [['Data', 'Tipo', 'Categoria', 'Descrizione', 'Importo (€)']];
    const sorted = [...transactions].sort((a, b) => a.date.localeCompare(b.date));
    for (const t of sorted) {
      const signed = (t.type === 'entrata' ? 1 : -1) * t.amount / 100;
      rows.push([
        csvCell(t.date),
        csvCell(t.type === 'entrata' ? 'Entrata' : 'Spesa'),
        csvCell(t.category),
        csvCell(t.note),
        signed.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false }),
      ]);
    }
    // Punto e virgola e virgola decimale: si apre bene con Excel in italiano.
    const csv = '﻿' + rows.map((r) => r.join(';')).join('\r\n');
    download(`bilancio-${todayISO()}.csv`, csv, 'text/csv;charset=utf-8');
  }

  function importJson(file) {
    const reader = new FileReader();
    reader.onload = () => {
      let incoming;
      try {
        const data = JSON.parse(String(reader.result));
        incoming = sanitize(Array.isArray(data) ? data : data.transactions);
      } catch {
        incoming = [];
      }
      if (!incoming.length) {
        showToast('Il file non contiene movimenti validi.');
        return;
      }
      const existing = new Set(transactions.map((t) => t.id));
      const fresh = incoming.filter((t) => !existing.has(t.id));
      const ok = window.confirm(
        `Nel file ci sono ${incoming.length} movimenti, di cui ${fresh.length} nuovi.\n` +
        'Vuoi aggiungerli a quelli già presenti? (I doppioni vengono ignorati.)',
      );
      if (!ok) return;
      transactions.push(...fresh);
      save();
      render();
      refreshCategoryOptions();
      showToast(`${fresh.length} movimenti importati`);
    };
    reader.onerror = () => showToast('Non riesco a leggere il file.');
    reader.readAsText(file);
  }

  function clearAll() {
    if (!transactions.length) { showToast('Non ci sono movimenti da cancellare.'); return; }
    const ok = window.confirm(
      `Vuoi davvero cancellare tutti i ${transactions.length} movimenti?\n` +
      "L'operazione non si può annullare: se ti servono, esporta prima un backup.",
    );
    if (!ok) return;
    transactions = [];
    resetForm();
    save();
    render();
    showToast('Tutti i movimenti sono stati cancellati.');
  }

  // ---------------------------------------------------------------------------
  // Navigazione tra i mesi
  // ---------------------------------------------------------------------------
  function onMonthChanged() {
    if (!editingId) ui.date.value = defaultDateForView();
    render();
  }

  // ---------------------------------------------------------------------------
  // Eventi
  // ---------------------------------------------------------------------------
  function bindEvents() {
    ui.prevMonth.addEventListener('click', () => { viewMonth = shiftMonth(viewMonth, -1); onMonthChanged(); });
    ui.nextMonth.addEventListener('click', () => { viewMonth = shiftMonth(viewMonth, 1); onMonthChanged(); });
    ui.todayBtn.addEventListener('click', () => { viewMonth = currentMonthKey(); onMonthChanged(); });

    ui.form.addEventListener('submit', onSubmit);
    ui.form.addEventListener('change', (e) => {
      if (e.target.name === 'type') {
        if (!editingId) lastType = selectedType();
        refreshCategoryOptions();
      }
    });
    ui.category.addEventListener('input', () => {
      ui.category.removeAttribute('aria-invalid');
      for (const chip of ui.categoryChips.children) {
        chip.setAttribute('aria-pressed', String(
          chip.textContent.toLocaleLowerCase('it') === ui.category.value.trim().toLocaleLowerCase('it'),
        ));
      }
    });
    ui.amount.addEventListener('input', () => ui.amount.removeAttribute('aria-invalid'));
    ui.cancelEdit.addEventListener('click', () => { resetForm(); renderList(); });

    ui.listFilter.addEventListener('change', () => { listFilter = ui.listFilter.value; renderList(); });
    ui.txList.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-action]');
      if (!btn) return;
      const id = btn.closest('.tx')?.dataset.id;
      if (!id) return;
      if (btn.dataset.action === 'edit') startEdit(id);
      else deleteTransaction(id);
    });

    ui.exportJson.addEventListener('click', exportJson);
    ui.exportCsv.addEventListener('click', exportCsv);
    ui.importFile.addEventListener('change', () => {
      const file = ui.importFile.files && ui.importFile.files[0];
      if (file) importJson(file);
      ui.importFile.value = '';
    });
    ui.clearAll.addEventListener('click', clearAll);

    ui.toastAction.addEventListener('click', () => {
      const handler = toastHandler;
      hideToast();
      if (handler) handler();
    });

    // Ridisegna il grafico se cambia la larghezza (rotazione, finestra).
    let resizeFrame = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(resizeFrame);
      resizeFrame = requestAnimationFrame(() => {
        if (Math.floor(ui.trendChart.clientWidth) !== lastTrendWidth) renderTrend();
      });
    });
    ro.observe(ui.trendChart);

    window.addEventListener('scroll', hideTooltip, { passive: true });

    // Se l'app è aperta in due schede, restano sincronizzate.
    window.addEventListener('storage', (e) => {
      if (e.key !== STORAGE_KEY) return;
      transactions = load();
      render();
      refreshCategoryOptions();
    });
  }

  // ---------------------------------------------------------------------------
  // Avvio
  // ---------------------------------------------------------------------------
  transactions = load();
  bindEvents();
  resetForm();
  render();
})();
