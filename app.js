/**
 * OJT Hours Tracker — Offline-First Student PWA
 */

const STORAGE_KEY = 'ojt_tracker_pwa_v2';
const LEGACY_STORAGE_KEY = 'ojt_tracker_pwa_v1';
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const PRESET_DAYS = {
  'mon-fri': [1, 2, 3, 4, 5],
  'mon-sat': [1, 2, 3, 4, 5, 6],
  'all': [0, 1, 2, 3, 4, 5, 6]
};

let deferredInstallPrompt = null;
let selectedDateKey = getTodayKey();
let viewedYear = new Date().getFullYear();
let viewedMonth = new Date().getMonth();
let activeModalContext = null;
let longPressTargetId = null;
let tempWorkDays = [1, 2, 3, 4, 5];

// =============================================================================
// 1. DATE & TIME HELPERS
// =============================================================================
function formatDateKey(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseDateKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function getTodayKey() {
  return formatDateKey(new Date());
}

function shiftDateKey(key, deltaDays) {
  const d = parseDateKey(key);
  d.setDate(d.getDate() + deltaDays);
  return formatDateKey(d);
}

function getCurrentHHMM() {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

function timeStrToMinutes(timeStr) {
  if (!timeStr || !timeStr.includes(':')) return null;
  const [h, m] = timeStr.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
}

function formatMinutesToDisplay12h(timeStr) {
  if (!timeStr || !timeStr.includes(':')) return '--:--';
  const [h, m] = timeStr.split(':').map(Number);
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(hour12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`;
}

function formatHHHMM(totalMinutes) {
  const clamped = Math.max(0, Math.round(totalMinutes));
  const hrs = Math.floor(clamped / 60);
  const mins = clamped % 60;
  return `${String(hrs).padStart(3, '0')}:${String(mins).padStart(2, '0')}`;
}

function formatDurationShort(mins) {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

// =============================================================================
// 2. STATE & STORAGE
// =============================================================================
function createDefaultState() {
  const todayKey = getTodayKey();
  return {
    onboarded: false,
    requiredHours: 500,
    maxHoursPerDay: 8,
    workDays: [1, 2, 3, 4, 5],
    entriesByDate: {
      [todayKey]: [{ id: `entry-${Date.now()}`, inTime: '', outTime: '' }]
    }
  };
}

function normalizeState(rawState) {
  const base = createDefaultState();
  if (!rawState || typeof rawState !== 'object') return base;

  const requiredHours = Number(rawState.requiredHours) > 0 ? Number(rawState.requiredHours) : 500;
  const maxHoursPerDay =
    Number(rawState.maxHoursPerDay) > 0 && Number(rawState.maxHoursPerDay) <= 24
      ? Number(rawState.maxHoursPerDay)
      : 8;
  const workDays = Array.isArray(rawState.workDays) && rawState.workDays.length > 0
    ? [...new Set(rawState.workDays.map(Number).filter((d) => d >= 0 && d <= 6))].sort()
    : [1, 2, 3, 4, 5];

  const entriesByDate =
    rawState.entriesByDate && typeof rawState.entriesByDate === 'object'
      ? rawState.entriesByDate
      : {};

  const todayKey = getTodayKey();
  if (!Array.isArray(entriesByDate[todayKey])) {
    entriesByDate[todayKey] = [{ id: `entry-${Date.now()}`, inTime: '', outTime: '' }];
  }

  return {
    onboarded: Boolean(rawState.onboarded),
    requiredHours,
    maxHoursPerDay,
    workDays,
    entriesByDate
  };
}

let state = (() => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return normalizeState(JSON.parse(raw));

    // Migrate user-entered data from legacy prototype key if user had already onboarded
    const legacy = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacy) {
      const parsed = JSON.parse(legacy);
      if (parsed && parsed.onboarded) {
        const migrated = normalizeState(parsed);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
        return migrated;
      }
    }
  } catch (err) {
    console.warn('localStorage unavailable, running in memory', err);
  }
  return createDefaultState();
})();

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    console.warn('Could not save state', err);
  }
}

// =============================================================================
// 3. OJT CALCULATIONS
// =============================================================================
function getEntryDurationMinutes(entry) {
  const start = timeStrToMinutes(entry.inTime);
  const end = timeStrToMinutes(entry.outTime);
  if (start === null || end === null) return 0;
  const diff = end - start;
  return diff > 0 ? diff : 0;
}

function getDayRawMinutes(dateKey) {
  const list = state.entriesByDate[dateKey] || [];
  return list.reduce((acc, item) => acc + getEntryDurationMinutes(item), 0);
}

function getDayLoggedMinutes(dateKey) {
  const maxDailyMins = Math.round(state.maxHoursPerDay * 60);
  return Math.min(getDayRawMinutes(dateKey), maxDailyMins);
}

function getTotalLoggedMinutesAllTime() {
  return Object.keys(state.entriesByDate).reduce(
    (sum, dateKey) => sum + getDayLoggedMinutes(dateKey),
    0
  );
}

function calculateExpectedCompletionDate(remainingMinutes) {
  if (remainingMinutes <= 0) return 'Completed!';
  const activeDays = state.workDays.length > 0 ? state.workDays : [1, 2, 3, 4, 5];
  const maxMinsPerDay = Math.max(30, state.maxHoursPerDay * 60);

  let minsLeft = remainingMinutes;
  const cursor = new Date();
  const todayLogged = getDayLoggedMinutes(getTodayKey());

  if (activeDays.includes(cursor.getDay())) {
    const remainingTodayCapacity = Math.max(0, maxMinsPerDay - todayLogged);
    minsLeft -= remainingTodayCapacity;
  }

  let safetyCounter = 0;
  while (minsLeft > 0 && safetyCounter < 2000) {
    cursor.setDate(cursor.getDate() + 1);
    if (activeDays.includes(cursor.getDay())) {
      minsLeft -= maxMinsPerDay;
    }
    safetyCounter++;
  }

  return cursor.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  });
}

function showToast(msg) {
  const toast = document.getElementById('toast-banner');
  toast.textContent = msg;
  toast.classList.add('visible');
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => {
    toast.classList.remove('visible');
  }, 2200);
}

// =============================================================================
// 4. PWA REGISTRATION & INSTALL FLOW
// =============================================================================
function initPwaCapabilities() {
  if ('serviceWorker' in navigator && window.location.protocol !== 'file:') {
    navigator.serviceWorker.register('./sw.js').catch((err) => {
      console.warn('Service worker registration skipped:', err);
    });
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    document.getElementById('header-install-btn').classList.remove('hidden');
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    document.getElementById('header-install-btn').classList.add('hidden');
    document.getElementById('pwa-installed-pill').classList.remove('hidden');
    showToast('OJT Tracker installed!');
  });

  if (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  ) {
    document.getElementById('pwa-installed-pill').classList.remove('hidden');
  }

  function updateNetworkBadge() {
    const dot = document.getElementById('network-dot');
    const label = document.getElementById('network-label');
    if (navigator.onLine) {
      dot.classList.remove('offline');
      label.textContent = 'Offline Ready';
    } else {
      dot.classList.add('offline');
      label.textContent = 'Offline Mode';
    }
  }

  window.addEventListener('online', updateNetworkBadge);
  window.addEventListener('offline', updateNetworkBadge);
  updateNetworkBadge();
}

async function triggerPwaInstall() {
  if (deferredInstallPrompt) {
    deferredInstallPrompt.prompt();
    const { outcome } = await deferredInstallPrompt.userChoice;
    if (outcome === 'accepted') {
      deferredInstallPrompt = null;
      document.getElementById('header-install-btn').classList.add('hidden');
    }
  } else {
    document.getElementById('pwa-manual-guide').classList.toggle('hidden');
    showToast('See install steps below');
  }
}

// =============================================================================
// 5. RENDERING: HEADER, HERO, ENTRIES & HEATMAP
// =============================================================================
function renderAll() {
  renderHeaderAndHero();
  renderEntries();
  renderMonthlyCalendar();
}

function renderHeaderAndHero() {
  const todayKey = getTodayKey();
  const isToday = selectedDateKey === todayKey;

  const dateLabelEl = document.getElementById('selected-date-label');
  const dateDot = document.getElementById('date-dot');
  const nextDayBtn = document.getElementById('next-day-btn');

  if (isToday) {
    dateLabelEl.textContent = 'Today';
    dateDot.classList.remove('past');
    nextDayBtn.disabled = true;
  } else {
    const d = parseDateKey(selectedDateKey);
    dateLabelEl.textContent = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    dateDot.classList.add('past');
    nextDayBtn.disabled = selectedDateKey >= todayKey;
  }

  const requiredMins = Math.round(state.requiredHours * 60);
  const totalLoggedMins = getTotalLoggedMinutesAllTime();
  const remainingMins = Math.max(0, requiredMins - totalLoggedMins);

  document.getElementById('remaining-time-display').textContent = formatHHHMM(remainingMins);

  const estEl = document.getElementById('expected-completion-text');
  if (remainingMins === 0) {
    estEl.innerHTML = `<span class="done">Target OJT Hours Completed</span>`;
  } else {
    const estDate = calculateExpectedCompletionDate(remainingMins);
    estEl.innerHTML = `Est. completion: <span class="highlight">${estDate}</span>`;
  }

  const dayRawMins = getDayRawMinutes(selectedDateKey);
  const dayLoggedMins = getDayLoggedMinutes(selectedDateKey);
  const maxMins = state.maxHoursPerDay * 60;
  const isCapped = dayRawMins > maxMins;

  document.getElementById('today-logged-text').textContent =
    formatDurationShort(dayRawMins) + (isCapped ? ' (capped)' : '');
  document.getElementById('max-daily-text').textContent = `${state.maxHoursPerDay}h`;

  document.getElementById('total-completed-text').textContent = formatDurationShort(totalLoggedMins);
  document.getElementById('total-required-text').textContent = `${state.requiredHours}h`;

  const pct = requiredMins > 0 ? Math.min(100, (totalLoggedMins / requiredMins) * 100) : 0;
  document.getElementById('hero-progress-fill').style.width = `${pct.toFixed(1)}%`;
}

function renderEntries() {
  const container = document.getElementById('entries-container');
  container.innerHTML = '';

  if (!Array.isArray(state.entriesByDate[selectedDateKey])) {
    state.entriesByDate[selectedDateKey] = [];
  }
  const entries = state.entriesByDate[selectedDateKey];

  if (entries.length === 0) {
    container.innerHTML = `
      <div class="entries-empty">
        <p>No shift entries for this day</p>
        <p class="hint">Tap <strong style="color:#FFF;">+</strong> below to add an IN / OUT slot</p>
      </div>
    `;
    return;
  }

  entries.forEach((entry, index) => {
    const durMins = getEntryDurationMinutes(entry);
    const hasIn = Boolean(entry.inTime);
    const hasOut = Boolean(entry.outTime);

    const wrapper = document.createElement('div');
    wrapper.className = 'entry-wrapper';
    wrapper.innerHTML = `
      <div class="entry-swipe-bg">
        <div class="swipe-in-label"><span>→</span><span>Log IN</span></div>
        <div class="swipe-out-label"><span>Log OUT</span><span>←</span></div>
      </div>
    `;

    const card = document.createElement('div');
    card.className = `swipe-card-fg ${
      hasIn && hasOut ? 'complete' : hasIn ? 'active-shift' : ''
    }`;

    const shiftLabel = `Shift ${index + 1}`;
    const durationBadge =
      durMins > 0
        ? `<span class="badge-duration tabular-nums">${formatDurationShort(durMins)}</span>`
        : hasIn && !hasOut
        ? `<span class="badge-active">Active</span>`
        : `<span class="badge-empty">Empty</span>`;

    card.innerHTML = `
      <div>
        <div class="shift-label">${shiftLabel}</div>
        <div class="shift-times-row tabular-nums">
          <button type="button" data-quick="in" class="quick-time-btn ${hasIn ? 'has-value' : ''}">
            <span class="quick-tag-in">IN</span>${formatMinutesToDisplay12h(entry.inTime)}
          </button>
          <span style="color:#4B5563;">→</span>
          <button type="button" data-quick="out" class="quick-time-btn ${hasOut ? 'has-value' : ''}">
            <span class="quick-tag-out">OUT</span>${formatMinutesToDisplay12h(entry.outTime)}
          </button>
        </div>
      </div>
      <div>${durationBadge}</div>
    `;

    attachCardGestures(card, entry);
    wrapper.appendChild(card);
    container.appendChild(wrapper);
  });
}

function attachCardGestures(cardEl, entry) {
  let startX = 0;
  let startY = 0;
  let currentX = 0;
  let isDragging = false;
  let isVerticalScroll = false;
  let longPressTimer = null;

  const SWIPE_THRESHOLD = 62;
  const LONG_PRESS_MS = 480;

  const clearLongPress = () => {
    if (longPressTimer) {
      clearTimeout(longPressTimer);
      longPressTimer = null;
    }
    cardEl.classList.remove('long-pressing');
  };

  // Direct tap on IN or OUT button
  cardEl.querySelectorAll('[data-quick]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      clearLongPress();
      const mode = btn.getAttribute('data-quick');
      openTimeModal(entry.id, mode);
    });
  });

  const onPointerDown = (clientX, clientY, target) => {
    if (target && target.closest('[data-quick]')) return;

    startX = clientX;
    startY = clientY;
    currentX = 0;
    isDragging = true;
    isVerticalScroll = false;

    cardEl.classList.add('dragging', 'long-pressing');

    longPressTimer = setTimeout(() => {
      if (isDragging && !isVerticalScroll && Math.abs(currentX) < 10) {
        isDragging = false;
        cardEl.classList.remove('dragging', 'long-pressing');
        cardEl.style.transform = 'translateX(0px)';
        if (navigator.vibrate) navigator.vibrate(25);
        openActionSheet(entry);
      }
    }, LONG_PRESS_MS);
  };

  const onPointerMove = (clientX, clientY) => {
    if (!isDragging || isVerticalScroll) return;
    const dx = clientX - startX;
    const dy = clientY - startY;

    if (Math.abs(dx) > 10 || Math.abs(dy) > 10) {
      clearLongPress();
    }

    // Cancel horizontal swipe if user is scrolling vertically
    if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 10) {
      isVerticalScroll = true;
      cardEl.classList.remove('dragging');
      cardEl.style.transform = 'translateX(0px)';
      currentX = 0;
      return;
    }

    currentX = Math.max(-115, Math.min(115, dx * 0.85));
    cardEl.style.transform = `translateX(${currentX}px)`;
  };

  const onPointerUp = () => {
    clearLongPress();
    if (!isDragging) return;
    isDragging = false;
    cardEl.classList.remove('dragging');
    cardEl.style.transform = 'translateX(0px)';

    if (isVerticalScroll) return;

    if (currentX >= SWIPE_THRESHOLD) {
      openTimeModal(entry.id, 'in');
    } else if (currentX <= -SWIPE_THRESHOLD) {
      openTimeModal(entry.id, 'out');
    }
  };

  cardEl.addEventListener(
    'touchstart',
    (e) => {
      const t = e.touches[0];
      onPointerDown(t.clientX, t.clientY, e.target);
    },
    { passive: true }
  );

  cardEl.addEventListener(
    'touchmove',
    (e) => {
      const t = e.touches[0];
      onPointerMove(t.clientX, t.clientY);
    },
    { passive: true }
  );

  cardEl.addEventListener('touchend', onPointerUp);
  cardEl.addEventListener('touchcancel', onPointerUp);

  cardEl.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    onPointerDown(e.clientX, e.clientY, e.target);

    const handleWindowMouseMove = (ev) => onPointerMove(ev.clientX, ev.clientY);
    const handleWindowMouseUp = () => {
      onPointerUp();
      window.removeEventListener('mousemove', handleWindowMouseMove);
      window.removeEventListener('mouseup', handleWindowMouseUp);
    };
    window.addEventListener('mousemove', handleWindowMouseMove);
    window.addEventListener('mouseup', handleWindowMouseUp);
  });

  cardEl.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    openActionSheet(entry);
  });
}

// =============================================================================
// 6. DARK MONTHLY CALENDAR WITH ISO WEEK NUMBERS & LOGGED INDICATORS
// =============================================================================
function getISOWeekNumber(dateObj) {
  const d = new Date(Date.UTC(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
}

function renderMonthlyCalendar() {
  const gridEl = document.getElementById('monthly-calendar-grid');
  const weekdayHeaderEl = document.getElementById('cal-header-weekday');
  const fullDateHeaderEl = document.getElementById('cal-header-fulldate');
  const monthYearLabelEl = document.getElementById('cal-month-year-label');
  const jumpTodayBtn = document.getElementById('cal-jump-today-btn');
  const summaryEl = document.getElementById('cal-selected-summary');

  const todayKey = getTodayKey();
  const selDate = parseDateKey(selectedDateKey);
  weekdayHeaderEl.textContent = selDate.toLocaleDateString('en-US', { weekday: 'long' });
  const monthNameSel = selDate.toLocaleDateString('en-US', { month: 'long' });
  fullDateHeaderEl.textContent = `${monthNameSel} ${selDate.getDate()} ${selDate.getFullYear()}`;

  const now = new Date();
  const isViewingCurrentMonth =
    viewedYear === now.getFullYear() && viewedMonth === now.getMonth();
  if (selectedDateKey !== todayKey || !isViewingCurrentMonth) {
    jumpTodayBtn.classList.remove('hidden');
  } else {
    jumpTodayBtn.classList.add('hidden');
  }

  const viewedDateRef = new Date(viewedYear, viewedMonth, 1);
  const viewedMonthName = viewedDateRef.toLocaleDateString('en-US', { month: 'long' });
  monthYearLabelEl.textContent =
    viewedYear === now.getFullYear() ? viewedMonthName : `${viewedMonthName} ${viewedYear}`;

  gridEl.innerHTML = '';
  const firstOfMonth = new Date(viewedYear, viewedMonth, 1);
  const startDayOfWeek = firstOfMonth.getDay();
  const gridStart = new Date(viewedYear, viewedMonth, 1 - startDayOfWeek);

  for (let weekIdx = 0; weekIdx < 6; weekIdx++) {
    const rowEl = document.createElement('div');
    rowEl.className = 'cal-grid-8';

    const thursdayOfRow = new Date(gridStart);
    thursdayOfRow.setDate(gridStart.getDate() + weekIdx * 7 + 4);
    const isoWeek = String(getISOWeekNumber(thursdayOfRow)).padStart(2, '0');

    const weekBadgeCell = document.createElement('div');
    weekBadgeCell.style.cssText = 'display:flex;align-items:center;justify-content:center;';
    weekBadgeCell.innerHTML = `<span class="cal-wk-badge tabular-nums">${isoWeek}</span>`;
    rowEl.appendChild(weekBadgeCell);

    for (let d = 0; d < 7; d++) {
      const cellDate = new Date(gridStart);
      cellDate.setDate(gridStart.getDate() + weekIdx * 7 + d);

      const dateKey = formatDateKey(cellDate);
      const isCurrentMonth = cellDate.getMonth() === viewedMonth;
      const isSelected = dateKey === selectedDateKey;
      const isToday = dateKey === todayKey;
      const loggedMins = getDayLoggedMinutes(dateKey);
      const isOjtWeekday = state.workDays.includes(cellDate.getDay());

      const cellBtn = document.createElement('button');
      cellBtn.type = 'button';
      cellBtn.className = 'cal-day-btn';

      const dayNumStr = String(cellDate.getDate()).padStart(2, '0');
      let stateClass = 'workday';
      if (isSelected) stateClass = 'selected';
      else if (!isCurrentMonth) stateClass = 'outside';
      else if (isToday) stateClass = 'today';
      else if (!isOjtWeekday) stateClass = 'offday';

      const dotClass =
        loggedMins > 0
          ? `cal-dot logged ${isSelected ? 'on-selected' : ''}`
          : 'cal-dot empty';

      cellBtn.innerHTML = `
        <span class="cal-day-circle tabular-nums ${stateClass}">
          <span style="line-height:1;">${dayNumStr}</span>
          <span class="${dotClass}"></span>
        </span>
      `;

      cellBtn.addEventListener('click', () => {
        selectedDateKey = dateKey;
        viewedYear = cellDate.getFullYear();
        viewedMonth = cellDate.getMonth();
        renderAll();
      });

      rowEl.appendChild(cellBtn);
    }

    gridEl.appendChild(rowEl);
  }

  const selLogged = getDayLoggedMinutes(selectedDateKey);
  const selShifts = (state.entriesByDate[selectedDateKey] || []).filter(
    (e) => e.inTime || e.outTime
  ).length;
  if (selLogged > 0) {
    summaryEl.innerHTML = `<span style="color:#34D399;font-weight:500;">${formatDurationShort(
      selLogged
    )}</span> logged (${selShifts} shift${selShifts === 1 ? '' : 's'})`;
  } else {
    summaryEl.textContent = `${monthNameSel} ${selDate.getDate()}: No hours logged`;
  }
}

// =============================================================================
// 7. MODALS, SETTINGS, EXPORTS & VALIDATION
// =============================================================================
function detectPreset(days) {
  const sorted = [...days].sort().join(',');
  for (const [key, arr] of Object.entries(PRESET_DAYS)) {
    if (arr.join(',') === sorted) return key;
  }
  return 'custom';
}

function openOnboardingModal() {
  document.getElementById('onboard-hours-input').value = state.requiredHours;
  document.getElementById('onboard-max-input').value = state.maxHoursPerDay;
  const preset = detectPreset(state.workDays);
  document.getElementById('onboard-preset-select').value =
    preset === 'custom' ? 'mon-fri' : preset;
  document.getElementById('onboarding-modal').classList.remove('hidden');
}

document.getElementById('onboard-save-btn').addEventListener('click', () => {
  const hrs = parseFloat(document.getElementById('onboard-hours-input').value);
  const maxH = parseFloat(document.getElementById('onboard-max-input').value);
  const preset = document.getElementById('onboard-preset-select').value;

  if (!hrs || hrs <= 0) {
    showToast('Enter valid required hours');
    return;
  }
  if (!maxH || maxH <= 0 || maxH > 24) {
    showToast('Max hours/day must be 1–24');
    return;
  }

  state.requiredHours = hrs;
  state.maxHoursPerDay = maxH;
  if (PRESET_DAYS[preset]) {
    state.workDays = [...PRESET_DAYS[preset]];
  }
  state.onboarded = true;
  saveState();
  document.getElementById('onboarding-modal').classList.add('hidden');
  renderAll();
  showToast(`Target set to ${state.requiredHours} hours`);
});

function renderWeekdayToggles() {
  const container = document.getElementById('weekday-toggles');
  container.innerHTML = '';
  DAY_NAMES.forEach((label, idx) => {
    const active = tempWorkDays.includes(idx);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = label;
    btn.className = `weekday-btn ${active ? 'active' : ''}`;
    btn.addEventListener('click', () => {
      if (tempWorkDays.includes(idx)) {
        if (tempWorkDays.length > 1) {
          tempWorkDays = tempWorkDays.filter((d) => d !== idx);
        } else {
          showToast('Select at least 1 OJT day');
        }
      } else {
        tempWorkDays.push(idx);
      }
      document.getElementById('settings-preset-select').value = detectPreset(tempWorkDays);
      renderWeekdayToggles();
    });
    container.appendChild(btn);
  });
  document.getElementById('settings-days-count').textContent = `${tempWorkDays.length} day${
    tempWorkDays.length > 1 ? 's' : ''
  }/wk`;
}

document.getElementById('settings-preset-select').addEventListener('change', (e) => {
  const val = e.target.value;
  if (PRESET_DAYS[val]) {
    tempWorkDays = [...PRESET_DAYS[val]];
    renderWeekdayToggles();
  }
});

document.getElementById('open-settings-btn').addEventListener('click', () => {
  document.getElementById('settings-required-hours').value = state.requiredHours;
  document.getElementById('settings-max-daily').value = state.maxHoursPerDay;
  tempWorkDays = [...state.workDays];
  document.getElementById('settings-preset-select').value = detectPreset(tempWorkDays);
  document.getElementById('reset-confirm-box').classList.add('hidden');
  renderWeekdayToggles();
  document.getElementById('settings-modal').classList.remove('hidden');
});

document.getElementById('close-settings-btn').addEventListener('click', () => {
  document.getElementById('settings-modal').classList.add('hidden');
});

document.getElementById('save-settings-btn').addEventListener('click', () => {
  const reqHrs = parseFloat(document.getElementById('settings-required-hours').value);
  const maxDaily = parseFloat(document.getElementById('settings-max-daily').value);

  if (!reqHrs || reqHrs <= 0) {
    showToast('Enter valid required hours');
    return;
  }
  if (!maxDaily || maxDaily <= 0 || maxDaily > 24) {
    showToast('Max hours/day must be 1–24');
    return;
  }

  state.requiredHours = reqHrs;
  state.maxHoursPerDay = maxDaily;
  state.workDays = [...tempWorkDays].sort();
  saveState();
  document.getElementById('settings-modal').classList.add('hidden');
  renderAll();
  showToast('Schedule & settings saved');
});

document.getElementById('replay-onboarding-btn').addEventListener('click', () => {
  document.getElementById('settings-modal').classList.add('hidden');
  openOnboardingModal();
});

document.getElementById('header-install-btn').addEventListener('click', triggerPwaInstall);
document.getElementById('settings-install-btn').addEventListener('click', triggerPwaInstall);

// Export CSV for student DTR submission
document.getElementById('export-csv-btn').addEventListener('click', () => {
  try {
    const rows = [['Date', 'Shift', 'Time IN', 'Time OUT', 'Shift Hours', 'Counted Day Hours']];
    const sortedDates = Object.keys(state.entriesByDate).sort();

    sortedDates.forEach((dateKey) => {
      const entries = state.entriesByDate[dateKey] || [];
      const dayCountedHrs = (getDayLoggedMinutes(dateKey) / 60).toFixed(2);
      entries.forEach((entry, idx) => {
        if (!entry.inTime && !entry.outTime) return;
        const shiftHrs = (getEntryDurationMinutes(entry) / 60).toFixed(2);
        rows.push([
          dateKey,
          `Shift ${idx + 1}`,
          entry.inTime ? formatMinutesToDisplay12h(entry.inTime) : '',
          entry.outTime ? formatMinutesToDisplay12h(entry.outTime) : '',
          shiftHrs,
          idx === 0 ? dayCountedHrs : ''
        ]);
      });
    });

    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ojt-hours-${getTodayKey()}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('CSV timesheet downloaded');
  } catch (err) {
    showToast('CSV export failed');
  }
});

// Backup JSON
document.getElementById('export-json-btn').addEventListener('click', () => {
  try {
    const dataStr = JSON.stringify(state, null, 2);
    const blob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ojt-tracker-backup-${getTodayKey()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('Backup JSON downloaded');
  } catch (err) {
    showToast('Export failed');
  }
});

document.getElementById('import-json-btn').addEventListener('click', () => {
  document.getElementById('import-json-file').click();
});

document.getElementById('import-json-file').addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    try {
      const imported = JSON.parse(ev.target.result);
      if (imported && typeof imported.requiredHours === 'number' && imported.entriesByDate) {
        state = normalizeState(imported);
        saveState();
        renderAll();
        document.getElementById('settings-modal').classList.add('hidden');
        showToast('Backup restored successfully');
      } else {
        showToast('Invalid backup file format');
      }
    } catch (err) {
      showToast('Could not parse JSON file');
    }
  };
  reader.readAsText(file);
  e.target.value = '';
});

// Safe 2-tap Reset
document.getElementById('reset-data-btn').addEventListener('click', () => {
  document.getElementById('reset-confirm-box').classList.toggle('hidden');
});

document.getElementById('cancel-reset-btn').addEventListener('click', () => {
  document.getElementById('reset-confirm-box').classList.add('hidden');
});

document.getElementById('confirm-reset-btn').addEventListener('click', () => {
  state = createDefaultState();
  selectedDateKey = getTodayKey();
  saveState();
  document.getElementById('reset-confirm-box').classList.add('hidden');
  document.getElementById('settings-modal').classList.add('hidden');
  renderAll();
  openOnboardingModal();
  showToast('All data reset');
});

// --- Time Picker Modal ---
function openTimeModal(entryId, mode) {
  const list = state.entriesByDate[selectedDateKey] || [];
  const entry = list.find((e) => e.id === entryId);
  if (!entry) return;

  activeModalContext = { entryId, mode };

  const badge = document.getElementById('time-modal-badge');
  const title = document.getElementById('time-modal-title');
  const inGroup = document.getElementById('in-time-group');
  const outGroup = document.getElementById('out-time-group');
  const inInput = document.getElementById('modal-in-input');
  const outInput = document.getElementById('modal-out-input');
  const nowBtn = document.getElementById('now-time-btn');
  const errorEl = document.getElementById('time-modal-error');

  errorEl.classList.add('hidden');
  errorEl.textContent = '';

  if (mode === 'in') {
    inInput.value = entry.inTime || getCurrentHHMM();
    outInput.value = entry.outTime || '';
    badge.textContent = 'Swiped Right · Time IN';
    badge.style.cssText =
      'display:inline-block;padding:2px 10px;border-radius:9999px;font-size:10px;text-transform:uppercase;letter-spacing:0.08em;font-weight:600;margin-bottom:6px;background:rgba(16,185,129,0.15);color:#6EE7B7;border:1px solid rgba(16,185,129,0.3);';
    title.textContent = 'Enter Clock-In Time';
    inGroup.classList.remove('hidden');
    outGroup.classList.add('hidden');
    nowBtn.classList.remove('hidden');
  } else if (mode === 'out') {
    inInput.value = entry.inTime || '';
    outInput.value = entry.outTime || getCurrentHHMM();
    badge.textContent = 'Swiped Left · Time OUT';
    badge.style.cssText =
      'display:inline-block;padding:2px 10px;border-radius:9999px;font-size:10px;text-transform:uppercase;letter-spacing:0.08em;font-weight:600;margin-bottom:6px;background:rgba(56,189,248,0.15);color:#7DD3FC;border:1px solid rgba(56,189,248,0.3);';
    title.textContent = 'Enter Clock-Out Time';
    inGroup.classList.add('hidden');
    outGroup.classList.remove('hidden');
    nowBtn.classList.remove('hidden');
  } else {
    inInput.value = entry.inTime || getCurrentHHMM();
    outInput.value = entry.outTime || getCurrentHHMM();
    badge.textContent = 'Edit Shift';
    badge.style.cssText =
      'display:inline-block;padding:2px 10px;border-radius:9999px;font-size:10px;text-transform:uppercase;letter-spacing:0.08em;font-weight:600;margin-bottom:6px;background:rgba(255,255,255,0.1);color:#E5EAE7;border:1px solid rgba(255,255,255,0.2);';
    title.textContent = 'Edit IN & OUT Times';
    inGroup.classList.remove('hidden');
    outGroup.classList.remove('hidden');
    nowBtn.classList.add('hidden');
  }

  document.getElementById('time-modal').classList.remove('hidden');
}

document.getElementById('close-time-modal-btn').addEventListener('click', () => {
  document.getElementById('time-modal').classList.add('hidden');
});

document.getElementById('now-time-btn').addEventListener('click', () => {
  if (!activeModalContext) return;
  const nowStr = getCurrentHHMM();
  if (activeModalContext.mode === 'in') {
    document.getElementById('modal-in-input').value = nowStr;
  } else {
    document.getElementById('modal-out-input').value = nowStr;
  }
});

document.getElementById('now-in-btn').addEventListener('click', () => {
  document.getElementById('modal-in-input').value = getCurrentHHMM();
});
document.getElementById('now-out-btn').addEventListener('click', () => {
  document.getElementById('modal-out-input').value = getCurrentHHMM();
});
document.getElementById('clear-in-btn').addEventListener('click', () => {
  document.getElementById('modal-in-input').value = '';
});
document.getElementById('clear-out-btn').addEventListener('click', () => {
  document.getElementById('modal-out-input').value = '';
});

document.getElementById('save-time-btn').addEventListener('click', () => {
  if (!activeModalContext) return;
  const list = state.entriesByDate[selectedDateKey] || [];
  const entry = list.find((e) => e.id === activeModalContext.entryId);
  if (!entry) return;

  const newIn =
    activeModalContext.mode === 'out'
      ? entry.inTime
      : document.getElementById('modal-in-input').value;
  const newOut =
    activeModalContext.mode === 'in'
      ? entry.outTime
      : document.getElementById('modal-out-input').value;

  const errorEl = document.getElementById('time-modal-error');
  const inMins = timeStrToMinutes(newIn);
  const outMins = timeStrToMinutes(newOut);

  if (inMins !== null && outMins !== null && outMins <= inMins) {
    errorEl.textContent = 'Time OUT must be after Time IN.';
    errorEl.classList.remove('hidden');
    return;
  }

  entry.inTime = newIn;
  entry.outTime = newOut;

  if (activeModalContext.mode === 'in') {
    showToast(newIn ? `Clocked IN at ${formatMinutesToDisplay12h(newIn)}` : 'Time IN cleared');
  } else if (activeModalContext.mode === 'out') {
    showToast(newOut ? `Clocked OUT at ${formatMinutesToDisplay12h(newOut)}` : 'Time OUT cleared');
  } else {
    showToast('Shift updated');
  }

  saveState();
  document.getElementById('time-modal').classList.add('hidden');
  renderAll();
});

// --- Long Press Action Sheet ---
function openActionSheet(entry) {
  longPressTargetId = entry.id;
  const subtitle = `${formatMinutesToDisplay12h(entry.inTime)} — ${formatMinutesToDisplay12h(
    entry.outTime
  )}`;
  document.getElementById('action-sheet-subtitle').textContent = subtitle;
  document.getElementById('action-sheet-modal').classList.remove('hidden');
}

document.getElementById('action-edit-btn').addEventListener('click', () => {
  document.getElementById('action-sheet-modal').classList.add('hidden');
  if (longPressTargetId) openTimeModal(longPressTargetId, 'both');
});

document.getElementById('action-delete-btn').addEventListener('click', () => {
  document.getElementById('action-sheet-modal').classList.add('hidden');
  if (longPressTargetId && state.entriesByDate[selectedDateKey]) {
    state.entriesByDate[selectedDateKey] = state.entriesByDate[selectedDateKey].filter(
      (e) => e.id !== longPressTargetId
    );
    saveState();
    renderAll();
    showToast('Entry deleted');
  }
});

document.getElementById('action-cancel-btn').addEventListener('click', () => {
  document.getElementById('action-sheet-modal').classList.add('hidden');
});

// --- Plus (+) Button & Date Navigation ---
document.getElementById('add-entry-btn').addEventListener('click', () => {
  if (!Array.isArray(state.entriesByDate[selectedDateKey])) {
    state.entriesByDate[selectedDateKey] = [];
  }
  state.entriesByDate[selectedDateKey].push({
    id: `entry-${Date.now()}`,
    inTime: '',
    outTime: ''
  });
  saveState();
  renderEntries();
  const container = document.getElementById('entries-container');
  container.scrollTop = container.scrollHeight;
  showToast('Added new IN / OUT shift slot');
});

function jumpToToday() {
  const now = new Date();
  selectedDateKey = getTodayKey();
  viewedYear = now.getFullYear();
  viewedMonth = now.getMonth();
  renderAll();
}

document.getElementById('date-reset-btn').addEventListener('click', jumpToToday);
document.getElementById('cal-jump-today-btn').addEventListener('click', jumpToToday);

document.getElementById('prev-day-btn').addEventListener('click', () => {
  selectedDateKey = shiftDateKey(selectedDateKey, -1);
  const d = parseDateKey(selectedDateKey);
  viewedYear = d.getFullYear();
  viewedMonth = d.getMonth();
  renderAll();
});

document.getElementById('next-day-btn').addEventListener('click', () => {
  const todayKey = getTodayKey();
  if (selectedDateKey < todayKey) {
    selectedDateKey = shiftDateKey(selectedDateKey, 1);
    const d = parseDateKey(selectedDateKey);
    viewedYear = d.getFullYear();
    viewedMonth = d.getMonth();
    renderAll();
  }
});

// Calendar Month Navigation
document.getElementById('cal-prev-month-btn').addEventListener('click', () => {
  viewedMonth -= 1;
  if (viewedMonth < 0) {
    viewedMonth = 11;
    viewedYear -= 1;
  }
  renderMonthlyCalendar();
});

document.getElementById('cal-next-month-btn').addEventListener('click', () => {
  viewedMonth += 1;
  if (viewedMonth > 11) {
    viewedMonth = 0;
    viewedYear += 1;
  }
  renderMonthlyCalendar();
});

// Gestures & App Guide Modal
document.getElementById('open-guide-btn').addEventListener('click', () => {
  document.getElementById('settings-modal').classList.add('hidden');
  document.getElementById('guide-modal').classList.remove('hidden');
});

document.getElementById('close-guide-btn').addEventListener('click', () => {
  document.getElementById('guide-modal').classList.add('hidden');
});

document.getElementById('guide-done-btn').addEventListener('click', () => {
  document.getElementById('guide-modal').classList.add('hidden');
});

// Backdrop click & Escape to dismiss modals
['settings-modal', 'guide-modal', 'time-modal', 'action-sheet-modal'].forEach((id) => {
  const el = document.getElementById(id);
  el.addEventListener('click', (e) => {
    if (e.target === el) el.classList.add('hidden');
  });
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    document.getElementById('settings-modal').classList.add('hidden');
    document.getElementById('guide-modal').classList.add('hidden');
    document.getElementById('time-modal').classList.add('hidden');
    document.getElementById('action-sheet-modal').classList.add('hidden');
  }
});

// =============================================================================
// 8. AMBIENT CONSTELLATION BACKGROUND
// =============================================================================
function initAmbientConstellation() {
  const canvas = document.getElementById('ambient-canvas');
  const ctx = canvas.getContext('2d');
  let width = 0;
  let height = 0;
  let nodes = [];

  function resize() {
    const rect = canvas.parentElement.getBoundingClientRect();
    width = canvas.width = rect.width;
    height = canvas.height = rect.height;
  }

  function createNodes() {
    nodes = [];
    const count = 24;
    for (let i = 0; i < count; i++) {
      nodes.push({
        x: Math.random() * width,
        y: Math.random() * (height * 0.55),
        vx: (Math.random() - 0.5) * 0.18,
        vy: (Math.random() - 0.5) * 0.18,
        r: Math.random() * 1.3 + 0.6
      });
    }
  }

  function animate() {
    ctx.clearRect(0, 0, width, height);

    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      a.x += a.vx;
      a.y += a.vy;

      if (a.x < 0 || a.x > width) a.vx *= -1;
      if (a.y < 0 || a.y > height * 0.58) a.vy *= -1;

      ctx.beginPath();
      ctx.arc(a.x, a.y, a.r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(200, 225, 212, 0.25)';
      ctx.fill();

      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (dist < 95) {
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.strokeStyle = `rgba(110, 175, 140, ${(1 - dist / 95) * 0.12})`;
          ctx.lineWidth = 0.6;
          ctx.stroke();
        }
      }
    }

    requestAnimationFrame(animate);
  }

  window.addEventListener('resize', () => {
    resize();
    createNodes();
  });

  resize();
  createNodes();
  animate();
}

// =============================================================================
// 9. BOOTSTRAP & FOREGROUND REFRESH
// =============================================================================
window.addEventListener('load', () => {
  initPwaCapabilities();
  initAmbientConstellation();
  renderAll();

  if (!state.onboarded) {
    openOnboardingModal();
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    const todayKey = getTodayKey();
    if (!Array.isArray(state.entriesByDate[todayKey])) {
      state.entriesByDate[todayKey] = [{ id: `entry-${Date.now()}`, inTime: '', outTime: '' }];
    }
    renderAll();
  }
});
