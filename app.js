(function () {
  'use strict';

  const C = window.Core;
  const KEY = 'saiswallo.v2';
  const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  const DAYS = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];

  const view = document.getElementById('view');
  const filtersBox = document.getElementById('filters');
  const sheetWrap = document.getElementById('sheet');
  const dateMain = document.getElementById('dateMain');
  const dateSub = document.getElementById('dateSub');
  const dayProgress = document.getElementById('dayProgress');
  let tg = (window.Telegram && window.Telegram.WebApp) || null;

  function refreshTg() {
    tg = (window.Telegram && window.Telegram.WebApp) || null;
    return tg;
  }

  let state = load();
  let tab = ['habits', 'stats', 'plan', 'settings'].includes(state.ui.tab) ? state.ui.tab : 'habits';
  let filter = 'Все';
  let chartDays = 14;
  let gesture = null;

  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));

  function normalizeHabit(h, i) {
    return {
      id: h.id || C.uid(),
      name: h.name || 'Привычка',
      emoji: h.emoji || '⭐',
      color: h.color || C.PALETTE[i % C.PALETTE.length],
      category: h.category || 'Здоровье',
      type: h.type === 'count' ? 'water' : (['check', 'water', 'timer', 'quit'].includes(h.type) ? h.type : 'check'),
      target: Math.max(1, Math.floor(h.target || 1)),
      step: Math.max(1, Math.floor(h.step || (h.type === 'count' ? 1 : 100))),
      unit: h.unit || '',
      freq: h.freq && h.freq.kind ? h.freq : { kind: 'daily' },
      createdAt: h.createdAt || C.keyOf(new Date()),
      order: typeof h.order === 'number' ? h.order : i,
      archived: !!h.archived,
      notes: h.notes || {},
      skips: Array.isArray(h.skips) ? h.skips : [],
    };
  }

  function load() {
    const base = { habits: [], logs: {}, slips: {}, timers: {}, ticks: {}, plan: { blocks: [] }, ui: { tab: 'habits' } };
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return base;
      const p = JSON.parse(raw);
      return {
        habits: (p.habits || []).map(normalizeHabit),
        logs: p.logs || {},
        slips: p.slips || {},
        timers: p.timers || {},
        ticks: p.ticks || {},
        plan: p.plan || { blocks: [] },
        ui: Object.assign({}, base.ui, p.ui || {}),
      };
    } catch (e) {
      return base;
    }
  }

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({
        habits: state.habits,
        logs: state.logs,
        slips: state.slips,
        timers: state.timers,
        ticks: state.ticks,
        plan: state.plan || { blocks: [] },
        ui: Object.assign({}, state.ui, { tab: tab }),
      }));
    } catch (e) { /* нет места */ }
  }

  function haptic(kind) {
    try {
      if (!tg || !tg.HapticFeedback) return;
      if (kind === 'success') tg.HapticFeedback.notificationOccurred('success');
      else tg.HapticFeedback.impactOccurred(kind || 'light');
    } catch (e) { /* вне Telegram */ }
  }

  function initTelegram() {
    if (!tg) return;
    try {
      tg.ready();
      tg.expand();
      tg.setHeaderColor('#08080a');
      tg.setBackgroundColor('#08080a');
    } catch (e) { /* вне Telegram */ }
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function activeHabits() {
    return state.habits.filter((h) => !h.archived).sort((a, b) => (a.order || 0) - (b.order || 0));
  }

  function findHabit(id) {
    return state.habits.find((h) => h.id === id);
  }

  function visibleHabits() {
    const list = activeHabits();
    const shown = filter === 'Все' ? list : list.filter((h) => h.category === filter);
    const tk = C.keyOf(new Date());
    // выполненные уезжают вниз, ожидающие остаются сверху
    return shown.slice().sort((a, b) => {
      const da = C.dayRatio(a, state.logs, tk) >= 1 ? 1 : 0;
      const db = C.dayRatio(b, state.logs, tk) >= 1 ? 1 : 0;
      if (da !== db) return da - db;
      return (a.order || 0) - (b.order || 0);
    });
  }

  /* ---------------------------- отметка ---------------------------- */

  function flashCard(id) {
    const card = document.querySelector(`.habit[data-id="${id}"]`);
    if (!card) return null;
    card.classList.add('flash');
    setTimeout(() => card.classList.remove('flash'), 520);
    return card;
  }

  function floatNumber(card, text, color) {
    if (!card) return;
    const el = document.createElement('span');
    el.className = 'float-num';
    el.textContent = text;
    el.style.color = color || '#f5f3f7';
    card.appendChild(el);
    setTimeout(() => el.remove(), 950);
  }

  function tickNow(h) {
    const tk = C.keyOf(new Date());
    state.ticks[h.id] = state.ticks[h.id] || {};
    state.ticks[h.id][tk] = state.ticks[h.id][tk] || [];
    state.ticks[h.id][tk].push(Date.now());
    if (state.ticks[h.id][tk].length > 80) state.ticks[h.id][tk].shift();
  }

  function addProgress(h, amount, withFloat) {
    const tk = C.keyOf(new Date());
    state.logs[h.id] = state.logs[h.id] || {};
    const store = state.logs[h.id];
    const target = C.targetOf(h);
    const cur = store[tk] || 0;
    const next = Math.max(0, Math.min(target, cur + amount));
    if (next <= 0) delete store[tk];
    else store[tk] = next;
    if (amount > 0) tickNow(h);
    haptic('success');
    save();
    render();
    const card = flashCard(h.id);
    if (withFloat && card) {
      const sign = amount > 0 ? '+' : '';
      floatNumber(card, `${sign}${amount} ${h.unit || ''}`.trim(), h.color);
    }
  }

  function markSlip(h) {
    const tk = C.keyOf(new Date());
    state.slips[h.id] = state.slips[h.id] || {};
    state.slips[h.id][tk] = (state.slips[h.id][tk] || 0) + 1;
    haptic('medium');
    save();
    render();
    const card = flashCard(h.id);
    if (card) floatNumber(card, 'срыв', '#d98a8a');
  }

  function toggleToday(h) {
    if (h.type === 'water') {
      const tk = C.keyOf(new Date());
      const cur = (state.logs[h.id] && state.logs[h.id][tk]) || 0;
      const target = C.targetOf(h);
      if (cur >= target) {
        haptic('light');
        return;
      }
      addProgress(h, Math.max(1, h.step || 100), true);
      return;
    }
    if (h.type === 'timer') {
      startTimer(h);
      return;
    }
    const tk = C.keyOf(new Date());
    state.logs[h.id] = state.logs[h.id] || {};
    const store = state.logs[h.id];
    if (store[tk]) delete store[tk];
    else {
      store[tk] = 1;
      tickNow(h);
    }
    haptic('success');
    save();
    render();
    flashCard(h.id);
  }

  /* ---------------------------- таймер ---------------------------- */

  let timerTick = null;
  let activeTimer = null;

  function startTimer(h) {
    const tk = C.keyOf(new Date());
    const done = (state.logs[h.id] && state.logs[h.id][tk]) || 0;
    const target = C.targetOf(h);
    const left = Math.max(0, target - done);
    if (left <= 0) {
      haptic('light');
      return;
    }
    const spentSec = (state.timers[h.id] && state.timers[h.id].spent) || 0;
    const remaining = Math.max(0, target * 60 - done * 60 - spentSec);
    if (remaining <= 0) {
      delete state.timers[h.id];
      addProgress(h, 1, true);
      return;
    }
    state.timers[h.id] = { spent: spentSec, startedAt: Date.now() };
    save();

    openSheet(`<div class="sheet-grip"></div>
      <button class="sheet-close" type="button" data-close>×</button>
      <h2>${esc(h.name)}</h2>
      <p class="sheet-sub">Считает по реальным часам, без паузы.</p>
      <div class="timer-ring" id="tm-num">${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, '0')}</div>
      <p class="sheet-sub" id="tm-hint">Осталось до цели: ${Math.max(1, Math.ceil(remaining / 60))} мин</p>
      <div class="sheet-actions">
        <button class="btn primary" type="button" data-tm-stop>Остановить</button>
      </div>`);

    const num = document.getElementById('tm-num');
    const hint = document.getElementById('tm-hint');

    function settle(credit) {
      const st = state.timers[h.id] || {};
      const started = st.startedAt || Date.now();
      const spentBefore = st.spent || 0;
      const now = Date.now();
      const passed = credit ? Math.round((now - started) / 1000) : 0;
      const spent = spentBefore + Math.max(0, passed);
      const minutes = Math.floor(spent / 60);
      const rest = spent - minutes * 60;
      if (minutes > 0) {
        addProgress(h, minutes, true);
      }
      if (rest > 0 && credit) state.timers[h.id] = { spent: rest, startedAt: null };
      else delete state.timers[h.id];
      save();
    }

    activeTimer = { id: h.id, settle: () => settle(true) };

    const stop = () => {
      if (timerTick) clearInterval(timerTick);
      timerTick = null;
      activeTimer = null;
      settle(true);
      closeSheet();
      render();
    };

    const tick = () => {
      const st = state.timers[h.id];
      if (!st || !st.startedAt) return;
      const passed = Math.floor((Date.now() - st.startedAt) / 1000);
      const rest = remaining - passed;
      if (rest <= 0) {
        if (timerTick) clearInterval(timerTick);
        timerTick = null;
        activeTimer = null;
        // остаток меньше минуты тоже считается: иначе таймер зацикливается на «осталось 1 мин»
        const full = Math.max(1, Math.ceil(remaining / 60));
        delete state.timers[h.id];
        haptic('success');
        addProgress(h, full, true);
        closeSheet();
        render();
        return;
      }
      const m = Math.floor(rest / 60);
      const s = rest % 60;
      if (num) num.textContent = `${m}:${String(s).padStart(2, '0')}`;
      if (hint) hint.textContent = `Осталось до цели: ${Math.max(1, Math.ceil(rest / 60))} мин`;
    };

    timerTick = setInterval(tick, 500);
    tick();

    document.querySelector('[data-tm-stop]').addEventListener('click', stop);
  }

  /* ---------------------------- рендер ---------------------------- */

  let slideOn = false;
  let statsOn = false;
  let prevTab = 'habits';

  function animateStats() {
    const cards = $$('#view .stat-hero, #view .card, #view .kpi');
    cards.forEach((el, i) => {
      el.classList.add('rise');
      el.style.setProperty('--i', i);
    });
    const bars = $$('#view .bar, #view .wd-fill');
    bars.forEach((el, i) => {
      el.classList.add('grow');
      el.style.setProperty('--i', i);
    });
    const cats = $$('#view .cat-fill');
    cats.forEach((el, i) => {
      el.classList.add('grow');
      el.style.setProperty('--i', i);
    });
  }

  function scrollYearMaps() {
    const go = () => {
      $$('.yearmap-wrap').forEach((wrap) => {
        if (wrap.clientWidth > 0) wrap.scrollLeft = wrap.scrollWidth;
      });
    };
    go();
    requestAnimationFrame(go);
  }

  function render() {
    $$('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    renderHeader();
    renderFilters();
    if (tab === 'habits') {
      if (prevTab !== 'habits') slideOn = true;
      renderHabits();
    } else if (tab === 'stats') {
      if (prevTab !== 'stats') statsOn = true;
      renderStats();
      if (statsOn) animateStats();
    } else if (tab === 'plan') renderPlan();
    else renderSettings();
    prevTab = tab;
    slideOn = false;
    statsOn = false;
    scrollYearMaps();
  }

  function renderHeader() {
    const now = new Date();
    const tk = C.keyOf(now);
    const d = C.parseKey(tk);
    dateMain.textContent = `${d.getDate()} ${MONTHS[d.getMonth()]}`;
    dateSub.textContent = DAYS[d.getDay()];
    const p = C.todayProgress(activeHabits(), state.logs, tk);
    dayProgress.textContent = `${p.done} / ${p.total}`;
  }

  function renderFilters() {
    const cats = ['Все'].concat(Array.from(new Set(activeHabits().map((h) => h.category))));
    if (!cats.includes(filter)) filter = 'Все';
    filtersBox.innerHTML = cats.map((c) => `<button class="chip${c === filter ? ' active' : ''}" type="button" data-filter="${esc(c)}">${esc(c)}</button>`).join('');
  }

  function heatmapHTML(h, weeks, cls) {
    const tk = C.keyOf(new Date());
    const cols = C.heatmapWeeks(tk, weeks);
    let html = `<div class="heat ${cls || ''}" style="--c:${h.color}">`;
    cols.forEach((col) => {
      html += '<div class="hcol">';
      col.forEach((k) => {
        const before = h.createdAt && k < h.createdAt;
        const future = k > tk;
        const done = C.dayRatio(h, state.logs, k) >= 1;
        const c = ['hcell'];
        if (done) c.push('on');
        if (future) c.push('future');
        if (before) c.push('future');
        if (k === tk) c.push('today');
        html += `<div class="${c.join(' ')}"></div>`;
      });
      html += '</div>';
    });
    html += '</div>';
    return html;
  }

  function cardHTML(h, i) {
    const tk = C.keyOf(new Date());
    const r = C.dayRatio(h, state.logs, tk);
    const done = r >= 1;
    const streak = h.type === 'quit' ? C.quitStreak(h, state.slips, tk) : C.currentStreak(h, state.logs, tk);
    const prog = h.type === 'water' || h.type === 'timer' ? C.valueOf(h, state.logs, tk) : 0;
    const st = C.monthStats(h, state.logs, Number(tk.slice(0, 4)), Number(tk.slice(5, 7)) - 1, tk);
    const slipToday = C.slipCount(state.slips, h, tk);
    const glow = !done ? '' : h.type === 'quit' ? '' : streak >= 30 ? ' g3' : streak >= 14 ? ' g2' : '';
    const slide = slideOn ? ' slide' : '';
    const dark = C.isDark(h.color) ? ' dark' : '';
    const quitCls = h.type === 'quit' ? ' quit-type' : '';
    return `<article class="habit${done ? ' done' : ''}${glow}${slide}${dark}${quitCls}" data-id="${h.id}" style="--c:${h.color};--i:${i || 0}">
      <div class="hrow">
        <span class="grip" data-grip aria-label="Переставить"></span>
        <div class="hava">${h.emoji}</div>
        <div style="min-width:0;flex:1" data-open>
          <div class="hname">${esc(h.name)}</div>
          <div class="hsub">
            <span class="streak-badge">🔥 ${streak}</span>
            ${h.type === 'water' || h.type === 'timer'
              ? `<span class="prog-badge">${prog} / ${C.targetOf(h)} ${esc(h.unit || '')}</span>`
              : `<span>${esc(C.freqLabel(h))}</span>`}
          </div>
        </div>
        ${h.type === 'quit' ? `<button class="check shield" type="button" data-check aria-label="День без срыва">
          ${done ? '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 3l7 3v6c0 4.2-2.9 7.6-7 9-4.1-1.4-7-4.8-7-9V6l7-3z"/></svg>' : ''}
        </button>` : `<button class="check" type="button" data-check aria-label="Отметить">
          ${done ? '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="3"><path d="M4 12l5 5L20 6"/></svg>' : ''}
        </button>`}
      </div>
      ${heatmapHTML(h, 12)}
      ${h.type === 'quit' ? `<button class="slip" type="button" data-slip aria-label="Сорвался">${slipToday ? slipToday : ''}</button>` : ''}
      <div class="hfoot"><span>${esc(h.category)}</span><b>${Math.round(st.percent)}% за месяц</b></div>
    </article>`;
  }

  function emptyHTML() {
    return `<div class="empty">
      <div class="empty-emoji">✨</div>
      <div class="empty-title">Добавь первую привычку</div>
      <p class="empty-text">Иконка, цвет и расписание. Сетка прогресса появится сразу.</p>
      <button class="btn primary" type="button" data-add>Добавить привычку</button>
    </div>`;
  }

  function renderHabits() {
    const list = visibleHabits();
    view.innerHTML = list.length ? `<div class="list">${list.map(cardHTML).join('')}</div>` : emptyHTML();
    $$('.habit').forEach(attachGestures);
  }

  const STATS_BLOCKS = [
    ['hero', 'Сводка'],
    ['kpi', 'Показатели'],
    ['chart', 'Динамика'],
    ['trend', 'Тренд за 30 дней'],
    ['week', 'Сравнение недель'],
    ['bestworst', 'Лучший и худший день'],
    ['hours', 'Время отметок'],
    ['weekdays', 'По дням недели'],
    ['cats', 'По категориям'],
    ['quit', 'Избавление'],
    ['yearmap', 'За год'],
  ];

  function statsOrder() {
    const saved = (state.ui && state.ui.statsOrder) || [];
    const known = STATS_BLOCKS.map((b) => b[0]);
    const order = saved.filter((id) => known.includes(id));
    known.forEach((id) => {
      if (!order.includes(id)) order.push(id);
    });
    return order;
  }

  function moveBlock(id, dir) {
    const order = statsOrder();
    const i = order.indexOf(id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= order.length) return;
    order[i] = order[j];
    order[j] = id;
    state.ui = state.ui || {};
    state.ui.statsOrder = order;
    save();
    render();
    openStatsSettings();
  }

  function wireOrderDrag() {
    const list = document.getElementById('order-list');
    if (!list) return;
    let row = null;
    let idx = 0;
    let startY = 0;
    let rowH = 0;
    let target = 0;

    const clear = () => {
      $$('#order-list .order-row').forEach((el) => {
        el.style.transform = '';
        el.classList.remove('dragging');
      });
    };

    const onMove = (e) => {
      if (!row) return;
      if (e.cancelable) e.preventDefault();
      const shift = e.clientY - startY;
      row.style.transform = `translateY(${shift}px)`;
      target = Math.max(0, Math.min(list.children.length - 1, idx + Math.round(shift / rowH)));
      $$('#order-list .order-row').forEach((el, i) => {
        if (el === row) return;
        let s = 0;
        if (i > idx && i <= target) s = -rowH;
        if (i < idx && i >= target) s = rowH;
        el.style.transform = s ? `translateY(${s}px)` : '';
      });
    };

    const onUp = () => {
      if (!row) return;
      const id = row.dataset.orderId;
      list.removeEventListener('pointermove', onMove);
      list.removeEventListener('pointerup', onUp);
      list.removeEventListener('pointercancel', onUp);
      const order = statsOrder().filter((x) => x !== id);
      order.splice(target, 0, id);
      row = null;
      clear();
      state.ui = state.ui || {};
      state.ui.statsOrder = order;
      save();
      render();
      openStatsSettings();
    };

    list.addEventListener('pointerdown', (e) => {
      const el = e.target.closest('.order-row');
      if (!el) return;
      row = el;
      idx = Array.prototype.indexOf.call(list.children, el);
      startY = e.clientY;
      rowH = el.getBoundingClientRect().height + 8 || 52;
      target = idx;
      row.classList.add('dragging');
      if (row.setPointerCapture && e.pointerId !== undefined) {
        try { row.setPointerCapture(e.pointerId); } catch (err) { /* нет захвата */ }
      }
      list.addEventListener('pointermove', onMove);
      list.addEventListener('pointerup', onUp);
      list.addEventListener('pointercancel', onUp);
    });
  }

  function openStatsSettings() {
    const order = statsOrder();
    const label = (id) => (STATS_BLOCKS.find((b) => b[0] === id) || [id, id])[1];
    openSheet(`<div class="sheet-grip"></div>
      <button class="sheet-close" type="button" data-close>×</button>
      <h2>Плашки статистики</h2>
      <p class="sheet-sub">Держи строку и тяни вверх или вниз.</p>
      <div class="order-list" id="order-list">
        ${order.map((id) => `<div class="order-row" data-order-id="${id}">
          <span class="drag-handle" aria-hidden="true">≡</span>
          <span class="order-name">${label(id)}</span>
        </div>`).join('')}
      </div>
      
      <div class="sheet-actions">
        <button class="btn" type="button" data-reset-order>Сбросить порядок</button>
      </div>`);

    wireOrderDrag();
  }

  function renderStats() {
    const tk = C.keyOf(new Date());
    const habits = activeHabits();
    const y = Number(tk.slice(0, 4));
    const m = Number(tk.slice(5, 7)) - 1;

    if (!habits.length) {
      view.innerHTML = emptyHTML();
      return;
    }

    const total = C.totalDaysDone(habits, state.logs);
    const best = habits.reduce((a, h) => Math.max(a, C.currentStreak(h, state.logs, tk)), 0);
    const percent = C.overallPercent(habits, state.logs, y, m, tk);
    const prevDate = new Date(y, m - 1, 1);
    const prevPercent = C.overallPercent(habits, state.logs, prevDate.getFullYear(), prevDate.getMonth(), tk);
    const delta = percent - prevPercent;
    const series = C.dailySeries(habits, state.logs, tk, chartDays);
    const active = series.filter((p) => p.ratio !== null);
    const avgDay = active.length ? (active.reduce((a, p) => a + p.ratio, 0) / active.length) * 100 : 0;
    const perfect = C.perfectDaysCount(habits, state.logs, C.addDays(tk, -29), tk);
    const weekday = C.weekdayAverages(habits, state.logs, tk, 8);
    const cats = C.categoryStats(habits, state.logs, y, m, tk);
    const firstKey = habits.reduce((a, h) => (a && a < h.createdAt ? a : h.createdAt), null) || tk;
    const daysTracked = Math.max(1, Math.round((C.parseKey(tk) - C.parseKey(firstKey)) / 86400000) + 1);

    const B = {};

    B.hero = `<section class="stat-hero">
      <div class="big-num">${total}</div>
      <div class="big-lbl">всего отметок</div>
      <div class="mini-stats">
        <div><b>${best}</b><span>серия</span></div>
        <div><b>${Math.round(percent)}%</b><span>за месяц</span></div>
        <div><b>${habits.length}</b><span>привычек</span></div>
      </div>
    </section>`;

    B.kpi = `<section class="kpi-grid">
      <div class="kpi">
        <div class="kpi-val">${Math.round(percent)}%<span class="delta ${delta >= 0 ? 'up' : 'down'}">${delta >= 0 ? '+' : ''}${Math.round(delta)}</span></div>
        <div class="kpi-lbl">выполнение за месяц</div>
      </div>
      <div class="kpi"><div class="kpi-val">${Math.round(avgDay)}%</div><div class="kpi-lbl">средний день</div></div>
      <div class="kpi"><div class="kpi-val">${perfect}</div><div class="kpi-lbl">идеальных дней из 30</div></div>
      <div class="kpi"><div class="kpi-val">${daysTracked}</div><div class="kpi-lbl">дней в трекере</div></div>
    </section>`;

    B.chart = `<section class="card">
      <div class="card-title">Динамика</div>
      <div class="mini-tabs">
        ${[7, 14, 30].map((d) => `<button class="mini-tab${d === chartDays ? ' active' : ''}" type="button" data-days="${d}">${d} дней</button>`).join('')}
      </div>
      <div class="chart">${series.map((p) => {
        const v = Math.round((p.ratio || 0) * 100);
        return `<div class="bar${v ? '' : ' zero'}" style="height:${Math.max(3, v)}%"></div>`;
      }).join('')}</div>
      <div class="chart-lbl"><span>${chartDays} дней назад</span><span>сегодня</span></div>
    </section>`;

    const trend = C.dailySeries(habits, state.logs, tk, 30);
    const W = 300;
    const H = 110;
    const pts = trend.map((p, i) => `${(i * W) / Math.max(1, trend.length - 1)},${H - p.ratio * (H - 10)}`).join(' ');
    const area = `0,${H} ${pts} ${W},${H}`;
    const dm = (k) => {
      const d = C.parseKey(k);
      return `${d.getDate()}.${String(d.getMonth() + 1).padStart(2, '0')}`;
    };
    const tickIdx = [0, 7, 14, 21, 29].filter((i) => i < trend.length);

    B.trend = `<section class="card">
      <div class="card-title">Тренд за 30 дней</div>
      <div class="trend">
        <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
          <polygon class="trend-area" points="${area}"></polygon>
          <polyline class="trend-line" points="${pts}"></polyline>
        </svg>
        <div class="trend-dates">${tickIdx.map((i) => `<span>${dm(trend[i].key)}</span>`).join('')}</div>
      </div>
    </section>`;

    const thisWeek = trend.slice(-7).reduce((a, p) => a + p.ratio, 0) / 7 * 100;
    const prevWeek = trend.slice(-14, -7).reduce((a, p) => a + p.ratio, 0) / 7 * 100;
    const weekDelta = thisWeek - prevWeek;

    B.week = `<section class="card">
      <div class="card-title">Сравнение недель</div>
      <div class="week-compare">
        <div class="wc-col"><b>${Math.round(prevWeek)}%</b><span>прошлая</span></div>
        <div class="wc-arrow ${weekDelta >= 0 ? 'up' : 'down'}">${weekDelta >= 0 ? '↑' : '↓'} ${Math.abs(Math.round(weekDelta))}%</div>
        <div class="wc-col"><b>${Math.round(thisWeek)}%</b><span>текущая</span></div>
      </div>
    </section>`;

    const month = trend.filter((p) => p.key >= C.fmtKey(y, m, 1));
    const bestDay = month.reduce((a, p) => (p.ratio > a.ratio ? p : a), month[0] || { key: tk, ratio: 0 });
    const worstDay = month.reduce((a, p) => (p.ratio < a.ratio ? p : a), month[0] || { key: tk, ratio: 0 });
    const dayLabel = (k) => {
      const d = C.parseKey(k);
      return `${C.WD[C.weekdayIndex(k)]}, ${d.getDate()}.${String(d.getMonth() + 1).padStart(2, '0')}`;
    };

    B.bestworst = `<section class="card">
      <div class="card-title">Лучший и худший день</div>
      <div class="cat-row"><span class="cat-name">Лучший</span><span class="day-name">${dayLabel(bestDay.key)}</span><b class="quit-num good">${Math.round(bestDay.ratio * 100)}%</b></div>
      <div class="cat-row"><span class="cat-name">Худший</span><span class="day-name">${dayLabel(worstDay.key)}</span><b class="quit-num bad">${Math.round(worstDay.ratio * 100)}%</b></div>
    </section>`;

    const hours = new Array(24).fill(0);
    const since = C.addDays(tk, -30);
    Object.keys(state.ticks || {}).forEach((id) => {
      const days = state.ticks[id] || {};
      Object.keys(days).forEach((k) => {
        if (k < since) return;
        (days[k] || []).forEach((ts) => {
          hours[new Date(ts).getHours()] += 1;
        });
      });
    });
    const maxHour = Math.max(1, ...hours);

    B.hours = `<section class="card">
      <div class="card-title">В какие часы отмечаешь</div>
      ${hours.reduce((a, b) => a + b, 0) === 0
        ? '<p class="empty-hint">Появится, когда наберутся отметки. Время записывается с этого момента.</p>'
        : `<div class="hours">${hours.map((v, i) => `<div class="hour-col"><div class="hour-bar" style="height:${Math.round((v / maxHour) * 46) + (v ? 3 : 0)}px"></div><span>${i % 6 === 0 ? i : ''}</span></div>`).join('')}</div>`}
    </section>`;

    B.weekdays = `<section class="card">
      <div class="card-title">По дням недели</div>
      <div class="wd-chart">
        ${weekday.map((v, i) => `<div class="wd-col">
          <div class="wd-fill" style="height:${Math.max(3, Math.round(v * 100))}%"></div>
          <div class="wd-lbl">${C.WD[i]}</div>
        </div>`).join('')}
      </div>
    </section>`;

    B.cats = `<section class="card">
      <div class="card-title">По категориям</div>
      ${cats.map((c) => `<div class="cat-row">
        <div class="cat-name">${esc(c.category)}</div>
        <div class="cat-bar"><div class="cat-fill" style="width:${Math.round(c.percent)}%"></div></div>
        <div class="cat-pct">${Math.round(c.percent)}%</div>
      </div>`).join('')}
    </section>`;

    const quitHabits = habits.filter((h) => h.type === 'quit');
    if (quitHabits.length) {
      const from = C.fmtKey(y, m, 1);
      B.quit = `<section class="card">
        <div class="card-title">Избавление</div>
        ${quitHabits.map((h) => {
          const slips = C.slipTotal(state.slips, h, from, tk);
          const clean = C.cleanDaysOf(h, state.slips, y, m, tk);
          return `<div class="cat-row">
            <span class="cat-name">${esc(h.name)}</span>
            <span class="quit-num good">${clean} чистых</span>
            <span class="quit-num bad">${slips} срыв${slips === 1 ? '' : slips > 1 && slips < 5 ? 'а' : 'ов'}</span>
          </div>`;
        }).join('')}
      </section>`;
    }

    const sorted = habits.slice().sort((a, b) => {
      const sa = C.monthStats(a, state.logs, y, m, tk).percent;
      const sb = C.monthStats(b, state.logs, y, m, tk).percent;
      return sb - sa;
    });
    const accOpen = !!(state.ui && state.ui.habitsOpen);

    B.yearmap = `<section class="card accordion${accOpen ? ' open' : ''}">
      <div class="card-title">За год</div>
      <div class="yearmap-wrap">${yearMapHTML(habits)}</div>
      <button class="acc-head acc-bottom" type="button" data-accordion aria-expanded="${accOpen}">
        <span class="acc-label">Привычки</span>
        <span class="acc-arrow">▾</span>
      </button>
      ${accOpen ? `<div class="acc-body">${habitRows(sorted, tk).join('')}</div>` : ''}
    </section>`;

    const order = statsOrder();
    const body = order.filter((id) => B[id]).map((id) => B[id]).join('');

    view.innerHTML = `<div class="stats-bar">
        <span class="stats-bar-title">Статистика</span>
        <button class="icon-btn" type="button" data-stats-settings aria-label="Настроить плашки">
          <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8">
            <path d="M4 7h10M4 12h16M4 17h7"/><circle cx="17" cy="7" r="2"/><circle cx="14" cy="17" r="2"/>
          </svg>
        </button>
      </div>${body}`;
  }

  function yearMapHTML(habits) {
    const tk = C.keyOf(new Date());
    const cols = C.heatmapWeeks(tk, 53);
    let html = '<div class="yearmap">';
    cols.forEach((col) => {
      html += '<div class="hcol">';
      col.forEach((k) => {
        const r = C.overallDayRatio(habits, state.logs, k);
        const future = k > tk;
        const c = ['hcell'];
        if (future) c.push('future');
        else if (r !== null && r >= 0.999) c.push('full');
        else if (r !== null && r > 0.5) c.push('half');
        html += `<div class="${c.join(' ')}"></div>`;
      });
      html += '</div>';
    });
    html += '</div>';
    return html;
  }

  function habitRows(habits, tk) {
    return habits.map((h) => {
      const st = C.monthStats(h, state.logs, Number(tk.slice(0, 4)), Number(tk.slice(5, 7)) - 1, tk);
      const streak = C.currentStreak(h, state.logs, tk);
      return `<section class="card" data-open-habit="${h.id}" style="--c:${h.color}">
        <div class="habit-row" style="border-bottom:0;padding:0">
          <div class="hava" style="width:36px;height:36px;font-size:18px">${h.emoji}</div>
          <div style="min-width:0;flex:1">
            <div class="hr-name">${esc(h.name)}</div>
            <div class="hr-sub">серия ${streak} · ${esc(h.category)}</div>
          </div>
          <div class="hr-pct">${Math.round(st.percent)}%</div>
        </div>
        ${heatmapHTML(h, 10, 'mini')}
      </section>`;
    });
  }

  function fmtMin(total) {
    const m = ((total % 1440) + 1440) % 1440;
    return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  }

  function planBlocks() {
    state.plan = state.plan || { blocks: [] };
    state.plan.blocks = state.plan.blocks || [];
    return state.plan.blocks;
  }

  function renderPlan() {
    const now = new Date();
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const H = 56;
    const blocks = planBlocks().slice().sort((a, b) => a.start - b.start);

    const hours = Array.from({ length: 24 }, (_, i) => `<div class="ph-row"><span class="ph-lbl">${String(i).padStart(2, '0')}:00</span></div>`).join('');

    // раскладываем по «дорожкам», если время совпадает
    const laneEnd = [];
    blocks.forEach((b) => {
      let lane = 0;
      while (laneEnd[lane] !== undefined && b.start - laneEnd[lane] < 30) lane += 1;
      laneEnd[lane] = b.start;
      b._lane = lane;
    });

    const items = blocks.map((b) => {
      const h = findHabit(b.habitId);
      const color = h ? h.color : '#8f8a9f';
      const top = (b.start / 60) * H + (b._lane || 0) * 36;
      const tk = C.keyOf(new Date());
      const doneToday = h && (h.type === 'water' || h.type === 'timer')
        ? C.dayRatio(h, state.logs, tk) >= 1
        : h ? !!(state.logs[h.id] && state.logs[h.id][tk]) : false;
      return `<button class="pblock${doneToday ? ' done' : ''}" type="button" data-block="${b.id}" style="top:${top}px;--c:${color}">
        <span class="pb-time">${fmtMin(b.start)}</span>
        <span class="pb-title">${esc(b.title)}</span>
        ${doneToday ? '<span class="pb-check">✓</span>' : ''}
      </button>`;
    }).join('');

    view.innerHTML = `<div class="plan-wrap">
      <div class="plan-hours">${hours}</div>
      <div class="plan-layer" id="planLayer">
        ${items}
        <div class="plan-now" style="top:${(nowMin / 60) * H}px"><span>${fmtMin(nowMin)}</span></div>
      </div>
    </div>
    ${blocks.length ? '' : `<p class="empty-hint" style="margin-top:12px">Пусто. Нажми «+», выбери привычку и поставь её на нужное время.</p>`}`;
  }

  function buildWheel(el, value, max, onChange) {
    const itemH = 36;
    el.innerHTML = Array.from({ length: max + 1 }, (_, i) => `<div class="wheel-item" data-v="${i}">${String(i).padStart(2, '0')}</div>`).join('');
    let cur = value;
    let debounce = null;

    const paint = () => {
      $$('.wheel-item', el).forEach((n) => n.classList.toggle('active', Number(n.dataset.v) === cur));
      el.dataset.value = String(cur);
    };

    const scrollTo = (v, smooth) => {
      const top = v * itemH;
      try {
        if (el.scrollTo) el.scrollTo({ top, behavior: smooth ? 'smooth' : 'auto' });
        else el.scrollTop = top;
      } catch (e) {
        el.scrollTop = top;
      }
    };

    el.addEventListener('scroll', () => {
      if (debounce) clearTimeout(debounce);
      debounce = setTimeout(() => {
        const v = Math.max(0, Math.min(max, Math.round(el.scrollTop / itemH)));
        if (v !== cur) {
          cur = v;
          onChange(v);
        }
        paint();
        scrollTo(v, false);
      }, 90);
    });

    el.addEventListener('click', (e) => {
      const item = e.target.closest('.wheel-item');
      if (!item) return;
      cur = Number(item.dataset.v);
      onChange(cur);
      paint();
      scrollTo(cur, true);
    });

    paint();
    scrollTo(value, false);
  }

  function openPlanForm(block) {
    const habits = activeHabits();
    if (!habits.length) {
      openSheet(`<div class="sheet-grip"></div><button class="sheet-close" type="button" data-close>×</button>
        <h2>Сначала привычка</h2>
        <p class="sheet-sub">План собирается из привычек. Добавь хотя бы одну на главном экране.</p>
        <div class="sheet-actions"><button class="btn" type="button" data-close>Понятно</button></div>`);
      return;
    }
    const f = block
      ? Object.assign({}, block)
      : {
        id: C.uid(),
        habitId: habits[0].id,
        title: habits[0].name,
        start: new Date().getHours() * 60 + new Date().getMinutes(),
      };


    openSheet(`<div class="sheet-grip"></div>
      <button class="sheet-close" type="button" data-close>×</button>
      <h2>${block ? 'Блок плана' : 'Новый блок'}</h2>
      <p class="sheet-sub">Выбери привычку и поставь её на время.</p>

      <div class="field">
        <span class="label">Привычка</span>
        <div class="cats" id="p-habits">
          ${habits.map((h) => `<button class="cat${h.id === f.habitId ? ' active' : ''}" type="button" data-ph="${h.id}">${h.emoji} ${esc(h.name)}</button>`).join('')}
        </div>
      </div>

      <div class="field">
        <label class="label" for="p-title">Название в плане</label>
        <input class="input" id="p-title" maxlength="40" value="${esc(f.title)}">
      </div>

      <div class="field">
        <span class="label">Начало</span>
        <div class="wheels">
          <div class="wheel" id="p-hour" style="--rows:24"></div>
          <span class="wheel-sep">:</span>
          <div class="wheel" id="p-min" style="--rows:60"></div>
          <div class="wheel-band" aria-hidden="true"></div>
        </div>
      </div>

      <p class="warn" id="p-warn"></p>

      <div class="sheet-actions">
        <button class="btn primary" type="button" id="p-save">${block ? 'Сохранить' : 'Добавить'}</button>
        ${block ? '<button class="btn danger" type="button" id="p-del">Удалить блок</button>' : ''}
        <button class="btn" type="button" data-close>Отмена</button>
      </div>`);

    let pickHour = Math.floor(f.start / 60);
    let pickMin = f.start % 60;

    const syncPlan = () => {
      $$('#p-habits .cat').forEach((b) => b.classList.toggle('active', b.dataset.ph === f.habitId));
    };

    buildWheel($('#p-hour'), pickHour, 23, (v) => { pickHour = v; });
    buildWheel($('#p-min'), pickMin, 59, (v) => { pickMin = v; });

    syncPlan();

    $('#p-habits').addEventListener('click', (e) => {
      const b = e.target.closest('[data-ph]');
      if (!b) return;
      f.habitId = b.dataset.ph;
      const h = findHabit(f.habitId);
      if (h) {
        f.title = h.name;
        $('#p-title').value = h.name;
      }
      syncPlan();
    });

    $('#p-save').addEventListener('click', () => {
      const title = ($('#p-title').value || '').trim() || 'Без названия';
      const start = pickHour * 60 + pickMin;
      const candidate = { id: f.id, habitId: f.habitId, title, start };
      if (block) {
        Object.assign(block, candidate);
      } else {
        planBlocks().push(candidate);
      }
      haptic('success');
      save();
      render();
      closeSheet();
      pushPlan();
    });

    const del = document.getElementById('p-del');
    if (del) {
      del.addEventListener('click', () => {
        state.plan.blocks = planBlocks().filter((b) => b.id !== block.id);
        save();
        render();
        closeSheet();
        pushPlan();
      });
    }
  }

  function completeBlock(id) {
    const b = planBlocks().find((x) => x.id === id);
    if (!b) return;
    const h = findHabit(b.habitId);
    if (!h) return;
    toggleToday(h);
  }

  function renderSettings() {
    const theme = (state.ui && state.ui.theme) || 'glass';
    const remindersOn = !(state.ui && state.ui.reminders === false);
    view.innerHTML = `<section class="card">
      <div class="card-title">Оформление</div>
      <div class="seg" id="theme-seg">
        ${[['glass', 'Стекло'], ['paper', 'Бумага']].map(([id, title]) => `<button type="button" data-theme-pick="${id}" class="${theme === id ? 'active' : ''}">${title}</button>`).join('')}
      </div>
      <p class="note">Стекло — тёмное с прозрачностью. Бумага — светлое, тёплое.</p>
    </section>

    <section class="card">
      <div class="card-title">Напоминания</div>
      <div class="seg" id="reminders-seg">
        <button type="button" data-reminders="1" class="${remindersOn ? 'active' : ''}">Включены</button>
        <button type="button" data-reminders="0" class="${remindersOn ? '' : 'active'}">Выключены</button>
      </div>
      <p class="note">Бот пришлёт сообщение в то время, что стоит в плане.</p>
      <p class="note" id="push-status">Состояние: ${esc((state.ui && state.ui.pushStatus) || 'ещё не отправляли')}</p>
      <p class="note">API: ${esc(BOT_API.replace('https://', '').replace('/api/plan', ''))}</p>
      <div class="sheet-actions" style="margin-top:0">
        <button class="btn" type="button" data-send-bot>Отправить план в бота</button>
      </div>
      <div class="sheet-actions" style="margin-top:10px">
        <button class="btn" type="button" data-push-now>Отправить на сервер</button>
      </div>
    </section>

    <section class="card">
      <div class="card-title">Данные</div>
      <div class="sheet-actions" style="margin-top:0">
        <button class="btn primary" type="button" data-copy-all>Скопировать данные</button>
        <button class="btn primary" type="button" data-paste-all>Вставить данные</button>
        <button class="btn" type="button" data-export>Сохранить в файл</button>
        <button class="btn" type="button" data-import>Загрузить из файла</button>
        <button class="btn" type="button" data-examples>Загрузить примеры</button>
        <button class="btn danger" type="button" data-wipe>Удалить всё</button>
      </div>
      <p class="note">SaiSwallo · данные хранятся только на этом устройстве</p>
    </section>`;
  }

  const BOT_API = (typeof window !== 'undefined' && window.SAISWALLO_API) || 'https://saiswallo-bot.onrender.com/api/plan';

  function sendPlanToBot() {
    try {
      if (!tg || !tg.sendData) {
        setPushStatus('Открой приложение кнопкой «Открыть трекер» в боте');
        return;
      }
      const blocks = planBlocks().map((b) => ({ start: b.start, title: b.title }));
      tg.sendData(JSON.stringify({
        type: 'plan',
        offset: -new Date().getTimezoneOffset(),
        blocks,
      }));
    } catch (e) {
      setPushStatus('Сбой отправки: ' + (e && e.message ? e.message : e));
    }
  }

  function setPushStatus(text) {
    state.ui = state.ui || {};
    state.ui.pushStatus = text;
    try { save(); } catch (e) { /* нет места */ }
    if (tab === 'settings') render();
  }

  function pushPlan() {
    try {
      if (!tg) {
        setPushStatus('Нет Telegram SDK — открой приложение из бота');
        return;
      }
      if (!tg.initData) {
        setPushStatus('Нет авторизации Telegram — открой приложение кнопкой в боте');
        return;
      }
      const off = state.ui && state.ui.reminders === false;
      const blocks = off ? [] : planBlocks().map((b) => ({ start: b.start, title: b.title }));
      setPushStatus('Отправляю…');
      fetch(BOT_API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          initData: tg.initData,
          offset: -new Date().getTimezoneOffset(),
          blocks,
        }),
      })
        .then((r) => r.json().then((d) => ({ ok: r.ok, d })))
        .then((res) => {
          if (res.ok && res.d.ok) setPushStatus(`Отправлено блоков: ${res.d.count}`);
          else setPushStatus(`Сервер отказал: ${res.d && res.d.error ? res.d.error : 'неизвестно'}`);
        })
        .catch((err) => setPushStatus(`Ошибка связи: ${err && err.message ? err.message : err}`));
    } catch (e) {
      setPushStatus('Сбой отправки: ' + (e && e.message ? e.message : e));
    }
  }

  function applyTheme() {
    const saved = (state.ui && state.ui.theme) || 'glass';
    const theme = saved === 'paper' ? 'paper' : 'glass';
    document.body.dataset.theme = theme;
    try {
      if (tg && tg.setHeaderColor) tg.setHeaderColor(theme === 'paper' ? '#f2ece2' : '#08080a');
    } catch (e) { /* вне Telegram */ }
  }

  function applyDump(raw) {
    try {
        const p = JSON.parse(String(raw));
        if (!p || !Array.isArray(p.habits)) throw new Error('в файле нет привычек');
        state.habits = p.habits.map(normalizeHabit);
        state.logs = p.logs || {};
        state.slips = p.slips || {};
        state.ticks = p.ticks || {};
        state.timers = p.timers || {};
        state.plan = p.plan || { blocks: [] };
        if (p.ui) state.ui = Object.assign({}, state.ui, p.ui);
        applyTheme();
        save();
        tab = 'habits';
        closeSheet();
        render();
        window.alert(`Загружено: привычек ${state.habits.length}`);
        return true;
    } catch (err) {
      window.alert('Не получилось прочитать данные: ' + err.message);
      return false;
    }
  }

  function importData(file) {
    const reader = new FileReader();
    reader.onload = () => applyDump(reader.result);
    reader.readAsText(file);
  }

  /* ---------------------------- жесты ---------------------------- */

  function attachGestures(card) {
    const row = $('.hrow', card);
    const id = card.dataset.id;
    let startY = 0;
    let mode = 'idle';
    let timer = null;
    let shift = 0;

    const reset = () => {
      card.style.transform = '';
      card.classList.remove('dragging');
      $$('.habit', card.parentElement).forEach((c) => { c.style.transform = ''; });
      mode = 'idle';
      shift = 0;
    };

    const onMove = (e) => {
      if (mode !== 'drag') return;
      e.preventDefault();
      const list = card.parentElement;
      const cards = $$('.habit', list);
      const rect = card.getBoundingClientRect();
      const step = rect.height + 12;
      const idx = cards.indexOf(card);
      const target = C.clamp(idx + Math.round((e.clientY - startY) / step), 0, cards.length - 1);
      shift = (target - idx) * step;
      card.style.transform = `translateY(${shift}px)`;
      cards.forEach((c, i) => {
        if (c === card) return;
        let s = 0;
        if (idx < target && i > idx && i <= target) s = -step;
        if (idx > target && i >= target && i < idx) s = step;
        c.style.transform = s ? `translateY(${s}px)` : '';
      });
    };

    const onUp = () => {
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);
      clearTimeout(timer);
      const wasDrag = mode === 'drag';
      if (wasDrag) {
        const list = card.parentElement;
        const cards = $$('.habit', list);
        const rect = card.getBoundingClientRect();
        const step = rect.height + 12;
        const idx = cards.indexOf(card);
        const target = C.clamp(idx + Math.round(shift / step), 0, cards.length - 1);
        if (idx !== target && cards.length) {
          const vis = visibleHabits();
          const moved = vis.splice(idx, 1)[0];
          if (moved) {
            vis.splice(target, 0, moved);
            const rest = activeHabits().filter((h) => !vis.includes(h));
            vis.concat(rest).forEach((h, i) => { h.order = i; });
            save();
          }
        }
      }
      reset();
      if (wasDrag) render();
    };

    const begin = (e) => {
      startY = e.clientY;
      shift = 0;
      document.addEventListener('pointermove', onMove, { passive: false });
      document.addEventListener('pointerup', onUp);
    };

    const grip = $('[data-grip]', card);
    if (grip) {
      grip.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        mode = 'drag';
        card.classList.add('dragging');
        haptic('light');
        begin(e);
      });
    }

    row.addEventListener('pointerdown', (e) => {
      if (e.target.closest('[data-check]') || e.target.closest('[data-grip]')) return;
      if (mode !== 'idle') return;
      startY = e.clientY;
      shift = 0;
      begin(e);
      timer = setTimeout(() => {
        if (mode === 'idle') {
          mode = 'drag';
          card.classList.add('dragging');
          haptic('medium');
        }
      }, 420);
    });
  }

  /* ---------------------------- шторка ---------------------------- */

  function wireSheetDrag() {
    const sheet = $('.sheet', sheetWrap);
    if (!sheet) return;

    let startY = 0;
    let dy = 0;
    let active = false;
    let decided = false;

    const canStart = (target) => {
      if (Date.now() - sheetOpenedAt < 300) return false;
      if (target.closest('input, textarea, select, .wheel, .wheel-item, button, canvas')) return false;
      const handle = target.closest('.sheet-grip, .sheet h2, .sheet-sub');
      if (!handle && sheet.scrollTop > 0) return false;
      return true;
    };

    const begin = (y) => {
      startY = y;
      dy = 0;
      active = true;
      decided = false;
      sheet.style.transition = 'none';
    };

    const move = (y, ev) => {
      if (!active) return;
      dy = y - startY;
      if (!decided) {
        if (Math.abs(dy) < 8) return;
        decided = true;
        if (dy < 0) {
          active = false;
          sheet.style.transition = '';
          sheet.style.transform = '';
          return;
        }
      }
      if (dy <= 0) return;
      if (ev && ev.cancelable) ev.preventDefault();
      sheet.style.transform = `translateY(${dy}px)`;
    };

    const finish = () => {
      if (!active) return;
      active = false;
      const limit = Math.min(130, sheet.getBoundingClientRect().height * 0.2);
      const shouldClose = decided && dy > Math.max(56, limit);
      if (shouldClose) {
        sheet.style.transition = '';
        sheet.style.transform = '';
        closeSheet();
      } else {
        sheet.style.transition = 'transform .18s var(--ease)';
        sheet.style.transform = '';
      }
      dy = 0;
    };

    sheet.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) return;
      if (!canStart(e.target)) return;
      begin(e.touches[0].clientY);
    }, { passive: true });

    sheet.addEventListener('touchmove', (e) => {
      if (!active) return;
      move(e.touches[0].clientY, e);
    }, { passive: false });

    sheet.addEventListener('touchend', finish);
    sheet.addEventListener('touchcancel', finish);

    sheet.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') return;
      if (!canStart(e.target)) return;
      begin(e.clientY);
      const onMove = (ev) => move(ev.clientY, ev);
      const onUp = () => {
        document.removeEventListener('pointermove', onMove);
        document.removeEventListener('pointerup', onUp);
        finish();
      };
      document.addEventListener('pointermove', onMove, { passive: false });
      document.addEventListener('pointerup', onUp);
    });
  }

  let sheetOpenedAt = 0;

  function openSheet(inner) {
    sheetWrap.innerHTML = `<div class="sheet-backdrop" data-close></div><div class="sheet">${inner}</div>`;
    sheetWrap.hidden = false;
    sheetOpenedAt = Date.now();
    document.body.classList.add('sheet-open');
    requestAnimationFrame(() => {
      sheetWrap.classList.add('show');
      wireSheetDrag();
    });
  }

  function closeSheet() {
    if (sheetWrap.hidden) return;
    document.body.classList.remove('sheet-open');
    sheetWrap.classList.remove('show');
    setTimeout(() => {
      sheetWrap.hidden = true;
      sheetWrap.innerHTML = '';
      delete sheetWrap.dataset.habit;
    }, 300);
  }

  function detailHTML(h) {
    const tk = C.keyOf(new Date());
    const p30 = C.lastNDaysStats(h, state.logs, tk, 30);
    const streak = C.currentStreak(h, state.logs, tk);
    const best = C.bestStreak(h, state.logs, tk);
    const total = C.totalDaysDone([h], state.logs);
    const note = (h.notes && h.notes[tk]) || '';
    return `<div class="sheet-grip"></div>
      <button class="sheet-close" type="button" data-close>×</button>
      <div style="display:flex;align-items:center;gap:12px;margin-bottom:16px">
        <div class="hava" style="width:48px;height:48px;font-size:24px;--c:${h.color}">${h.emoji}</div>
        <div>
          <h2 style="margin:0">${esc(h.name)}</h2>
          <p class="sheet-sub" style="margin:2px 0 0">${esc(h.category)} · ${esc(C.freqLabel(h))}</p>
        </div>
      </div>
      <div class="stat-grid">
        <div class="stat"><div class="stat-val">${streak}</div><div class="stat-lbl">серия</div></div>
        <div class="stat"><div class="stat-val">${best}</div><div class="stat-lbl">лучшая</div></div>
        <div class="stat"><div class="stat-val">${total}</div><div class="stat-lbl">всего</div></div>
        <div class="stat"><div class="stat-val">${Math.round(p30.percent)}%</div><div class="stat-lbl">30 дней</div></div>
      </div>
      <div class="card-title">За год</div>
      <div class="yearmap-wrap" style="margin-bottom:16px">${yearMapHabit(h)}</div>
      <div class="card-title">Отметить прошедший день</div>
      <div class="past-days" style="margin-bottom:16px">${pastDaysHTML(h)}</div>
      <div class="field">
        <span class="label">Заметка на сегодня</span>
        <input class="input" id="f-note" maxlength="120" placeholder="Как прошло?" value="${esc(note)}">
      </div>
      ${h.type === 'water' || h.type === 'timer'
        ? `<div class="sheet-actions compact"><button class="btn" type="button" data-reset="${h.id}">Убрать результат сегодня</button></div>`
        : h.type === 'quit'
          ? `<div class="sheet-actions compact">
               <button class="btn" type="button" data-unslip="${h.id}">Убрать один срыв</button>
               <button class="btn" type="button" data-reset="${h.id}">Снять отметку за сегодня</button>
             </div>`
          : ''}
      <div class="sheet-actions">
        <button class="btn" type="button" data-edit="${h.id}">Изменить</button>
        <button class="btn" type="button" data-archive="${h.id}">В архив</button>
        <button class="btn" type="button" data-share="${h.id}">Поделиться</button>
        <button class="btn danger" type="button" data-delete="${h.id}">Удалить</button>
      </div>`;
  }

  function yearMapHabit(h) {
    const tk = C.keyOf(new Date());
    const cols = C.heatmapWeeks(tk, 53);
    let html = `<div class="yearmap" style="--c:${h.color}">`;
    cols.forEach((col) => {
      html += '<div class="hcol">';
      col.forEach((k) => {
        const ratio = C.dayRatio(h, state.logs, k);
        const future = k > tk;
        const c = ['hcell'];
        let style = '';
        if (ratio >= 1) c.push('on');
        else if (ratio > 0.5) {
          c.push('half');
          style = `background:${h.color};opacity:0.45`;
        }
        if (future) c.push('future');
        html += `<div class="${c.join(' ')}" style="${style}"></div>`;
      });
      html += '</div>';
    });
    html += '</div>';
    return html;
  }

  function pastDaysHTML(h) {
    const tk = C.keyOf(new Date());
    let out = '';
    for (let i = 1; i <= 7; i++) {
      const k = C.addDays(tk, -i);
      const on = C.isDone(h, state.logs, k);
      const d = C.parseKey(k);
      out += `<button class="past-day${on ? ' on' : ''}" type="button" data-past="${k}">${d.getDate()}.${String(d.getMonth() + 1).padStart(2, '0')}</button>`;
    }
    return out;
  }

  function settleOrphans() {
    Object.keys(state.timers || {}).forEach((id) => {
      const t = state.timers[id];
      if (!t || !t.startedAt) return;
      const h = findHabit(id);
      if (!h) { delete state.timers[id]; return; }
      const passed = Math.max(0, Math.round((Date.now() - t.startedAt) / 1000));
      const spent = (t.spent || 0) + passed;
      const minutes = Math.floor(spent / 60);
      const tk = C.keyOf(new Date());
      state.logs[id] = state.logs[id] || {};
      const cur = state.logs[id][tk] || 0;
      state.logs[id][tk] = Math.min(C.targetOf(h), cur + minutes);
      const rest = spent - minutes * 60;
      if (rest > 0) state.timers[id] = { spent: rest, startedAt: null };
      else delete state.timers[id];
    });
    save();
  }

  function resetToday(h) {
    const tk = C.keyOf(new Date());
    if (state.logs[h.id]) delete state.logs[h.id][tk];
    if (state.timers[h.id]) delete state.timers[h.id];
    if (state.slips[h.id]) delete state.slips[h.id][tk];
    haptic('light');
    save();
    render();
    closeSheet();
  }

  function removeSlip(h) {
    const tk = C.keyOf(new Date());
    const store = state.slips[h.id];
    if (!store || !store[tk]) return;
    store[tk] -= 1;
    if (store[tk] <= 0) delete store[tk];
    haptic('light');
    save();
    render();
    openDetail(h.id);
  }

  function openDetail(id) {
    const h = findHabit(id);
    if (!h) return;
    sheetWrap.dataset.habit = h.id;
    openSheet(detailHTML(h));
    scrollYearMaps();
  }

  /* ---------------------------- форма ---------------------------- */

  function openForm(habit) {
    const isEdit = !!habit;
    const idx = state.habits.length;
    const src = habit || {
      name: '', emoji: '💧', color: C.PALETTE[idx % C.PALETTE.length], category: 'Здоровье',
      type: 'check', target: 5, unit: 'мин', freq: { kind: 'daily', days: [0, 1, 2, 3, 4], times: 3 },
    };
    const f = {
      emoji: src.emoji,
      color: src.color,
      category: src.category,
      type: src.type === 'count' ? 'water' : (['check', 'water', 'timer', 'quit'].includes(src.type) ? src.type : 'check'),
      target: src.target || (src.type === 'timer' ? 30 : 5),
      step: src.step || 100,
      unit: src.unit || (src.type === 'timer' ? 'мин' : 'мин'),
      kind: (src.freq && src.freq.kind) || 'daily',
      days: ((src.freq && src.freq.days) || [0, 1, 2, 3, 4]).slice(),
      times: (src.freq && src.freq.times) || 3,
    };
    let cat = 0;

    openSheet(`<div class="sheet-grip"></div>
      <button class="sheet-close" type="button" data-close>×</button>
      <h2>${isEdit ? 'Изменить привычку' : 'Новая привычка'}</h2>
      <p class="sheet-sub">Название, цвет и расписание.</p>

      <div class="field">
        <label class="label" for="f-name">Название</label>
        <input class="input" id="f-name" maxlength="40" placeholder="Например: медитация" value="${esc(src.name || '')}">
      </div>

      <div class="field">
        <span class="label">Иконка</span>
        <div class="cats" id="f-cats"></div>
        <div class="emoji-grid" id="f-emojis"></div>
        <div class="custom-emoji">
          <input class="input" id="f-custom" maxlength="4" placeholder="🙂">
          <button class="btn" type="button" id="f-custom-set">Свой</button>
          <span id="f-picked" style="margin-left:auto;font-size:22px">${f.emoji}</span>
        </div>
      </div>

      <div class="field">
        <span class="label">Цвет</span>
        <div class="colors" id="f-colors">
          ${C.PALETTE.map((c, i) => `<button class="color-dot${c === f.color ? ' active' : ''}" type="button" data-color="${c}" title="${C.PALETTE_NAMED[i][0]}" aria-label="${C.PALETTE_NAMED[i][0]}" style="background:${c};color:${c}"></button>`).join('')}
        </div>
      </div>

      <div class="field">
        <span class="label">Категория</span>
        <div class="cats" id="f-category">
          ${C.CATEGORIES.map((c) => `<button class="cat${c === f.category ? ' active' : ''}" type="button" data-catname="${esc(c)}">${esc(c)}</button>`).join('')}
        </div>
      </div>

      <div class="field">
        <span class="label">Тип</span>
        <div class="seg" id="f-type">
          <button type="button" data-type="check">Галочка</button>
          <button type="button" data-type="water">Вода</button>
          <button type="button" data-type="timer">Таймер</button>
          <button type="button" data-type="quit">Избавиться</button>
        </div>
      </div>

      <div class="field" id="f-step-block">
        <span class="label">Порция за нажатие</span>
        <div class="stepper">
          <button class="btn" type="button" data-pstep="-50">−</button>
          <span class="stepper-val" id="f-step">${f.step}</span>
          <button class="btn" type="button" data-pstep="50">+</button>
        </div>
      </div>

      <div class="field" id="f-count-block">
        <span class="label" id="f-count-label">Цель и единица</span>
        <div class="stepper" id="f-stepper-row">
          <button class="btn" type="button" data-step="-1">−</button>
          <span class="stepper-val" id="f-target">${f.target}</span>
          <button class="btn" type="button" data-step="1">+</button>
          <input class="input" id="f-unit" maxlength="14" value="${esc(f.unit)}" style="flex:1">
        </div>
        <div class="presets" id="f-presets" hidden>
          ${[15, 25, 45, 60, 90].map((m) => `<button class="preset${m === f.target ? ' active' : ''}" type="button" data-tmin="${m}">${m} мин</button>`).join('')}
        </div>
        <div class="wheels wheels-min" id="f-wheel-wrap" hidden>
          <div class="wheel" id="f-wheel"></div>
          <div class="wheel-band" aria-hidden="true"></div>
        </div>
      </div>

      <div class="field">
        <span class="label">Частота</span>
        <div class="seg" id="f-freq">
          <button type="button" data-freq="daily">Каждый день</button>
          <button type="button" data-freq="weekdays">По дням недели</button>
          <button type="button" data-freq="monthly_count">Несколько раз в месяц</button>
        </div>
      </div>

      <div class="field" id="f-days-block">
        <span class="label">Дни</span>
        <div class="days" id="f-days">
          ${C.WD.map((d, i) => `<button class="day-btn" type="button" data-day="${i}">${d}</button>`).join('')}
        </div>
      </div>

      <div class="field" id="f-times-block">
        <span class="label">Сколько раз в месяц</span>
        <div class="stepper">
          <button class="btn" type="button" data-tstep="-1">−</button>
          <span class="stepper-val" id="f-times">${f.times}</span>
          <button class="btn" type="button" data-tstep="1">+</button>
        </div>
      </div>

      <div class="sheet-actions">
        <button class="btn primary" type="button" id="f-save">${isEdit ? 'Сохранить' : 'Добавить'}</button>
        <button class="btn" type="button" data-close>Отмена</button>
      </div>`);

    let wheelReady = false;
    const emojiGrid = $('#f-emojis');
    const catsBox = $('#f-cats');

    function paintCats() {
      catsBox.innerHTML = window.EMOJI_CATALOG.map((c, i) => `<button class="cat${i === cat ? ' active' : ''}" type="button" data-cat="${i}">${esc(c.title)}</button>`).join('');
    }

    function paintEmojis() {
      emojiGrid.innerHTML = window.EMOJI_CATALOG[cat].items.map((e) => `<button class="emoji-btn${e === f.emoji ? ' active' : ''}" type="button" data-emoji="${e}">${e}</button>`).join('');
      $('#f-picked').textContent = f.emoji;
    }

    function sync() {
      $$('#f-type button').forEach((b) => b.classList.toggle('active', b.dataset.type === f.type));
      $('#f-count-block').hidden = f.type !== 'water' && f.type !== 'timer';
      $('#f-step-block').hidden = f.type !== 'water';
      $('#f-presets').hidden = true;
      $('#f-stepper-row').hidden = f.type === 'timer';
      $('#f-wheel-wrap').hidden = f.type !== 'timer';
      if (f.type === 'timer' && !wheelReady) {
        wheelReady = true;
        buildWheel($('#f-wheel'), Math.max(1, Math.min(120, f.target)), 120, (v) => {
          f.target = Math.max(1, v);
        });
      }
      $$('#f-presets .preset').forEach((b) => b.classList.toggle('active', Number(b.dataset.tmin) === f.target));
      $('#f-count-label').textContent = f.type === 'timer' ? 'Сколько минут' : 'Цель, мл';
      $('#f-unit').parentElement.hidden = f.type === 'timer';
      $$('#f-freq button').forEach((b) => b.classList.toggle('active', b.dataset.freq === f.kind));
      $('#f-days-block').hidden = f.kind !== 'weekdays';
      $('#f-times-block').hidden = f.kind !== 'monthly_count';
      $$('#f-days .day-btn').forEach((b) => b.classList.toggle('active', f.days.includes(Number(b.dataset.day))));
      $$('#f-colors .color-dot').forEach((b) => b.classList.toggle('active', b.dataset.color === f.color));
      $$('#f-category .cat').forEach((b) => b.classList.toggle('active', b.dataset.catname === f.category));
      $('#f-unit').value = f.unit;
      $('#f-target').textContent = f.target;
      $('#f-step').textContent = f.step;
      $('#f-times').textContent = f.times;
    }

    paintCats();
    paintEmojis();
    sync();

    catsBox.addEventListener('click', (e) => {
      const b = e.target.closest('[data-cat]');
      if (!b) return;
      cat = Number(b.dataset.cat);
      paintCats();
      paintEmojis();
    });

    emojiGrid.addEventListener('click', (e) => {
      const b = e.target.closest('[data-emoji]');
      if (!b) return;
      f.emoji = b.dataset.emoji;
      paintEmojis();
    });

    $('#f-unit').addEventListener('input', (e) => {
      f.unit = e.target.value.trim();
    });

    $('#f-custom-set').addEventListener('click', () => {
      const v = ($('#f-custom').value || '').trim();
      if (!v) return;
      f.emoji = v.slice(0, 4);
      $('#f-picked').textContent = f.emoji;
    });

    $('#f-colors').addEventListener('click', (e) => {
      const b = e.target.closest('[data-color]');
      if (!b) return;
      f.color = b.dataset.color;
      sync();
    });

    $('#f-category').addEventListener('click', (e) => {
      const b = e.target.closest('[data-catname]');
      if (!b) return;
      f.category = b.dataset.catname;
      sync();
    });

    $('#f-type').addEventListener('click', (e) => {
      const b = e.target.closest('[data-type]');
      if (!b) return;
      f.type = b.dataset.type;
      if (f.type === 'water') {
        if (f.target < 250 || f.target > 20000) f.target = 2000;
        if (!f.step || f.step < 100) f.step = 500;
        f.unit = 'мл';
      }
      if (f.type === 'timer') {
        if (f.target < 1 || f.target > 120) f.target = 30;
        f.unit = 'мин';
      }
      sync();
    });

    $('#f-freq').addEventListener('click', (e) => {
      const b = e.target.closest('[data-freq]');
      if (!b) return;
      f.kind = b.dataset.freq;
      sync();
    });

    $('#f-days').addEventListener('click', (e) => {
      const b = e.target.closest('[data-day]');
      if (!b) return;
      const d = Number(b.dataset.day);
      if (f.days.includes(d)) f.days = f.days.filter((x) => x !== d);
      else f.days.push(d);
      f.days.sort((a, b2) => a - b2);
      sync();
    });

    $('#f-count-block').addEventListener('click', (e) => {
      const b = e.target.closest('[data-step]');
      if (!b) return;
      const dir = Number(b.dataset.step);
      if (f.type === 'water') {
        f.target = Math.max(250, Math.min(20000, (Number(f.target) || 2000) + dir * 500));
      } else if (f.type === 'timer') {
        f.target = Math.max(1, Math.min(120, (Number(f.target) || 30) + dir));
      } else {
        f.target = Math.max(1, Math.min(20000, (Number(f.target) || 1) + dir));
      }
      sync();
    });

    $('#f-presets').addEventListener('click', (e) => {
      const b = e.target.closest('[data-tmin]');
      if (!b) return;
      f.target = Number(b.dataset.tmin);
      sync();
    });

    $('#f-step-block').addEventListener('click', (e) => {
      const b = e.target.closest('[data-pstep]');
      if (!b) return;
      f.step = Math.max(10, Math.min(1000, f.step + Number(b.dataset.pstep)));
      sync();
    });

    $('#f-times-block').addEventListener('click', (e) => {
      const b = e.target.closest('[data-tstep]');
      if (!b) return;
      f.times = Math.max(1, Math.min(31, f.times + Number(b.dataset.tstep)));
      sync();
    });

    $('#f-save').addEventListener('click', () => {
      const nameInput = $('#f-name');
      const name = nameInput.value.trim();
      if (!name) {
        nameInput.style.borderColor = '#ff6b81';
        nameInput.focus();
        return;
      }
      const data = {
        name: name,
        emoji: f.emoji,
        color: f.color,
        category: f.category,
        type: f.type,
        target: f.type === 'check' || f.type === 'quit'
          ? 1
          : f.type === 'timer'
            ? Math.max(1, Math.min(120, Number(f.target) || 30))
            : Math.max(1, Math.min(20000, Number(f.target) || 2000)),
        step: f.type === 'water' ? f.step : 1,
        unit: f.type === 'water' ? (f.unit || 'мл') : f.type === 'timer' ? 'мин' : '',
        freq: f.kind === 'weekdays'
          ? { kind: 'weekdays', days: f.days.length ? f.days.slice() : [0, 1, 2, 3, 4] }
          : f.kind === 'monthly_count'
            ? { kind: 'monthly_count', times: f.times }
            : { kind: 'daily' },
      };
      if (isEdit) {
        Object.assign(habit, data);
      } else {
        state.habits.push(Object.assign({
          id: C.uid(),
          createdAt: C.keyOf(new Date()),
          order: state.habits.length,
          archived: false,
          notes: {},
          skips: [],
        }, data));
      }
      save();
      closeSheet();
      render();
    });
  }

  /* ---------------------------- данные ---------------------------- */

  function dataDump() {
    return JSON.stringify({
      habits: state.habits,
      logs: state.logs,
      slips: state.slips,
      ticks: state.ticks,
      timers: state.timers,
      plan: state.plan,
      ui: state.ui,
    }, null, 2);
  }

  function copyText(text, btn) {
    const done = () => {
      if (btn) {
        btn.dataset.label = btn.dataset.label || btn.textContent;
        btn.textContent = 'Скопировано ✓';
        setTimeout(() => {
          btn.textContent = btn.dataset.label;
        }, 1600);
      }
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done));
      return;
    }
    fallbackCopy(text, done);
  }

  function fallbackCopy(text, done) {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.left = '-9999px';
    document.body.appendChild(area);
    area.focus();
    area.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    area.remove();
    if (ok) done();
    else window.alert('Не удалось скопировать автоматически. Выдели текст в поле и скопируй вручную.');
  }

  function showExportSheet(text) {
    const name = `saiswallo-${C.keyOf(new Date())}.json`;
    openSheet(`<div class="sheet-grip"></div>
      <button class="sheet-close" type="button" data-close>×</button>
      <h2>Данные трекера</h2>
      <p class="sheet-sub">На iPhone файл не скачивается — Safari показывает текст вместо загрузки. Скопируй его и сохрани в «Файлы», «Заметки» или перешли себе в Telegram.</p>
      <p class="note">Имя файла: ${esc(name)}</p>
      <textarea class="input" id="dump-out" readonly style="height:190px;font-size:12px;font-family:ui-monospace,Menlo,monospace;white-space:pre">${esc(text)}</textarea>
      <div class="sheet-actions">
        <button class="btn primary" type="button" data-copy>Скопировать</button>
        <button class="btn" type="button" data-close>Закрыть</button>
      </div>`);
  }

  function exportData() {
    const text = dataDump();
    const name = `saiswallo-${C.keyOf(new Date())}.json`;
    try {
      const file = new File([text], name, { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        navigator.share({ files: [file], title: 'SaiSwallo' }).catch(() => showExportSheet(text));
        return;
      }
    } catch (e) {
      /* нет File API или share — идём в лист */
    }
    showExportSheet(text);
  }

  function showImportSheet() {
    openSheet(`<div class="sheet-grip"></div>
      <button class="sheet-close" type="button" data-close>×</button>
      <h2>Загрузить данные</h2>
      <p class="sheet-sub">Вставь текст, скопированный из трекера. Файл тоже можно выбрать — кнопка в настройках.</p>
      <textarea class="input" id="dump-in" placeholder="Вставь сюда JSON…" style="height:190px;font-size:12px;font-family:ui-monospace,Menlo,monospace;white-space:pre"></textarea>
      <div class="sheet-actions">
        <button class="btn primary" type="button" data-apply>Загрузить</button>
        <button class="btn" type="button" data-close>Отмена</button>
      </div>`);
  }

  function addExamples() {
    const samples = [
      { name: 'Пить воду', emoji: '💧', color: '#8fa89a', category: 'Здоровье', type: 'water', target: 8, step: 1, unit: 'стакан', freq: { kind: 'daily' } },
      { name: 'Растяжка', emoji: '🧘', color: '#9a94a6', category: 'Спорт', type: 'check', target: 1, unit: '', freq: { kind: 'daily' } },
      { name: 'Читать', emoji: '📚', color: '#8ba0b8', category: 'Развитие', type: 'timer', target: 20, unit: 'мин', freq: { kind: 'daily' } },
    ];
    const base = state.habits.length;
    samples.forEach((s, i) => {
      state.habits.push(Object.assign({
        id: C.uid() + i,
        createdAt: C.keyOf(new Date()),
        order: base + i,
        archived: false,
        notes: {},
        skips: [],
      }, s));
    });
    save();
    render();
  }

  /* ---------------------------- события ---------------------------- */

  let pressTimer = null;
  let pressFired = false;
  let blockPressTimer = null;
  let blockPressFired = false;

  function pressStart(e) {
    const btn = e.target.closest ? e.target.closest('[data-check]') : null;
    if (!btn) return;
    const card = btn.closest('.habit');
    const h = card ? findHabit(card.dataset.id) : null;
    if (!h || h.type !== 'water') return;
    pressFired = false;
    if (pressTimer) clearTimeout(pressTimer);
    pressTimer = setTimeout(() => {
      pressFired = true;
      addProgress(h, 500, true);
      haptic('medium');
    }, 550);
  }

  function pressEnd() {
    if (pressTimer) clearTimeout(pressTimer);
    pressTimer = null;
  }

  function blockPressBegin(e) {
    const el = e.target.closest ? e.target.closest('[data-block]') : null;
    if (!el) return;
    blockPressFired = false;
    if (blockPressTimer) clearTimeout(blockPressTimer);
    blockPressTimer = setTimeout(() => {
      blockPressFired = true;
      const b = planBlocks().find((x) => x.id === el.dataset.block);
      if (b) openPlanForm(b);
      haptic('medium');
    }, 520);
  }

  function blockPressEnd() {
    if (blockPressTimer) clearTimeout(blockPressTimer);
    blockPressTimer = null;
  }

  document.addEventListener('touchstart', blockPressBegin, { passive: true });
  document.addEventListener('mousedown', blockPressBegin);
  document.addEventListener('touchend', blockPressEnd);
  document.addEventListener('mouseup', blockPressEnd);
  document.addEventListener('touchcancel', blockPressEnd);
  document.addEventListener('touchmove', blockPressEnd, { passive: true });
  document.addEventListener('scroll', blockPressEnd, true);

  document.addEventListener('touchstart', pressStart, { passive: true });
  document.addEventListener('mousedown', pressStart);
  document.addEventListener('touchend', pressEnd);
  document.addEventListener('mouseup', pressEnd);
  document.addEventListener('touchcancel', pressEnd);
  document.addEventListener('touchmove', pressEnd, { passive: true });
  document.addEventListener('scroll', pressEnd, true);

  document.addEventListener('click', (e) => {
    if (activeTimer && e.target.closest && e.target.closest('[data-close]')) {
      activeTimer.settle();
      activeTimer = null;
    }
    const tabBtn = e.target.closest('[data-tab]');
    if (tabBtn) {
      tab = tabBtn.dataset.tab;
      save();
      render();
      return;
    }
    if (e.target.closest('#addBtn') || e.target.closest('[data-add]')) {
      if (tab === 'plan') {
        openPlanForm();
        return;
      }
      openForm(null);
      return;
    }
    if (e.target.closest('#settingsBtn')) {
      if (tab !== 'settings') {
        tab = 'settings';
        save();
        render();
      }
      return;
    }
    const chip = e.target.closest('[data-filter]');
    if (chip) {
      filter = chip.dataset.filter;
      render();
      return;
    }
    const daysBtn = e.target.closest('[data-days]');
    if (daysBtn) {
      chartDays = Number(daysBtn.dataset.days);
      render();
      return;
    }
    const slip = e.target.closest('[data-slip]');
    if (slip) {
      const h = findHabit(slip.closest('.habit').dataset.id);
      if (h) markSlip(h);
      return;
    }
    const check = e.target.closest('[data-check]');
    if (check) {
      if (pressFired) {
        pressFired = false;
        return;
      }
      const h = findHabit(check.closest('.habit').dataset.id);
      if (h) toggleToday(h);
      return;
    }
    const openBody = e.target.closest('[data-open]');
    if (openBody) {
      openDetail(openBody.closest('.habit').dataset.id);
      return;
    }
    const cardHabit = e.target.closest('[data-open-habit]');
    if (cardHabit) {
      openDetail(cardHabit.dataset.openHabit);
      return;
    }
    const pb = e.target.closest('[data-block]');
    if (pb) {
      if (blockPressFired) {
        blockPressFired = false;
        return;
      }
      completeBlock(pb.dataset.block);
      return;
    }

    const sendBot = e.target.closest('[data-send-bot]');
    if (sendBot) {
      sendPlanToBot();
      return;
    }

    const pushNow = e.target.closest('[data-push-now]');
    if (pushNow) {
      pushPlan();
      return;
    }

    const remBtn = e.target.closest('[data-reminders]');
    if (remBtn) {
      state.ui = state.ui || {};
      state.ui.reminders = remBtn.dataset.reminders === '1';
      save();
      pushPlan();
      render();
      return;
    }

    const themeBtn = e.target.closest('[data-theme-pick]');
    if (themeBtn) {
      state.ui = state.ui || {};
      state.ui.theme = themeBtn.dataset.themePick;
      applyTheme();
      save();
      render();
      return;
    }
    const importBtn = e.target.closest('[data-import]');
    if (importBtn) {
      const inp = document.getElementById('importFile');
      if (inp) inp.click();
      return;
    }

    const statsGear = e.target.closest('[data-stats-settings]');
    if (statsGear) {
      openStatsSettings();
      return;
    }
    const resetOrder = e.target.closest('[data-reset-order]');
    if (resetOrder) {
      state.ui = state.ui || {};
      delete state.ui.statsOrder;
      save();
      render();
      closeSheet();
      return;
    }
    const acc = e.target.closest('[data-accordion]');
    if (acc) {
      state.ui = state.ui || {};
      state.ui.habitsOpen = !state.ui.habitsOpen;
      save();
      render();
      return;
    }

    const resetBtn = e.target.closest('[data-reset]');
    if (resetBtn) {
      const h = findHabit(resetBtn.dataset.reset);
      if (h) resetToday(h);
      return;
    }
    const unSlip = e.target.closest('[data-unslip]');
    if (unSlip) {
      const h = findHabit(unSlip.dataset.unslip);
      if (h) removeSlip(h);
      return;
    }
    const past = e.target.closest('[data-past]');
    if (past) {
      const h = findHabit(sheetWrap.dataset.habit);
      if (h) {
        const k = past.dataset.past;
        state.logs[h.id] = state.logs[h.id] || {};
        if (state.logs[h.id][k]) delete state.logs[h.id][k];
        else state.logs[h.id][k] = C.targetOf(h);
        save();
        openDetail(h.id);
      }
      return;
    }
    const edit = e.target.closest('[data-edit]');
    if (edit) {
      openForm(findHabit(edit.dataset.edit));
      return;
    }
    const archive = e.target.closest('[data-archive]');
    if (archive) {
      const h = findHabit(archive.dataset.archive);
      if (h) {
        h.archived = true;
        save();
        closeSheet();
        render();
      }
      return;
    }
    const del = e.target.closest('[data-delete]');
    if (del) {
      const h = findHabit(del.dataset.delete);
      if (h && window.confirm(`Удалить «${h.name}» вместе с историей?`)) {
        state.habits = state.habits.filter((x) => x.id !== h.id);
        delete state.logs[h.id];
        save();
        closeSheet();
        render();
      }
      return;
    }
    const share = e.target.closest('[data-share]');
    if (share) {
      const h = findHabit(share.dataset.share);
      if (h) {
        const tk = C.keyOf(new Date());
        const text = `${h.name}: серия ${C.currentStreak(h, state.logs, tk)}. SaiSwallo`;
        if (navigator.share) navigator.share({ text: text }).catch(() => {});
        else if (navigator.clipboard) navigator.clipboard.writeText(text).catch(() => {});
      }
      return;
    }
    if (e.target.closest('[data-copy-all]')) {
      showExportSheet(dataDump());
      return;
    }
    if (e.target.closest('[data-paste-all]')) {
      showImportSheet();
      return;
    }
    if (e.target.closest('[data-copy]')) {
      const out = $('#dump-out');
      if (out) copyText(out.value, e.target.closest('[data-copy]'));
      return;
    }
    if (e.target.closest('[data-apply]')) {
      const inp = $('#dump-in');
      if (inp) applyDump(inp.value);
      return;
    }
    if (e.target.closest('[data-export]')) {
      exportData();
      return;
    }
    if (e.target.closest('[data-examples]')) {
      addExamples();
      return;
    }
    if (e.target.closest('[data-wipe]')) {
      if (window.confirm('Удалить все привычки и историю?')) {
        state = { habits: [], logs: {}, ui: { tab: tab } };
        save();
        render();
      }
      return;
    }
    if (e.target.closest('[data-close]')) closeSheet();
  });

  document.addEventListener('change', (e) => {
    if (e.target.id === 'importFile') {
      const f = e.target.files && e.target.files[0];
      if (f) importData(f);
      e.target.value = '';
      return;
    }
    if (e.target.id !== 'f-note') return;
    const h = findHabit(sheetWrap.dataset.habit);
    if (!h) return;
    h.notes = h.notes || {};
    const tk = C.keyOf(new Date());
    const v = e.target.value.trim();
    if (v) h.notes[tk] = v;
    else delete h.notes[tk];
    save();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (activeTimer) {
        activeTimer.settle();
        activeTimer = null;
      }
      closeSheet();
    }
  });

  /* ---------------------------- экран загрузки ---------------------------- */

  function runBoot() {
    const boot = document.getElementById('boot');
    if (!boot) return;
    setTimeout(() => document.body.classList.remove('booting'), 4000);
    const hide = () => {
      boot.classList.add('hide');
      setTimeout(() => {
        boot.remove();
        document.body.classList.remove('booting');
        slideOn = true;
        render();
        slideOn = false;
      }, 480);
    };
    setTimeout(hide, 1750);
  }

  initTelegram();
  applyTheme();
  settleOrphans();
  setTimeout(() => pushPlan(), 1200);
  render();
  runBoot();
  window.addEventListener('load', () => {
    refreshTg();
    initTelegram();
  });
})();
