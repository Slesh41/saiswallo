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
  let tab = ['habits', 'stats', 'settings'].includes(state.ui.tab) ? state.ui.tab : 'habits';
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
      type: h.type === 'count' ? 'count' : 'check',
      target: Math.max(1, Math.floor(h.target || 1)),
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
    const base = { habits: [], logs: {}, ui: { tab: 'habits' } };
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return base;
      const p = JSON.parse(raw);
      return {
        habits: (p.habits || []).map(normalizeHabit),
        logs: p.logs || {},
        ui: p.ui || base.ui,
      };
    } catch (e) {
      return base;
    }
  }

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({ habits: state.habits, logs: state.logs, ui: { tab: tab } }));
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
    if (filter === 'Все') return list;
    return list.filter((h) => h.category === filter);
  }

  /* ---------------------------- отметка ---------------------------- */

  function toggleToday(h) {
    const tk = C.keyOf(new Date());
    state.logs[h.id] = state.logs[h.id] || {};
    const store = state.logs[h.id];
    if (h.type === 'count') {
      const cur = store[tk] || 0;
      const next = cur >= C.targetOf(h) ? 0 : C.targetOf(h);
      if (!next) delete store[tk];
      else store[tk] = next;
    } else {
      if (store[tk]) delete store[tk];
      else store[tk] = 1;
    }
    haptic('success');
    save();
    render();
  }

  /* ---------------------------- рендер ---------------------------- */

  function render() {
    $$('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    renderHeader();
    renderFilters();
    if (tab === 'habits') renderHabits();
    else if (tab === 'stats') renderStats();
    else renderSettings();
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

  function cardHTML(h) {
    const tk = C.keyOf(new Date());
    const r = C.dayRatio(h, state.logs, tk);
    const done = r >= 1;
    const streak = C.currentStreak(h, state.logs, tk);
    const st = C.monthStats(h, state.logs, Number(tk.slice(0, 4)), Number(tk.slice(5, 7)) - 1, tk);
    return `<article class="habit${done ? ' done' : ''}" data-id="${h.id}" style="--c:${h.color}">
      <div class="hrow">
        <div class="hava">${h.emoji}</div>
        <div style="min-width:0;flex:1" data-open>
          <div class="hname">${esc(h.name)}</div>
          <div class="hsub">
            <span class="streak-badge">🔥 ${streak}</span>
            <span>${esc(C.freqLabel(h))}</span>
          </div>
        </div>
        <button class="check" type="button" data-check aria-label="Отметить">
          ${done ? '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="3"><path d="M4 12l5 5L20 6"/></svg>' : ''}
        </button>
      </div>
      ${heatmapHTML(h, 12)}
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

    let html = `<section class="stat-hero">
      <div class="big-num">${total}</div>
      <div class="big-lbl">отметок всего</div>
      <div class="mini-stats">
        <div><b>${best}</b><span>серия</span></div>
        <div><b>${Math.round(percent)}%</b><span>за месяц</span></div>
        <div><b>${habits.length}</b><span>привычек</span></div>
      </div>
    </section>`;

    html += `<section class="kpi-grid">
      <div class="kpi">
        <div class="kpi-val">${Math.round(percent)}%<span class="delta ${delta >= 0 ? 'up' : 'down'}">${delta >= 0 ? '+' : ''}${Math.round(delta)}</span></div>
        <div class="kpi-lbl">продуктивность к прошлому месяцу</div>
      </div>
      <div class="kpi"><div class="kpi-val">${Math.round(avgDay)}%</div><div class="kpi-lbl">средний день</div></div>
      <div class="kpi"><div class="kpi-val">${perfect}</div><div class="kpi-lbl">идеальных дней за 30</div></div>
      <div class="kpi"><div class="kpi-val">${daysTracked}</div><div class="kpi-lbl">дней ведёшь</div></div>
    </section>`;

    html += `<section class="card">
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

    html += `<section class="card">
      <div class="card-title">По дням недели</div>
      <div class="wd-chart">
        ${weekday.map((v, i) => `<div class="wd-col">
          <div class="wd-fill" style="height:${Math.max(3, Math.round(v * 100))}%"></div>
          <div class="wd-lbl">${C.WD[i]}</div>
        </div>`).join('')}
      </div>
    </section>`;

    html += `<section class="card">
      <div class="card-title">По категориям</div>
      ${cats.map((c) => `<div class="cat-row">
        <div class="cat-name">${esc(c.category)}</div>
        <div class="cat-bar"><div class="cat-fill" style="width:${Math.round(c.percent)}%"></div></div>
        <div class="cat-pct">${Math.round(c.percent)}%</div>
      </div>`).join('')}
    </section>`;

    html += `<section class="card">
      <div class="card-title">За год</div>
      <div class="yearmap-wrap">${yearMapHTML(habits)}</div>
    </section>`;

    const sorted = habits.slice().sort((a, b) => {
      const sa = C.monthStats(a, state.logs, y, m, tk).percent;
      const sb = C.monthStats(b, state.logs, y, m, tk).percent;
      return sb - sa;
    });
    habitRows(sorted, tk).forEach((row) => { html += row; });

    view.innerHTML = html;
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
        let style = '';
        const c = ['hcell'];
        if (future || r === null || r < 0.02) c.push('future');
        else {
          const hue = 280 - 110 * r;
          style = `background:hsl(${hue} 85% ${34 + 12 * r}%);box-shadow:0 0 5px -1px hsl(${hue} 85% 45%)`;
        }
        html += `<div class="${c.join(' ')}" style="${style}"></div>`;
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

  function renderSettings() {
    view.innerHTML = `<section class="card">
      <div class="card-title">Данные</div>
      <div class="sheet-actions" style="margin-top:0">
        <button class="btn" type="button" data-export>Экспортировать JSON</button>
        <button class="btn" type="button" data-examples>Загрузить примеры</button>
        <button class="btn danger" type="button" data-wipe>Удалить всё</button>
      </div>
      <p class="note">SaiSwallo 3.0 · данные хранятся только на этом устройстве.</p>
    </section>`;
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
          const ordered = activeHabits();
          const moved = ordered.splice(idx, 1)[0];
          ordered.splice(target, 0, moved);
          ordered.forEach((h, i) => { h.order = i; });
          save();
        }
      }
      reset();
      if (wasDrag) render();
    };

    row.addEventListener('pointerdown', (e) => {
      if (e.target.closest('[data-check]')) return;
      startY = e.clientY;
      shift = 0;
      document.addEventListener('pointermove', onMove, { passive: false });
      document.addEventListener('pointerup', onUp);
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

  function openSheet(inner) {
    sheetWrap.innerHTML = `<div class="sheet-backdrop" data-close></div><div class="sheet">${inner}</div>`;
    sheetWrap.hidden = false;
    requestAnimationFrame(() => sheetWrap.classList.add('show'));
  }

  function closeSheet() {
    if (sheetWrap.hidden) return;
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
      <div class="card-title">Отметить прошлый день</div>
      <div class="past-days" style="margin-bottom:16px">${pastDaysHTML(h)}</div>
      <div class="field">
        <span class="label">Заметка на сегодня</span>
        <input class="input" id="f-note" maxlength="120" placeholder="Как прошло?" value="${esc(note)}">
      </div>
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
        const done = C.dayRatio(h, state.logs, k) >= 1;
        const future = k > tk;
        const c = ['hcell'];
        if (done) c.push('on');
        if (future) c.push('future');
        html += `<div class="${c.join(' ')}"></div>`;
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

  function openDetail(id) {
    const h = findHabit(id);
    if (!h) return;
    sheetWrap.dataset.habit = h.id;
    openSheet(detailHTML(h));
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
      type: src.type === 'count' ? 'count' : 'check',
      target: src.target || 5,
      unit: src.unit || 'мин',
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
          ${C.PALETTE.map((c) => `<button class="color-dot${c === f.color ? ' active' : ''}" type="button" data-color="${c}" style="background:${c};color:${c}"></button>`).join('')}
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
          <button type="button" data-type="count">Счётчик</button>
        </div>
      </div>

      <div class="field" id="f-count-block">
        <span class="label">Цель и единица</span>
        <div class="stepper">
          <button class="btn" type="button" data-step="-1">−</button>
          <span class="stepper-val" id="f-target">${f.target}</span>
          <button class="btn" type="button" data-step="1">+</button>
          <input class="input" id="f-unit" maxlength="14" value="${esc(f.unit)}" style="flex:1">
        </div>
      </div>

      <div class="field">
        <span class="label">Частота</span>
        <div class="seg" id="f-freq">
          <button type="button" data-freq="daily">Каждый день</button>
          <button type="button" data-freq="weekdays">Дни недели</button>
          <button type="button" data-freq="monthly_count">N в месяц</button>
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
      $('#f-count-block').hidden = f.type !== 'count';
      $$('#f-freq button').forEach((b) => b.classList.toggle('active', b.dataset.freq === f.kind));
      $('#f-days-block').hidden = f.kind !== 'weekdays';
      $('#f-times-block').hidden = f.kind !== 'monthly_count';
      $$('#f-days .day-btn').forEach((b) => b.classList.toggle('active', f.days.includes(Number(b.dataset.day))));
      $$('#f-colors .color-dot').forEach((b) => b.classList.toggle('active', b.dataset.color === f.color));
      $$('#f-category .cat').forEach((b) => b.classList.toggle('active', b.dataset.catname === f.category));
      $('#f-target').textContent = f.target;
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
      f.target = Math.max(1, Math.min(999, f.target + Number(b.dataset.step) * (f.target >= 10 ? 5 : 1)));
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
        target: f.type === 'count' ? f.target : 1,
        unit: f.type === 'count' ? ($('#f-unit').value.trim() || 'раз') : '',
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

  function exportData() {
    const blob = new Blob([JSON.stringify({ habits: state.habits, logs: state.logs }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `saiswallo-${C.keyOf(new Date())}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  function addExamples() {
    const samples = [
      { name: 'Пить воду', emoji: '💧', color: '#22d3a6', category: 'Здоровье', type: 'count', target: 8, unit: 'стакан', freq: { kind: 'daily' } },
      { name: 'Растяжка', emoji: '🧘', color: '#a855f7', category: 'Спорт', type: 'check', target: 1, unit: '', freq: { kind: 'daily' } },
      { name: 'Читать', emoji: '📚', color: '#3b9bff', category: 'Развитие', type: 'count', target: 20, unit: 'мин', freq: { kind: 'daily' } },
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

  document.addEventListener('click', (e) => {
    const tabBtn = e.target.closest('[data-tab]');
    if (tabBtn) {
      tab = tabBtn.dataset.tab;
      save();
      render();
      return;
    }
    if (e.target.closest('#addBtn') || e.target.closest('[data-add]')) {
      openForm(null);
      return;
    }
    if (e.target.closest('#settingsBtn')) {
      tab = 'settings';
      save();
      render();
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
    const check = e.target.closest('[data-check]');
    if (check) {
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
    if (e.key === 'Escape') closeSheet();
  });

  initTelegram();
  render();
  window.addEventListener('load', () => {
    refreshTg();
    initTelegram();
  });
})();
