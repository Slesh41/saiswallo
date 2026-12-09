(function (root) {
  'use strict';

  const DAY_START_HOUR = 4;
  const WD = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
  const PALETTE_NAMED = [
    ['Зефирный', '#f3ebe6'],
    ['Молочный', '#f7f3ea'],
    ['Слоновая кость', '#f0e9d8'],
    ['Папирус', '#e8dcc4'],
    ['Латте', '#dcc6a8'],
    ['Светло-бежевый', '#eadfcb'],
    ['Бежевый', '#d9c7aa'],
    ['Серо-бежевый', '#c9bca9'],
    ['Темно-бежевый', '#b8a794'],
    ['Светло-серый', '#d8d8d8'],
    ['Стальной', '#aeb7be'],
    ['Серебряный', '#c4c4c4'],
    ['Естественный серый', '#b9b9b4'],
    ['Средне-серый', '#9c9c9c'],
    ['Мышиный', '#949494'],
    ['Оливково-серый', '#a9ab94'],
    ['Серо-коричневый', '#a2958a'],
    ['Тауп', '#a08f7c'],
    ['Зеленовато-серый', '#9aa79f'],
    ['Морской серый', '#8f9d9f'],
    ['Серо-еловый', '#93a08f'],
    ['Шифер', '#89909a'],
    ['Свинцовый', '#8b9095'],
    ['Серо-лиловый', '#9a94a6'],
    ['Пурпурно-серый', '#a193a1'],
    ['Пыльная роза', '#c69ba0'],
    ['Бордовый', '#a95f68'],
    ['Винный', '#9d5b66'],
    ['Марсала', '#935662'],
    ['Вишнёвый', '#8a4b56'],
    ['Небесный', '#a9c2d6'],
    ['Голубой', '#8fb4cf'],
    ['Пыльно-голубой', '#93a6bb'],
    ['Серо-голубой', '#8d9cab'],
    ['Деним', '#7f94ab'],
    ['Берлинская лазурь', '#6f8499'],
  ];
  const PALETTE = PALETTE_NAMED.map((p) => p[1]);

  function isDark(hex) {
    const h = String(hex || '').replace('#', '');
    if (h.length !== 6) return false;
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    return (r * 299 + g * 587 + b * 114) / 1000 < 42;
  }
  const CATEGORIES = ['Здоровье', 'Спорт', 'Развитие', 'Работа', 'Дом'];

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const pad2 = (n) => String(n).padStart(2, '0');

  function ruPlural(n, one, few, many) {
    const a = Math.abs(n) % 100;
    const b = a % 10;
    if (a > 10 && a < 20) return many;
    if (b > 1 && b < 5) return few;
    if (b === 1) return one;
    return many;
  }

  function keyOf(date) {
    const shifted = new Date(date.getTime() - DAY_START_HOUR * 3600000);
    return `${shifted.getFullYear()}-${pad2(shifted.getMonth() + 1)}-${pad2(shifted.getDate())}`;
  }

  function parseKey(key) {
    const parts = key.split('-').map(Number);
    return new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0, 0);
  }

  function fmtKey(y, m, d) {
    return `${y}-${pad2(m + 1)}-${pad2(d)}`;
  }

  function addDays(key, n) {
    const d = parseKey(key);
    d.setDate(d.getDate() + n);
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }

  function weekdayIndex(key) {
    return (parseKey(key).getDay() + 6) % 7;
  }

  function weekStart(key) {
    return addDays(key, -weekdayIndex(key));
  }

  function daysInMonth(y, m) {
    return new Date(y, m + 1, 0).getDate();
  }

  function monthKeys(y, m) {
    const out = [];
    const n = daysInMonth(y, m);
    for (let d = 1; d <= n; d++) out.push(fmtKey(y, m, d));
    return out;
  }

  function monthCells(y, m) {
    const first = fmtKey(y, m, 1);
    const lead = weekdayIndex(first);
    const cells = [];
    for (let i = 0; i < lead; i++) cells.push(null);
    monthKeys(y, m).forEach((k) => cells.push(k));
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }

  function prevMonthKey(mk) {
    const y = Number(mk.slice(0, 4));
    const m = Number(mk.slice(5, 7)) - 1;
    const d = new Date(y, m - 1, 1);
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
  }

  function nextMonthKey(mk) {
    const y = Number(mk.slice(0, 4));
    const m = Number(mk.slice(5, 7)) - 1;
    const d = new Date(y, m + 1, 1);
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
  }

  function monthKeysOf(mk) {
    return monthKeys(Number(mk.slice(0, 4)), Number(mk.slice(5, 7)) - 1);
  }

  function targetOf(h) {
    if (h.type === 'check' || h.type === 'quit') return 1;
    return Math.max(1, Math.floor(h.target || 1));
  }

  function isSkipped(h, key) {
    return Array.isArray(h.skips) && h.skips.includes(key);
  }

  function isDue(h, key) {
    if (h.createdAt && key < h.createdAt) return false;
    if (isSkipped(h, key)) return false;
    const f = h.freq || { kind: 'daily' };
    if (f.kind === 'weekdays') return (f.days || []).includes(weekdayIndex(key));
    return true;
  }

  function valueOf(h, logs, key) {
    const store = logs && logs[h.id];
    return (store && store[key]) || 0;
  }

  function dayRatio(h, logs, key) {
    return clamp(valueOf(h, logs, key) / targetOf(h), 0, 1);
  }

  function isDone(h, logs, key) {
    return dayRatio(h, logs, key) >= 1;
  }

  function monthStats(h, logs, y, m, todayKey) {
    const tk = todayKey || keyOf(new Date());
    const monthStart = fmtKey(y, m, 1);
    const start = h.createdAt && h.createdAt > monthStart ? h.createdAt : monthStart;
    const keys = monthKeys(y, m).filter((k) => k >= start && k <= tk);
    const f = h.freq || { kind: 'daily' };

    if (f.kind === 'monthly_count') {
      const times = Math.max(1, Math.floor(f.times || 1));
      const done = keys.filter((k) => isDue(h, k) && dayRatio(h, logs, k) >= 1).length;
      return { percent: Math.min(1, done / times) * 100, dueDays: times, doneDays: done };
    }

    if (f.kind === 'weekly_count') {
      const times = Math.max(1, Math.floor(f.times || 1));
      const groups = new Map();
      keys.forEach((k) => {
        const ws = weekStart(k);
        if (!groups.has(ws)) groups.set(ws, []);
        groups.get(ws).push(k);
      });
      let sum = 0;
      let weeks = 0;
      groups.forEach((days) => {
        const s = days.reduce((acc, k) => acc + dayRatio(h, logs, k), 0);
        sum += clamp(s / times, 0, 1);
        weeks += 1;
      });
      return {
        percent: weeks ? (sum / weeks) * 100 : 0,
        dueDays: weeks * times,
        doneDays: Math.round(sum * times),
      };
    }

    const due = keys.filter((k) => isDue(h, k));
    const total = due.reduce((acc, k) => acc + dayRatio(h, logs, k), 0);
    return {
      percent: due.length ? (total / due.length) * 100 : 0,
      dueDays: due.length,
      doneDays: due.filter((k) => isDone(h, logs, k)).length,
    };
  }

  function currentStreak(h, logs, todayKey) {
    const tk = todayKey || keyOf(new Date());
    const f = h.freq || { kind: 'daily' };

    if (f.kind === 'monthly_count') {
      const times = Math.max(1, Math.floor(f.times || 1));
      let mk = tk.slice(0, 7);
      let streak = 0;
      let guard = 0;
      let first = true;
      while (guard++ < 120) {
        const keysIn = monthKeysOf(mk).filter((k) => k <= tk && (!h.createdAt || k >= h.createdAt));
        const done = keysIn.filter((k) => dayRatio(h, logs, k) >= 1).length;
        if (done >= times) streak += 1;
        else if (!(first && mk === tk.slice(0, 7))) break;
        first = false;
        if (h.createdAt && mk <= h.createdAt.slice(0, 7)) break;
        mk = prevMonthKey(mk);
      }
      return streak;
    }

    if (f.kind === 'weekly_count') {
      const times = Math.max(1, Math.floor(f.times || 1));
      let ws = weekStart(tk);
      let streak = 0;
      let guard = 0;
      let first = true;
      while (guard++ < 260) {
        const days = [];
        for (let i = 0; i < 7; i++) {
          const k = addDays(ws, i);
          if (k <= tk && (!h.createdAt || k >= h.createdAt)) days.push(k);
        }
        const sum = days.reduce((acc, k) => acc + dayRatio(h, logs, k), 0);
        const complete = days.length > 0 && sum / times >= 1;
        if (complete) streak += 1;
        else if (!(first && ws === weekStart(tk))) break;
        first = false;
        if (h.createdAt && ws <= weekStart(h.createdAt)) break;
        ws = addDays(ws, -7);
      }
      return streak;
    }

    let key = tk;
    if (isDue(h, key) && !isDone(h, logs, key)) key = addDays(key, -1);
    let streak = 0;
    let guard = 0;
    while (guard++ < 4000) {
      if (h.createdAt && key < h.createdAt) break;
      if (isDue(h, key)) {
        if (isDone(h, logs, key)) streak += 1;
        else break;
      }
      key = addDays(key, -1);
    }
    return streak;
  }

  function bestStreak(h, logs, todayKey) {
    const tk = todayKey || keyOf(new Date());
    const start = h.createdAt || tk;
    const f = h.freq || { kind: 'daily' };

    if (f.kind === 'monthly_count') {
      const times = Math.max(1, Math.floor(f.times || 1));
      let best = 0;
      let run = 0;
      let mk = start.slice(0, 7);
      let guard = 0;
      while (mk <= tk.slice(0, 7) && guard++ < 400) {
        const keysIn = monthKeysOf(mk).filter((k) => k <= tk && k >= start);
        const done = keysIn.filter((k) => dayRatio(h, logs, k) >= 1).length;
        if (done >= times) {
          run += 1;
          best = Math.max(best, run);
        } else if (!(mk === tk.slice(0, 7) && keysIn.length)) {
          run = 0;
        }
        mk = nextMonthKey(mk);
      }
      return best;
    }

    if (f.kind === 'weekly_count') {
      const times = Math.max(1, Math.floor(f.times || 1));
      let best = 0;
      let run = 0;
      let ws = weekStart(start);
      let guard = 0;
      while (ws <= weekStart(tk) && guard++ < 800) {
        const days = [];
        for (let i = 0; i < 7; i++) {
          const k = addDays(ws, i);
          if (k <= tk && k >= start) days.push(k);
        }
        const sum = days.reduce((acc, k) => acc + dayRatio(h, logs, k), 0);
        if (days.length && sum / times >= 1) {
          run += 1;
          best = Math.max(best, run);
        } else if (!(ws === weekStart(tk) && days.length && sum / times < 1)) {
          run = 0;
        }
        ws = addDays(ws, 7);
      }
      return best;
    }

    let best = 0;
    let run = 0;
    let key = start;
    let guard = 0;
    while (key <= tk && guard++ < 4000) {
      if (isDue(h, key)) {
        if (isDone(h, logs, key)) {
          run += 1;
          best = Math.max(best, run);
        } else {
          run = 0;
        }
      }
      key = addDays(key, 1);
    }
    return best;
  }

  function lastNDaysStats(h, logs, todayKey, days) {
    const tk = todayKey || keyOf(new Date());
    const n = Math.max(1, Math.floor(days || 30));
    let due = 0;
    let total = 0;
    for (let i = 0; i < n; i++) {
      const k = addDays(tk, -i);
      if (h.createdAt && k < h.createdAt) break;
      if (!isDue(h, k)) continue;
      due += 1;
      total += dayRatio(h, logs, k);
    }
    return { percent: due ? (total / due) * 100 : 0, dueDays: due };
  }

  function weeklyAverage(h, logs, todayKey, weeks) {
    const n = Math.max(1, Math.floor(weeks || 4));
    let done = 0;
    const tk = todayKey || keyOf(new Date());
    for (let i = 0; i < n * 7; i++) {
      const k = addDays(tk, -i);
      if (h.createdAt && k < h.createdAt) break;
      if (!isDue(h, k)) continue;
      done += dayRatio(h, logs, k);
    }
    return done / n;
  }

  function overallDayRatio(habits, logs, key) {
    const list = (habits || []).filter((h) => !h.archived && isDue(h, key));
    if (!list.length) return null;
    const sum = list.reduce((acc, h) => acc + dayRatio(h, logs, key), 0);
    return sum / list.length;
  }

  function overallPercent(habits, logs, y, m, todayKey) {
    const tk = todayKey || keyOf(new Date());
    let sum = 0;
    let n = 0;
    (habits || []).filter((h) => !h.archived).forEach((h) => {
      const st = monthStats(h, logs, y, m, tk);
      if (st.dueDays > 0) {
        sum += st.percent;
        n += 1;
      }
    });
    return n ? sum / n : 0;
  }

  function dailySeries(habits, logs, todayKey, days) {
    const tk = todayKey || keyOf(new Date());
    const n = Math.max(1, Math.floor(days || 14));
    const out = [];
    for (let i = n - 1; i >= 0; i--) {
      const k = addDays(tk, -i);
      const r = overallDayRatio(habits, logs, k);
      out.push({ key: k, ratio: r });
    }
    return out;
  }

  function ratioColor(r) {
    const v = clamp(r, 0, 1);
    if (v <= 0) return 'hsl(3 20% 26%)';
    const hue = 3 + 133 * v;
    const light = 28 + 12 * v;
    return `hsl(${hue.toFixed(0)} 48% ${light.toFixed(0)}%)`;
  }

  function freqLabel(h) {
    const f = h.freq || { kind: 'daily' };
    if (f.kind === 'monthly_count') {
      const t = Math.floor(f.times || 1);
      return `${t} ${ruPlural(t, 'раз', 'раза', 'раз')} в месяц`;
    }
    if (f.kind === 'weekly_count') {
      const t = Math.floor(f.times || 1);
      return `${t} ${ruPlural(t, 'раз', 'раза', 'раз')} в неделю`;
    }
    if (f.kind === 'weekdays') {
      const days = (f.days || []).slice().sort((a, b) => a - b);
      if (days.length === 7) return 'каждый день';
      if (!days.length) return 'дни не выбраны';
      return days.map((i) => WD[i]).join(', ');
    }
    return 'каждый день';
  }

  function uid() {
    return 'h' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  function colorFor(h) {
    if (h && h.color) return h.color;
    const i = Math.abs((h && h.order) || 0) % PALETTE.length;
    return PALETTE[i];
  }

  function heatmapWeeks(endKey, weeks) {
    const n = Math.max(1, Math.floor(weeks || 12));
    const last = weekStart(endKey || keyOf(new Date()));
    const first = addDays(last, -(n - 1) * 7);
    const cols = [];
    for (let w = 0; w < n; w++) {
      const col = [];
      for (let d = 0; d < 7; d++) col.push(addDays(first, w * 7 + d));
      cols.push(col);
    }
    return cols;
  }

  function todayProgress(habits, logs, todayKey) {
    const tk = todayKey || keyOf(new Date());
    const list = (habits || []).filter((h) => !h.archived);
    let done = 0;
    list.forEach((h) => {
      if (dayRatio(h, logs, tk) >= 1) done += 1;
    });
    return { done: done, total: list.length };
  }

  function totalDaysDone(habits, logs, sinceKey) {
    let n = 0;
    (habits || []).forEach((h) => {
      const store = (logs && logs[h.id]) || {};
      Object.keys(store).forEach((k) => {
        if (store[k] >= targetOf(h) && (!sinceKey || k >= sinceKey)) n += 1;
      });
    });
    return n;
  }

  function perfectDaysCount(habits, logs, fromKey, toKey) {
    const list = (habits || []).filter((h) => !h.archived);
    if (!list.length) return 0;
    let n = 0;
    let key = fromKey;
    let guard = 0;
    while (key <= toKey && guard++ < 4000) {
      const due = list.filter((h) => isDue(h, key));
      if (due.length && due.every((h) => isDone(h, logs, key))) n += 1;
      key = addDays(key, 1);
    }
    return n;
  }

  function weekdayAverages(habits, logs, todayKey, weeks) {
    const n = Math.max(1, weeks || 8);
    const acc = [0, 0, 0, 0, 0, 0, 0];
    const cnt = [0, 0, 0, 0, 0, 0, 0];
    let key = todayKey || keyOf(new Date());
    for (let i = 0; i < n * 7; i++) {
      const r = overallDayRatio(habits, logs, key);
      if (r !== null) {
        const w = weekdayIndex(key);
        acc[w] += r;
        cnt[w] += 1;
      }
      key = addDays(key, -1);
    }
    return acc.map((v, i) => (cnt[i] ? v / cnt[i] : 0));
  }

  function categoryStats(habits, logs, y, m, todayKey) {
    const map = new Map();
    (habits || []).filter((h) => !h.archived).forEach((h) => {
      const cat = h.category || 'Другое';
      if (!map.has(cat)) map.set(cat, { sum: 0, n: 0, habits: 0 });
      const rec = map.get(cat);
      const st = monthStats(h, logs, y, m, todayKey);
      if (st.dueDays > 0) {
        rec.sum += st.percent;
        rec.n += 1;
      }
      rec.habits += 1;
    });
    const out = [];
    map.forEach((v, k) => out.push({ category: k, percent: v.n ? v.sum / v.n : 0, habits: v.habits }));
    return out.sort((a, b) => b.percent - a.percent);
  }

  function slipCount(slips, h, key) {
    const store = slips && slips[h.id];
    return (store && store[key]) || 0;
  }

  function slipTotal(slips, h, fromKey, toKey) {
    const store = (slips && slips[h.id]) || {};
    return Object.keys(store).reduce((acc, k) => (k >= fromKey && k <= toKey ? acc + store[k] : acc), 0);
  }

  // серия «избавления»: один срыв не рвёт, два подряд — сбрасывают
  function quitStreak(h, slips, todayKey) {
    const tk = todayKey || keyOf(new Date());
    const start = h.createdAt || addDays(tk, -365);
    let key = tk;
    let streak = 0;
    let run = 0;
    while (key >= start) {
      if (isDue(h, key)) {
        if (slipCount(slips, h, key) > 0) {
          run += 1;
          if (run >= 2) return 0;
        } else {
          run = 0;
        }
        streak += 1;
      }
      key = addDays(key, -1);
    }
    return streak;
  }

  function cleanDaysOf(h, slips, y, m, todayKey) {
    const tk = todayKey || keyOf(new Date());
    const monthStart = fmtKey(y, m, 1);
    const start = h.createdAt && h.createdAt > monthStart ? h.createdAt : monthStart;
    return monthKeys(y, m).filter((k) => k >= start && k <= tk && isDue(h, k) && slipCount(slips, h, k) === 0).length;
  }

  const Core = {
    DAY_START_HOUR,
    WD,
    PALETTE,
    PALETTE_NAMED,
    slipCount,
    slipTotal,
    quitStreak,
    cleanDaysOf,
    isDark,
    CATEGORIES,
    colorFor,
    heatmapWeeks,
    todayProgress,
    totalDaysDone,
    perfectDaysCount,
    weekdayAverages,
    categoryStats,
    clamp,
    ruPlural,
    keyOf,
    parseKey,
    fmtKey,
    addDays,
    weekdayIndex,
    weekStart,
    daysInMonth,
    monthKeys,
    monthCells,
    monthKeysOf,
    prevMonthKey,
    nextMonthKey,
    targetOf,
    isSkipped,
    isDue,
    valueOf,
    dayRatio,
    isDone,
    monthStats,
    currentStreak,
    bestStreak,
    lastNDaysStats,
    weeklyAverage,
    overallDayRatio,
    overallPercent,
    dailySeries,
    ratioColor,
    freqLabel,
    uid,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = Core;
  root.Core = Core;
})(typeof window !== 'undefined' ? window : globalThis);
