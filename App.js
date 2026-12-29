(function () {
  const STORAGE_KEY = 'egg_farm_tracker_v2';

  function getTodayStr() {
    const d = new Date();
    return formatDate(d);
  }

  function formatDate(d) {
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  function addDaysStr(baseStr, days) {
    const d = new Date(baseStr + 'T00:00:00');
    d.setDate(d.getDate() + days);
    return formatDate(d);
  }

  function daysRemaining(expiryStr) {
    if (!expiryStr) return 0;
    const today = new Date(getTodayStr() + 'T00:00:00');
    const exp = new Date(expiryStr + 'T00:00:00');
    return Math.ceil((exp - today) / (1000 * 60 * 60 * 24));
  }

  const todayStr = getTodayStr();

  function createDefaultState() {
    return {
      barns: [
        { id: 'b1', name: 'عنبر 1', defaultBirds: 5000 },
        { id: 'b2', name: 'عنبر 2', defaultBirds: 4800 },
        { id: 'b3', name: 'عنبر 3', defaultBirds: 5200 },
        { id: 'b4', name: 'عنبر 4', defaultBirds: 4500 }
      ],
      records: {
        [todayStr]: {
          b1: { birds: 5000, good: 4120, dirty: 110, grade: 85, double: 42, waste: 38 },
          b2: { birds: 4800, good: 3780, dirty: 135, grade: 92, double: 35, waste: 48 },
          b3: { birds: 5200, good: 3950, dirty: 160, grade: 110, double: 28, waste: 62 },
          b4: { birds: 4500, good: 2510, dirty: 95, grade: 74, double: 19, waste: 54 }
        }
      },
      auth: {
        pin: '1234',
        readOnlyForOthers: false
      },
      subscription: {
        locked: false,
        expiryDate: addDaysStr(todayStr, 30),
        contactText: 'للتجديد أو الاستفسار تواصل مع إدارة التطبيق'
      }
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem('egg_farm_tracker_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.barns) && parsed.records) {
          if (!parsed.auth) parsed.auth = { pin: '1234', readOnlyForOthers: false };
          if (!parsed.subscription) {
            parsed.subscription = {
              locked: false,
              expiryDate: addDaysStr(todayStr, 30),
              contactText: 'للتجديد أو الاستفسار تواصل مع إدارة التطبيق'
            };
          }
          return parsed;
        }
      }
    } catch (e) {}
    return createDefaultState();
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {}
  }

  let state = loadState();
  let currentDate = todayStr;
  let activeTab = 'daily';
  let searchQuery = '';
  let isAdminUnlocked = false;
  let forcePreviewLock = false;
  let barChartInstance = null;
  let doughnutChartInstance = null;

  function num(val) {
    const n = Number(val);
    return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
  }

  function fmt(n) {
    return Number(n || 0).toLocaleString('en-US');
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function canEdit() {
    return !state.auth.readOnlyForOthers || isAdminUnlocked;
  }

  function isSubscriptionBlocked() {
    if (forcePreviewLock) return true;
    if (state.subscription.locked) return true;
    if (todayStr > state.subscription.expiryDate) return true;
    return false;
  }

  function calcEntry(entry) {
    const birds = num(entry.birds);
    const good = num(entry.good);
    const dirty = num(entry.dirty);
    const grade = num(entry.grade);
    const double = num(entry.double);
    const waste = num(entry.waste);
    const total = good + dirty + grade + double + waste;
    const rate = birds > 0 ? (total / birds) * 100 : 0;
    const wastePct = total > 0 ? (waste / total) * 100 : 0;
    return { birds, good, dirty, grade, double, waste, total, rate, wastePct };
  }

  function getEntry(dateStr, barnId) {
    if (!state.records[dateStr]) state.records[dateStr] = {};
    if (!state.records[dateStr][barnId]) {
      const barn = state.barns.find(b => b.id === barnId);
      state.records[dateStr][barnId] = {
        birds: barn ? num(barn.defaultBirds) : 0,
        good: 0, dirty: 0, grade: 0, double: 0, waste: 0
      };
    }
    return state.records[dateStr][barnId];
  }

  function getRateBadgeClasses(rate, birds) {
    if (birds <= 0) return 'bg-gray-100 text-gray-500';
    if (rate >= 80) return 'bg-emerald-100 text-emerald-800';
    if (rate >= 60) return 'bg-amber-100 text-amber-800';
    return 'bg-red-100 text-red-700';
  }

  function traysText(eggs) {
    const trays = Math.floor(eggs / 30);
    const rem = eggs % 30;
    return rem > 0 ? `${fmt(trays)} طبق و ${rem} بيضة` : `${fmt(trays)} طبق`;
  }

  function showToast(msg, type = 'success') {
    const container = document.getElementById('toastContainer');
    const el = document.createElement('div');
    const bg = type === 'error' ? 'bg-red-600' : type === 'info' ? 'bg-gray-800' : 'bg-[#1d6a45]';
    el.className = `toast-anim ${bg} text-white text-xs sm:text-sm font-semibold px-4 py-2.5 rounded-xl shadow-lg`;
    el.textContent = msg;
    container.appendChild(el);
    setTimeout(() => el.remove(), 2600);
  }

  // Modal helper
  const modalOverlay = document.getElementById('modalOverlay');
  const modalTitle = document.getElementById('modalTitle');
  const modalMessage = document.getElementById('modalMessage');
  const modalCustomBody = document.getElementById('modalCustomBody');
  const modalConfirmBtn = document.getElementById('modalConfirmBtn');
  const modalCancelBtn = document.getElementById('modalCancelBtn');
  let modalOnConfirm = null;

  function openModal({ title, message, confirmText = 'تأكيد', danger = false, customHtml = '', onConfirm }) {
    modalTitle.textContent = title;
    modalMessage.textContent = message;
    modalConfirmBtn.textContent = confirmText;
    modalConfirmBtn.className = danger
      ? 'px-4 py-2 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 rounded-xl cursor-pointer'
      : 'px-4 py-2 text-sm font-semibold text-white bg-[#1d6a45] hover:bg-[#155234] rounded-xl cursor-pointer';
    if (customHtml) {
      modalCustomBody.innerHTML = customHtml;
      modalCustomBody.classList.remove('hidden');
    } else {
      modalCustomBody.innerHTML = '';
      modalCustomBody.classList.add('hidden');
    }
    modalOnConfirm = onConfirm;
    modalOverlay.classList.remove('hidden');
    modalOverlay.classList.add('flex');
  }

  function closeModal() {
    modalOverlay.classList.add('hidden');
    modalOverlay.classList.remove('flex');
    modalOnConfirm = null;
  }

  modalCancelBtn.addEventListener('click', closeModal);
  modalOverlay.addEventListener('click', (e) => {
    if (e.target === modalOverlay) closeModal();
  });
  modalConfirmBtn.addEventListener('click', () => {
    if (modalOnConfirm && modalOnConfirm() === false) return;
    closeModal();
  });

  // Subscription & Lock UI sync
  function syncAuthAndSubscriptionUI() {
    const blocked = isSubscriptionBlocked();
    const lockScreen = document.getElementById('lockScreen');
    const rem = daysRemaining(state.subscription.expiryDate);

    // Show lock screen only if blocked AND not currently viewing admin tab unlocked
    const shouldOverlayLock = blocked && (!isAdminUnlocked || forcePreviewLock);
    if (shouldOverlayLock) {
      lockScreen.classList.remove('hidden');
      lockScreen.classList.add('flex');
      document.getElementById('lockReasonText').textContent = state.subscription.locked || forcePreviewLock
        ? 'تم إيقاف التطبيق يدوياً من قِبل المالك بسبب عدم سداد الاشتراك.'
        : 'انتهت مدة الاشتراك المحددة. يرجى التجديد لإعادة تشغيل التطبيق.';
      document.getElementById('lockExpiryText').textContent = `تاريخ الانتهاء: ${state.subscription.expiryDate}`;
      document.getElementById('lockContactDisplay').textContent = state.subscription.contactText || '';
    } else {
      lockScreen.classList.add('hidden');
      lockScreen.classList.remove('flex');
    }

    // Header badges
    const subBadge = document.getElementById('headerSubBadge');
    if (state.subscription.locked) {
      subBadge.textContent = 'الاشتراك: مقفل';
      subBadge.className = 'text-[10px] sm:text-[11px] bg-red-500/80 text-white px-2 py-0.5 rounded-full font-semibold';
    } else if (rem <= 0) {
      subBadge.textContent = 'الاشتراك: منتهي';
      subBadge.className = 'text-[10px] sm:text-[11px] bg-red-500/80 text-white px-2 py-0.5 rounded-full font-semibold';
    } else {
      subBadge.textContent = `الاشتراك: متبقي ${rem} يوم`;
      subBadge.className = 'text-[10px] sm:text-[11px] bg-white/15 text-white px-2 py-0.5 rounded-full font-semibold tabular-nums';
    }

    const roleBadge = document.getElementById('headerRoleBadge');
    roleBadge.classList.toggle('hidden', !isAdminUnlocked);

    // Read-only banner
    document.getElementById('readOnlyBanner').classList.toggle('hidden', canEdit());

    // Disable action buttons if read-only
    const editable = canEdit();
    ['quickAddBarnBtn', 'bulkAddOpenBtn', 'clearDayBtn', 'addBarnSubmitBtn', 'bulkBarnSubmitBtn'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.disabled = !editable;
    });

    // Admin panel internal views
    document.getElementById('adminLoginCard').classList.toggle('hidden', isAdminUnlocked);
    document.getElementById('adminDashboard').classList.toggle('hidden', !isAdminUnlocked);
    if (isAdminUnlocked) {
      document.getElementById('subExpiryInput').value = state.subscription.expiryDate;
      document.getElementById('readOnlyToggle').checked = !!state.auth.readOnlyForOthers;
      document.getElementById('lockContactInput').value = state.subscription.contactText || '';
      const statusLine = document.getElementById('adminSubStatusLine');
      if (state.subscription.locked) {
        statusLine.textContent = 'الحالة الحالية: التطبيق مقفل يدوياً';
        statusLine.className = 'text-xs text-red-600 font-bold';
      } else if (rem <= 0) {
        statusLine.textContent = `الحالة الحالية: منتهي منذ ${Math.abs(rem)} يوم (${state.subscription.expiryDate})`;
        statusLine.className = 'text-xs text-red-600 font-bold';
      } else {
        statusLine.textContent = `الحالة الحالية: نشط — متبقي ${rem} يوم (ينتهي ${state.subscription.expiryDate})`;
        statusLine.className = 'text-xs text-emerald-700 font-bold';
      }

      const toggleBtn = document.getElementById('toggleLockAppBtn');
      if (state.subscription.locked) {
        toggleBtn.className = 'flex-1 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold py-2.5 rounded-xl cursor-pointer flex items-center justify-center gap-1.5';
        toggleBtn.innerHTML = '<i data-lucide="unlock" class="w-4 h-4"></i><span>إعادة فتح التطبيق الآن</span>';
      } else {
        toggleBtn.className = 'flex-1 bg-red-600 hover:bg-red-700 text-white text-sm font-bold py-2.5 rounded-xl cursor-pointer flex items-center justify-center gap-1.5';
        toggleBtn.innerHTML = '<i data-lucide="lock" class="w-4 h-4"></i><span>قفل التطبيق لعدم السداد</span>';
      }
    }
    if (window.lucide) lucide.createIcons();
  }

  function computeDaySummary(dateStr) {
    let totalBirds = 0, totalGood = 0, totalDirty = 0, totalGrade = 0, totalDouble = 0, totalWaste = 0;
    const rows = state.barns.map(barn => {
      const entry = getEntry(dateStr, barn.id);
      const c = calcEntry(entry);
      totalBirds += c.birds;
      totalGood += c.good;
      totalDirty += c.dirty;
      totalGrade += c.grade;
      totalDouble += c.double;
      totalWaste += c.waste;
      return { barn, ...c };
    });
    const totalEggs = totalGood + totalDirty + totalGrade + totalDouble + totalWaste;
    const prodRate = totalBirds > 0 ? (totalEggs / totalBirds) * 100 : 0;
    return { rows, totalBirds, totalGood, totalDirty, totalGrade, totalDouble, totalWaste, totalEggs, prodRate };
  }

  function updateKPIsAndTotals(summary) {
    const { totalBirds, totalGood, totalDirty, totalGrade, totalDouble, totalWaste, totalEggs, prodRate } = summary;

    document.getElementById('kpiTotalEggs').textContent = fmt(totalEggs);
    document.getElementById('kpiTotalTrays').textContent = traysText(totalEggs);
    const rateEl = document.getElementById('kpiProdRate');
    rateEl.textContent = `${prodRate.toFixed(1)}%`;
    rateEl.className = `text-xl sm:text-2xl font-bold tabular-nums ${
      totalBirds === 0 ? 'text-gray-500' : prodRate >= 80 ? 'text-[#1d6a45]' : prodRate >= 60 ? 'text-[#c97a16]' : 'text-red-600'
    }`;
    document.getElementById('kpiTotalBirds').textContent = fmt(totalBirds);
    document.getElementById('kpiBarnCount').textContent = `${state.barns.length} عنبر مسجل`;

    const goodShare = totalEggs > 0 ? (totalGood / totalEggs) * 100 : 0;
    const dirtyShare = totalEggs > 0 ? (totalDirty / totalEggs) * 100 : 0;
    const gradeShare = totalEggs > 0 ? (totalGrade / totalEggs) * 100 : 0;
    const doubleShare = totalEggs > 0 ? (totalDouble / totalEggs) * 100 : 0;
    const wasteShare = totalEggs > 0 ? (totalWaste / totalEggs) * 100 : 0;

    document.getElementById('kpiGoodEggs').textContent = fmt(totalGood);
    document.getElementById('kpiGoodPct').textContent = `${goodShare.toFixed(1)}% من الإجمالي`;
    document.getElementById('kpiWasteEggs').textContent = fmt(totalWaste);
    document.getElementById('kpiWastePct').textContent = `${wasteShare.toFixed(1)}% من الإجمالي`;

    // Desktop Footer
    document.getElementById('footBirds').textContent = fmt(totalBirds);
    document.getElementById('footGood').textContent = fmt(totalGood);
    document.getElementById('footDirty').textContent = fmt(totalDirty);
    document.getElementById('footGrade').textContent = fmt(totalGrade);
    document.getElementById('footDouble').textContent = fmt(totalDouble);
    document.getElementById('footWaste').textContent = fmt(totalWaste);
    document.getElementById('footTotal').textContent = fmt(totalEggs);
    const footRate = document.getElementById('footRate');
    footRate.textContent = `${prodRate.toFixed(1)}%`;
    footRate.className = `py-3.5 px-3 text-center text-base tabular-nums bg-amber-50/90 ${
      totalBirds === 0 ? 'text-gray-500' : prodRate >= 80 ? 'text-emerald-800' : prodRate >= 60 ? 'text-amber-800' : 'text-red-700'
    }`;
    document.getElementById('footTraysSummary').textContent = `إجمالي الأطباق: ${traysText(totalEggs)}`;

    // Mobile Footer
    document.getElementById('mobileFootTotal').textContent = `${fmt(totalEggs)} بيضة`;
    document.getElementById('mobileFootTrays').textContent = traysText(totalEggs);
    const mRate = document.getElementById('mobileFootRate');
    mRate.textContent = `نسبة الإنتاج: ${prodRate.toFixed(1)}%`;
    mRate.className = `text-xs font-bold tabular-nums ${
      totalBirds === 0 ? 'text-gray-500' : prodRate >= 80 ? 'text-emerald-800' : prodRate >= 60 ? 'text-amber-800' : 'text-red-700'
    }`;

    // Breakdown cards
    document.getElementById('cardGoodShare').textContent = `${goodShare.toFixed(1)}%`;
    document.getElementById('cardGoodTrays').textContent = `${fmt(Math.floor(totalGood / 30))} طبق`;
    document.getElementById('cardDirtyShare').textContent = `${dirtyShare.toFixed(1)}%`;
    document.getElementById('cardDirtyCount').textContent = fmt(totalDirty);
    document.getElementById('cardGradeShare').textContent = `${gradeShare.toFixed(1)}%`;
    document.getElementById('cardGradeCount').textContent = fmt(totalGrade);
    document.getElementById('cardDoubleShare').textContent = `${doubleShare.toFixed(1)}%`;
    document.getElementById('cardDoubleCount').textContent = fmt(totalDouble);
    document.getElementById('cardWasteShare').textContent = `${wasteShare.toFixed(1)}%`;
    document.getElementById('cardWasteCount').textContent = fmt(totalWaste);
  }

  function renderDailyTable() {
    document.getElementById('selectedDateLabel').textContent = currentDate;
    const tbody = document.getElementById('dailyTableBody');
    const mobileContainer = document.getElementById('dailyMobileCards');
    const summary = computeDaySummary(currentDate);
    updateKPIsAndTotals(summary);

    const editable = canEdit();
    const disabledAttr = editable ? '' : 'disabled';
    const q = searchQuery.trim().toLowerCase();
    const filtered = q ? summary.rows.filter(r => r.barn.name.toLowerCase().includes(q)) : summary.rows;

    if (filtered.length === 0) {
      const emptyMsg = state.barns.length === 0
        ? 'لا توجد عنابر مسجلة بعد. اضغط على "إضافة عنبر" للبدء.'
        : 'لا يوجد عنبر يطابق البحث.';
      tbody.innerHTML = `<tr><td colspan="10" class="py-10 text-center text-gray-500">${emptyMsg}</td></tr>`;
      mobileContainer.innerHTML = `<div class="py-8 text-center text-sm text-gray-500">${emptyMsg}</div>`;
      return;
    }

    // Desktop table rows
    tbody.innerHTML = filtered.map(r => {
      const { barn, birds, good, dirty, grade, double, waste, total, rate } = r;
      const badgeClass = getRateBadgeClasses(rate, birds);
      return `
        <tr data-barn-id="${barn.id}" class="hover:bg-[#faf7f0]/80 transition">
          <td class="py-2.5 px-3 sticky right-0 bg-white/95 z-10 font-bold text-gray-800 border-l border-[#f2ede3]">
            <div class="flex items-center gap-2">
              <span class="w-2 h-2 rounded-full bg-[#1d6a45] shrink-0"></span>
              <span class="truncate max-w-[130px]" title="${escapeHtml(barn.name)}">${escapeHtml(barn.name)}</span>
            </div>
          </td>
          <td class="py-2 px-1.5"><input ${disabledAttr} type="number" min="0" inputmode="numeric" data-field="birds" data-barn="${barn.id}" value="${birds}" class="egg-input bg-blue-50/50 border-blue-200/80 text-blue-900" aria-label="عدد فراخ ${escapeHtml(barn.name)}" /></td>
          <td class="py-2 px-1.5"><input ${disabledAttr} type="number" min="0" inputmode="numeric" data-field="good" data-barn="${barn.id}" value="${good}" class="egg-input" aria-label="صالح ${escapeHtml(barn.name)}" /></td>
          <td class="py-2 px-1.5"><input ${disabledAttr} type="number" min="0" inputmode="numeric" data-field="dirty" data-barn="${barn.id}" value="${dirty}" class="egg-input" aria-label="متسخ ${escapeHtml(barn.name)}" /></td>
          <td class="py-2 px-1.5"><input ${disabledAttr} type="number" min="0" inputmode="numeric" data-field="grade" data-barn="${barn.id}" value="${grade}" class="egg-input" aria-label="فرز ${escapeHtml(barn.name)}" /></td>
          <td class="py-2 px-1.5"><input ${disabledAttr} type="number" min="0" inputmode="numeric" data-field="double" data-barn="${barn.id}" value="${double}" class="egg-input" aria-label="دبل ${escapeHtml(barn.name)}" /></td>
          <td class="py-2 px-1.5"><input ${disabledAttr} type="number" min="0" inputmode="numeric" data-field="waste" data-barn="${barn.id}" value="${waste}" class="egg-input bg-red-50/40 border-red-200/70 text-red-700" aria-label="معدم ${escapeHtml(barn.name)}" /></td>
          <td class="py-2 px-2 text-center bg-emerald-50/50">
            <div class="row-total font-bold text-[#1d6a45] tabular-nums">${fmt(total)}</div>
            <div class="row-trays text-[10px] text-gray-500 tabular-nums">${fmt(Math.floor(total / 30))} طبق</div>
          </td>
          <td class="py-2 px-2 text-center bg-amber-50/50">
            <span class="row-rate inline-block px-2.5 py-1 rounded-full text-xs font-bold tabular-nums ${badgeClass}">${birds > 0 ? rate.toFixed(1) + '%' : '—'}</span>
          </td>
          <td class="py-2 px-2 text-center no-print">
            <button type="button" ${disabledAttr} data-delete-barn="${barn.id}" class="p-1.5 text-gray-400 hover:text-red-600 disabled:opacity-30 hover:bg-red-50 rounded-lg transition cursor-pointer" title="حذف العنبر">
              <i data-lucide="trash-2" class="w-4 h-4"></i>
            </button>
          </td>
        </tr>
      `;
    }).join('');

    // Mobile cards
    mobileContainer.innerHTML = filtered.map(r => {
      const { barn, birds, good, dirty, grade, double, waste, total, rate } = r;
      const badgeClass = getRateBadgeClasses(rate, birds);
      return `
        <div data-barn-card="${barn.id}" class="bg-white/95 border border-[#e6dfd3] rounded-2xl p-3.5 shadow-sm space-y-3">
          <div class="flex items-center justify-between gap-2 pb-2 border-b border-[#f0ebe1]">
            <div class="flex items-center gap-2 min-w-0">
              <span class="w-2.5 h-2.5 rounded-full bg-[#1d6a45] shrink-0"></span>
              <h3 class="font-bold text-gray-900 truncate">${escapeHtml(barn.name)}</h3>
            </div>
            <div class="flex items-center gap-2 shrink-0">
              <span class="card-rate inline-block px-2.5 py-0.5 rounded-full text-xs font-bold tabular-nums ${badgeClass}">${birds > 0 ? rate.toFixed(1) + '%' : '—'}</span>
              <button type="button" ${disabledAttr} data-delete-barn="${barn.id}" class="p-1 text-gray-400 hover:text-red-600 disabled:opacity-30 cursor-pointer" title="حذف">
                <i data-lucide="trash-2" class="w-4 h-4"></i>
              </button>
            </div>
          </div>

          <div class="grid grid-cols-2 gap-2.5">
            <label class="block">
              <span class="block text-[11px] font-bold text-blue-800 mb-1">عدد الفراخ</span>
              <input ${disabledAttr} type="number" min="0" inputmode="numeric" data-field="birds" data-barn="${barn.id}" value="${birds}" class="egg-input bg-blue-50/50 border-blue-200 text-blue-900" />
            </label>
            <label class="block">
              <span class="block text-[11px] font-bold text-green-800 mb-1">صالح</span>
              <input ${disabledAttr} type="number" min="0" inputmode="numeric" data-field="good" data-barn="${barn.id}" value="${good}" class="egg-input border-green-200" />
            </label>
            <label class="block">
              <span class="block text-[11px] font-bold text-amber-800 mb-1">متسخ</span>
              <input ${disabledAttr} type="number" min="0" inputmode="numeric" data-field="dirty" data-barn="${barn.id}" value="${dirty}" class="egg-input" />
            </label>
            <label class="block">
              <span class="block text-[11px] font-bold text-sky-800 mb-1">فرز</span>
              <input ${disabledAttr} type="number" min="0" inputmode="numeric" data-field="grade" data-barn="${barn.id}" value="${grade}" class="egg-input" />
            </label>
            <label class="block">
              <span class="block text-[11px] font-bold text-purple-800 mb-1">دبل</span>
              <input ${disabledAttr} type="number" min="0" inputmode="numeric" data-field="double" data-barn="${barn.id}" value="${double}" class="egg-input" />
            </label>
            <label class="block">
              <span class="block text-[11px] font-bold text-red-700 mb-1">معدم</span>
              <input ${disabledAttr} type="number" min="0" inputmode="numeric" data-field="waste" data-barn="${barn.id}" value="${waste}" class="egg-input bg-red-50/40 border-red-200 text-red-700" />
            </label>
          </div>

          <div class="bg-emerald-50/70 border border-emerald-200/70 rounded-xl px-3 py-2 flex items-center justify-between">
            <span class="text-xs font-semibold text-gray-700">المجموع الكلي:</span>
            <div class="text-left">
              <span class="card-total font-bold text-[#1d6a45] tabular-nums">${fmt(total)}</span>
              <span class="card-trays text-[11px] text-gray-600 mr-1 tabular-nums">(${fmt(Math.floor(total / 30))} طبق)</span>
            </div>
          </div>
        </div>
      `;
    }).join('');

    if (window.lucide) lucide.createIcons();
  }

  function handleEggInputChange(e) {
    const input = e.target;
    if (!input.matches('input[data-field]')) return;
    if (!canEdit()) return;
    const barnId = input.getAttribute('data-barn');
    const field = input.getAttribute('data-field');
    const val = num(input.value);

    const entry = getEntry(currentDate, barnId);
    entry[field] = val;
    if (field === 'birds') {
      const barn = state.barns.find(b => b.id === barnId);
      if (barn) barn.defaultBirds = val;
    }
    saveState();

    const c = calcEntry(entry);
    // Sync desktop row
    const tr = document.querySelector(`tr[data-barn-id="${barnId}"]`);
    if (tr) {
      tr.querySelector('.row-total').textContent = fmt(c.total);
      tr.querySelector('.row-trays').textContent = `${fmt(Math.floor(c.total / 30))} طبق`;
      const rs = tr.querySelector('.row-rate');
      rs.textContent = c.birds > 0 ? `${c.rate.toFixed(1)}%` : '—';
      rs.className = `row-rate inline-block px-2.5 py-1 rounded-full text-xs font-bold tabular-nums ${getRateBadgeClasses(c.rate, c.birds)}`;
    }
    // Sync mobile card
    const card = document.querySelector(`div[data-barn-card="${barnId}"]`);
    if (card) {
      card.querySelector('.card-total').textContent = fmt(c.total);
      card.querySelector('.card-trays').textContent = `(${fmt(Math.floor(c.total / 30))} طبق)`;
      const cr = card.querySelector('.card-rate');
      cr.textContent = c.birds > 0 ? `${c.rate.toFixed(1)}%` : '—';
      cr.className = `card-rate inline-block px-2.5 py-0.5 rounded-full text-xs font-bold tabular-nums ${getRateBadgeClasses(c.rate, c.birds)}`;
    }

    // Sync counterpart input value (desktop <-> mobile) if not active
    document.querySelectorAll(`input[data-barn="${barnId}"][data-field="${field}"]`).forEach(other => {
      if (other !== input) other.value = val;
    });

    updateKPIsAndTotals(computeDaySummary(currentDate));
  }

  document.getElementById('dailyTableBody').addEventListener('input', handleEggInputChange);
  document.getElementById('dailyMobileCards').addEventListener('input', handleEggInputChange);

  function handleDeleteBarnClick(e) {
    const btn = e.target.closest('button[data-delete-barn]');
    if (!btn || !canEdit()) return;
    confirmDeleteBarn(btn.getAttribute('data-delete-barn'));
  }
  document.getElementById('dailyTableBody').addEventListener('click', handleDeleteBarnClick);
  document.getElementById('dailyMobileCards').addEventListener('click', handleDeleteBarnClick);

  function confirmDeleteBarn(barnId) {
    const barn = state.barns.find(b => b.id === barnId);
    if (!barn) return;
    openModal({
      title: 'حذف العنبر',
      message: `هل أنت متأكد من حذف "${barn.name}" نهائياً من قائمة العنابر؟`,
      confirmText: 'حذف',
      danger: true,
      onConfirm: () => {
        state.barns = state.barns.filter(b => b.id !== barnId);
        Object.keys(state.records).forEach(d => {
          if (state.records[d]) delete state.records[d][barnId];
        });
        saveState();
        renderActiveView();
        showToast(`تم حذف ${barn.name}`, 'info');
      }
    });
  }

  function renderAnalytics() {
    document.getElementById('analyticsDateTag').textContent = currentDate;
    const summary = computeDaySummary(currentDate);
    updateKPIsAndTotals(summary);

    const labels = summary.rows.map(r => r.barn.name);
    const rates = summary.rows.map(r => Number(r.rate.toFixed(1)));
    const barColors = summary.rows.map(r => {
      if (r.birds <= 0) return '#cbd5e1';
      if (r.rate >= 80) return '#1d6a45';
      if (r.rate >= 60) return '#d9822b';
      return '#dc2626';
    });

    const barCtx = document.getElementById('barChart').getContext('2d');
    if (barChartInstance) barChartInstance.destroy();
    barChartInstance = new Chart(barCtx, {
      type: 'bar',
      data: {
        labels,
        datasets: [{ label: 'نسبة الإنتاج (%)', data: rates, backgroundColor: barColors, borderRadius: 6, maxBarThickness: 48 }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: { y: { beginAtZero: true, suggestedMax: 100, ticks: { callback: v => v + '%' } } },
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: ctx => `نسبة الإنتاج: ${ctx.parsed.y}%` } } }
      }
    });

    const doughCtx = document.getElementById('doughnutChart').getContext('2d');
    if (doughnutChartInstance) doughnutChartInstance.destroy();
    const catData = [summary.totalGood, summary.totalDirty, summary.totalGrade, summary.totalDouble, summary.totalWaste];
    const hasAny = catData.some(v => v > 0);
    doughnutChartInstance = new Chart(doughCtx, {
      type: 'doughnut',
      data: {
        labels: ['صالح', 'متسخ', 'فرز', 'دبل', 'معدم'],
        datasets: [{
          data: hasAny ? catData : [1],
          backgroundColor: hasAny ? ['#1d6a45', '#d9822b', '#0284c7', '#7c3aed', '#dc2626'] : ['#e5e7eb'],
          borderWidth: 2,
          borderColor: '#ffffff'
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '62%',
        plugins: {
          legend: { position: 'bottom', labels: { boxWidth: 12, padding: 12 } },
          tooltip: {
            enabled: hasAny,
            callbacks: {
              label: ctx => {
                const val = ctx.parsed;
                const pct = summary.totalEggs > 0 ? ((val / summary.totalEggs) * 100).toFixed(1) : '0.0';
                return `${ctx.label}: ${fmt(val)} بيضة (${pct}%)`;
              }
            }
          }
        }
      }
    });

    const sorted = [...summary.rows].sort((a, b) => b.rate - a.rate);
    const rBody = document.getElementById('rankingTableBody');
    if (sorted.length === 0) {
      rBody.innerHTML = '<tr><td colspan="7" class="py-8 text-center text-gray-500">لا توجد عنابر لعرض الترتيب.</td></tr>';
      return;
    }
    rBody.innerHTML = sorted.map((r, i) => `
      <tr class="hover:bg-[#faf7f0]/80">
        <td class="py-2.5 px-3 text-center font-bold text-gray-500">${i + 1}</td>
        <td class="py-2.5 px-3 font-bold text-gray-900">${escapeHtml(r.barn.name)}</td>
        <td class="py-2.5 px-3 text-center tabular-nums">${fmt(r.birds)}</td>
        <td class="py-2.5 px-3 text-center font-bold text-[#1d6a45] tabular-nums">${fmt(r.total)}</td>
        <td class="py-2.5 px-3 text-center tabular-nums">${fmt(r.good)}</td>
        <td class="py-2.5 px-3 text-center tabular-nums text-red-600">${fmt(r.waste)} (${r.wastePct.toFixed(1)}%)</td>
        <td class="py-2.5 px-3 text-center">
          <span class="inline-block px-2.5 py-0.5 rounded-full text-xs font-bold tabular-nums ${getRateBadgeClasses(r.rate, r.birds)}">${r.birds > 0 ? r.rate.toFixed(1) + '%' : '—'}</span>
        </td>
      </tr>
    `).join('');
  }

  function renderHistory() {
    const dates = Object.keys(state.records).sort((a, b) => b.localeCompare(a));
    const tbody = document.getElementById('historyTableBody');
    if (dates.length === 0) {
      tbody.innerHTML = '<tr><td colspan="10" class="py-10 text-center text-gray-500">لا يوجد سجل لأيام سابقة حتى الآن.</td></tr>';
      return;
    }
    const editable = canEdit();
    tbody.innerHTML = dates.map(d => {
      const s = computeDaySummary(d);
      return `
        <tr class="hover:bg-[#faf7f0]/80">
          <td class="py-3 px-3 font-bold text-gray-900 tabular-nums">${d}</td>
          <td class="py-3 px-2 text-center tabular-nums">${fmt(s.totalBirds)}</td>
          <td class="py-3 px-2 text-center text-green-800 tabular-nums">${fmt(s.totalGood)}</td>
          <td class="py-3 px-2 text-center text-amber-800 tabular-nums">${fmt(s.totalDirty)}</td>
          <td class="py-3 px-2 text-center text-sky-800 tabular-nums">${fmt(s.totalGrade)}</td>
          <td class="py-3 px-2 text-center text-purple-800 tabular-nums">${fmt(s.totalDouble)}</td>
          <td class="py-3 px-2 text-center text-red-700 tabular-nums">${fmt(s.totalWaste)}</td>
          <td class="py-3 px-3 text-center font-bold text-[#1d6a45] tabular-nums">${fmt(s.totalEggs)}</td>
          <td class="py-3 px-3 text-center">
            <span class="inline-block px-2 py-0.5 rounded-full text-xs font-bold tabular-nums ${getRateBadgeClasses(s.prodRate, s.totalBirds)}">${s.totalBirds > 0 ? s.prodRate.toFixed(1) + '%' : '—'}</span>
          </td>
          <td class="py-3 px-3 text-center">
            <div class="inline-flex items-center gap-1.5">
              <button type="button" data-open-date="${d}" class="text-xs font-semibold bg-emerald-50 hover:bg-emerald-100 text-[#1d6a45] px-2.5 py-1 rounded-lg cursor-pointer">فتح</button>
              <button type="button" ${editable ? '' : 'disabled'} data-delete-date="${d}" class="p-1 text-gray-400 hover:text-red-600 disabled:opacity-30 rounded-lg cursor-pointer" title="حذف سجل اليوم">
                <i data-lucide="trash-2" class="w-4 h-4"></i>
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
    if (window.lucide) lucide.createIcons();
  }

  document.getElementById('historyTableBody').addEventListener('click', (e) => {
    const openBtn = e.target.closest('button[data-open-date]');
    if (openBtn) {
      currentDate = openBtn.getAttribute('data-open-date');
      document.getElementById('datePicker').value = currentDate;
      switchTab('daily');
      return;
    }
    const delBtn = e.target.closest('button[data-delete-date]');
    if (delBtn && canEdit()) {
      const d = delBtn.getAttribute('data-delete-date');
      openModal({
        title: 'حذف سجل يوم',
        message: `هل تريد حذف كل بيانات يوم ${d} من السجل؟`,
        confirmText: 'حذف',
        danger: true,
        onConfirm: () => {
          delete state.records[d];
          saveState();
          renderHistory();
          showToast(`تم حذف سجل يوم ${d}`, 'info');
        }
      });
    }
  });

  function renderManageBarns() {
    document.getElementById('manageBarnCountBadge').textContent = `${state.barns.length} عنبر`;
    const list = document.getElementById('manageBarnsList');
    if (state.barns.length === 0) {
      list.innerHTML = '<div class="py-10 text-center text-gray-500 text-sm">لا توجد عنابر مسجلة حالياً.</div>';
      return;
    }
    const disabledAttr = canEdit() ? '' : 'disabled';
    list.innerHTML = state.barns.map(b => `
      <div class="px-4 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-[#faf7f0]/80">
        <div>
          <p class="font-bold text-gray-900">${escapeHtml(b.name)}</p>
          <p class="text-xs text-gray-500 tabular-nums">عدد الفراخ الافتراضي: ${fmt(b.defaultBirds)} فرخة</p>
        </div>
        <div class="flex items-center gap-2">
          <button type="button" ${disabledAttr} data-edit-barn="${b.id}" class="text-xs font-semibold bg-[#f3ede2] hover:bg-[#e7dfd1] disabled:opacity-40 text-gray-800 px-3 py-1.5 rounded-lg cursor-pointer">تعديل</button>
          <button type="button" ${disabledAttr} data-remove-barn="${b.id}" class="text-xs font-semibold bg-red-50 hover:bg-red-100 disabled:opacity-40 text-red-700 px-3 py-1.5 rounded-lg cursor-pointer">حذف</button>
        </div>
      </div>
    `).join('');
  }

  document.getElementById('manageBarnsList').addEventListener('click', (e) => {
    if (!canEdit()) return;
    const editBtn = e.target.closest('button[data-edit-barn]');
    if (editBtn) {
      const barn = state.barns.find(b => b.id === editBtn.getAttribute('data-edit-barn'));
      if (!barn) return;
      openModal({
        title: 'تعديل بيانات العنبر',
        message: 'قم بتحديث اسم العنبر أو عدد الفراخ الافتراضي.',
        confirmText: 'حفظ التعديل',
        customHtml: `
          <div class="space-y-3">
            <div>
              <label class="block text-xs font-semibold text-gray-700 mb-1">اسم العنبر</label>
              <input id="editBarnNameInput" type="text" value="${escapeHtml(barn.name)}" class="w-full px-3 py-2 border border-[#d6cfc2] rounded-xl text-sm" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-gray-700 mb-1">عدد الفراخ الافتراضي</label>
              <input id="editBarnBirdsInput" type="number" min="0" inputmode="numeric" value="${num(barn.defaultBirds)}" class="w-full px-3 py-2 border border-[#d6cfc2] rounded-xl text-sm" />
            </div>
          </div>
        `,
        onConfirm: () => {
          const newName = document.getElementById('editBarnNameInput').value.trim();
          const newBirds = num(document.getElementById('editBarnBirdsInput').value);
          if (!newName) return false;
          barn.name = newName;
          barn.defaultBirds = newBirds;
          getEntry(currentDate, barn.id).birds = newBirds;
          saveState();
          renderActiveView();
          showToast('تم تحديث بيانات العنبر بنجاح');
        }
      });
      return;
    }
    const remBtn = e.target.closest('button[data-remove-barn]');
    if (remBtn) confirmDeleteBarn(remBtn.getAttribute('data-remove-barn'));
  });

  function addSingleBarn(name, birds) {
    const id = 'b_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
    state.barns.push({ id, name: name.trim(), defaultBirds: num(birds) });
    getEntry(currentDate, id);
    saveState();
    renderActiveView();
    showToast(`تمت إضافة "${name.trim()}"`);
  }

  document.getElementById('addBarnForm').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!canEdit()) return;
    const name = document.getElementById('newBarnName').value.trim();
    const birds = num(document.getElementById('newBarnBirds').value);
    if (!name) return;
    addSingleBarn(name, birds);
    e.target.reset();
  });

  document.getElementById('bulkBarnForm').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!canEdit()) return;
    const prefix = document.getElementById('bulkPrefix').value.trim() || 'عنبر';
    const count = Math.min(100, Math.max(1, num(document.getElementById('bulkCount').value)));
    const birds = num(document.getElementById('bulkBirds').value);
    const startNum = state.barns.length + 1;
    for (let i = 0; i < count; i++) {
      const id = 'b_' + Date.now() + '_' + i + '_' + Math.floor(Math.random() * 1000);
      state.barns.push({ id, name: `${prefix} ${startNum + i}`, defaultBirds: birds });
      getEntry(currentDate, id);
    }
    saveState();
    renderActiveView();
    showToast(`تمت إضافة ${count} عنابر دفعة واحدة`);
  });

  document.getElementById('quickAddBarnBtn').addEventListener('click', () => {
    if (!canEdit()) return;
    const nextNum = state.barns.length + 1;
    openModal({
      title: 'إضافة عنبر جديد',
      message: 'أدخل اسم العنبر وعدد الفراخ فيه.',
      confirmText: 'إضافة',
      customHtml: `
        <div class="space-y-3">
          <div>
            <label class="block text-xs font-semibold text-gray-700 mb-1">اسم العنبر</label>
            <input id="modalBarnName" type="text" value="عنبر ${nextNum}" class="w-full px-3 py-2 border border-[#d6cfc2] rounded-xl text-sm" />
          </div>
          <div>
            <label class="block text-xs font-semibold text-gray-700 mb-1">عدد الفراخ</label>
            <input id="modalBarnBirds" type="number" min="0" inputmode="numeric" value="5000" class="w-full px-3 py-2 border border-[#d6cfc2] rounded-xl text-sm" />
          </div>
        </div>
      `,
      onConfirm: () => {
        const name = document.getElementById('modalBarnName').value.trim();
        const birds = num(document.getElementById('modalBarnBirds').value);
        if (!name) return false;
        addSingleBarn(name, birds);
      }
    });
  });

  document.getElementById('bulkAddOpenBtn').addEventListener('click', () => {
    if (!canEdit()) return;
    openModal({
      title: 'إضافة عدة عنابر دفعة واحدة',
      message: 'حدد عدد العنابر الجديدة وعدد الفراخ الافتراضي لكل عنبر.',
      confirmText: 'إنشاء العنابر',
      customHtml: `
        <div class="space-y-3">
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-gray-700 mb-1">بداية الاسم</label>
              <input id="modalBulkPrefix" type="text" value="عنبر" class="w-full px-3 py-2 border border-[#d6cfc2] rounded-xl text-sm" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-gray-700 mb-1">عدد العنابر</label>
              <input id="modalBulkCount" type="number" min="1" max="100" inputmode="numeric" value="5" class="w-full px-3 py-2 border border-[#d6cfc2] rounded-xl text-sm" />
            </div>
          </div>
          <div>
            <label class="block text-xs font-semibold text-gray-700 mb-1">عدد الفراخ لكل عنبر</label>
            <input id="modalBulkBirds" type="number" min="0" inputmode="numeric" value="5000" class="w-full px-3 py-2 border border-[#d6cfc2] rounded-xl text-sm" />
          </div>
        </div>
      `,
      onConfirm: () => {
        const prefix = document.getElementById('modalBulkPrefix').value.trim() || 'عنبر';
        const count = Math.min(100, Math.max(1, num(document.getElementById('modalBulkCount').value)));
        const birds = num(document.getElementById('modalBulkBirds').value);
        const startNum = state.barns.length + 1;
        for (let i = 0; i < count; i++) {
          const id = 'b_' + Date.now() + '_' + i + '_' + Math.floor(Math.random() * 1000);
          state.barns.push({ id, name: `${prefix} ${startNum + i}`, defaultBirds: birds });
          getEntry(currentDate, id);
        }
        saveState();
        renderActiveView();
        showToast(`تمت إضافة ${count} عنابر بنجاح`);
      }
    });
  });

  document.getElementById('clearDayBtn').addEventListener('click', () => {
    if (!canEdit()) return;
    openModal({
      title: 'تصفير أرقام هذا اليوم',
      message: `سيتم تصفير أرقام البيض لجميع العنابر في يوم ${currentDate} مع الاحتفاظ بعدد الفراخ.`,
      confirmText: 'تصفير الأرقام',
      danger: true,
      onConfirm: () => {
        state.barns.forEach(b => {
          const entry = getEntry(currentDate, b.id);
          entry.good = 0; entry.dirty = 0; entry.grade = 0; entry.double = 0; entry.waste = 0;
        });
        saveState();
        renderDailyTable();
        showToast('تم تصفير أرقام اليوم', 'info');
      }
    });
  });

  // Admin login modal helper (used from Lock screen or Read-only banner)
  function promptAdminLogin() {
    openModal({
      title: 'دخول المالك (المسؤول)',
      message: 'أدخل رمز المالك السري لفتح التحكم أو تجديد الاشتراك.',
      confirmText: 'دخول',
      customHtml: `
        <input id="modalAdminPin" type="password" inputmode="numeric" placeholder="أدخل الرمز السري" class="w-full text-center tracking-widest text-lg font-bold px-3 py-2.5 border border-[#d6cfc2] rounded-xl" />
        <p class="text-[11px] text-gray-500 mt-2 text-center">الرمز الافتراضي للتجربة: 1234</p>
      `,
      onConfirm: () => {
        const entered = document.getElementById('modalAdminPin').value.trim();
        if (entered === state.auth.pin) {
          isAdminUnlocked = true;
          forcePreviewLock = false;
          showToast('تم دخول المالك بنجاح');
          switchTab('admin');
          return true;
        } else {
          showToast('رمز الدخول غير صحيح', 'error');
          return false;
        }
      }
    });
  }

  document.getElementById('lockAdminUnlockBtn').addEventListener('click', promptAdminLogin);
  document.getElementById('bannerUnlockBtn').addEventListener('click', promptAdminLogin);

  document.getElementById('adminPinForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const entered = document.getElementById('adminPinInput').value.trim();
    if (entered === state.auth.pin) {
      isAdminUnlocked = true;
      forcePreviewLock = false;
      document.getElementById('adminPinInput').value = '';
      showToast('تم فتح لوحة تحكم المالك');
      syncAuthAndSubscriptionUI();
      renderActiveView();
    } else {
      showToast('رمز الدخول غير صحيح', 'error');
    }
  });

  document.getElementById('adminLogoutBtn').addEventListener('click', () => {
    isAdminUnlocked = false;
    showToast('تم تسجيل خروج المالك', 'info');
    syncAuthAndSubscriptionUI();
    renderActiveView();
  });

  document.getElementById('saveExpiryBtn').addEventListener('click', () => {
    const val = document.getElementById('subExpiryInput').value;
    if (!val) return;
    state.subscription.expiryDate = val;
    if (val >= todayStr) state.subscription.locked = false;
    saveState();
    syncAuthAndSubscriptionUI();
    showToast('تم تحديث تاريخ انتهاء الاشتراك');
  });

  document.querySelectorAll('button[data-renew-days]').forEach(btn => {
    btn.addEventListener('click', () => {
      const days = Number(btn.getAttribute('data-renew-days'));
      const base = state.subscription.expiryDate > todayStr ? state.subscription.expiryDate : todayStr;
      state.subscription.expiryDate = addDaysStr(base, days);
      state.subscription.locked = false;
      saveState();
      syncAuthAndSubscriptionUI();
      showToast(`تم تجديد الاشتراك +${days} يوم`);
    });
  });

  document.getElementById('toggleLockAppBtn').addEventListener('click', () => {
    state.subscription.locked = !state.subscription.locked;
    saveState();
    syncAuthAndSubscriptionUI();
    showToast(state.subscription.locked ? 'تم قفل التطبيق لعدم السداد' : 'تم فتح التطبيق وتفعيله', state.subscription.locked ? 'info' : 'success');
  });

  document.getElementById('previewLockBtn').addEventListener('click', () => {
    forcePreviewLock = true;
    syncAuthAndSubscriptionUI();
  });

  document.getElementById('readOnlyToggle').addEventListener('change', (e) => {
    state.auth.readOnlyForOthers = e.target.checked;
    saveState();
    syncAuthAndSubscriptionUI();
    showToast(e.target.checked ? 'تم تفعيل وضع المشاهد لغير المالك' : 'تم السماح بالتعديل للجميع', 'info');
  });

  document.getElementById('saveContactBtn').addEventListener('click', () => {
    state.subscription.contactText = document.getElementById('lockContactInput').value.trim();
    saveState();
    syncAuthAndSubscriptionUI();
    showToast('تم حفظ رسالة التواصل');
  });

  document.getElementById('changePinForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const np = document.getElementById('newPinInput').value.trim();
    if (np.length < 4) {
      showToast('الرمز يجب أن يكون 4 أرقام على الأقل', 'error');
      return;
    }
    state.auth.pin = np;
    saveState();
    document.getElementById('newPinInput').value = '';
    showToast('تم تغيير رمز المالك بنجاح');
  });

  // Export CSV
  document.getElementById('exportCsvBtn').addEventListener('click', () => {
    const s = computeDaySummary(currentDate);
    const headers = ['التاريخ', 'العنبر', 'عدد الفراخ', 'صالح', 'متسخ', 'فرز', 'دبل', 'معدم', 'المجموع الكلي', 'الأطباق', 'نسبة الإنتاج (%)'];
    const lines = [headers.join(',')];
    s.rows.forEach(r => {
      lines.push([currentDate, `"${r.barn.name.replace(/"/g, '""')}"`, r.birds, r.good, r.dirty, r.grade, r.double, r.waste, r.total, Math.floor(r.total / 30), r.rate.toFixed(1)].join(','));
    });
    lines.push([currentDate, '"الإجمالي الكلي"', s.totalBirds, s.totalGood, s.totalDirty, s.totalGrade, s.totalDouble, s.totalWaste, s.totalEggs, Math.floor(s.totalEggs / 30), s.prodRate.toFixed(1)].join(','));
    const csvContent = '\uFEFF' + lines.join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `egg-production-${currentDate}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('تم تصدير ملف Excel بنجاح');
  });

  document.getElementById('printBtn').addEventListener('click', () => window.print());

  function switchTab(tab) {
    activeTab = tab;
    document.querySelectorAll('.tab-btn').forEach(btn => {
      const isMatch = btn.getAttribute('data-tab') === tab;
      btn.classList.toggle('active', isMatch);
      btn.classList.toggle('text-gray-700', !isMatch);
      btn.classList.toggle('hover:bg-white/80', !isMatch);
    });
    document.querySelectorAll('.mobile-nav-btn').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-tab') === tab);
    });
    ['daily', 'analytics', 'history', 'barns', 'admin'].forEach(id => {
      document.getElementById(`tab-${id}`).classList.toggle('hidden', id !== tab);
    });
    document.getElementById('kpiSection').classList.toggle('hidden', tab === 'history' || tab === 'barns' || tab === 'admin');
    syncAuthAndSubscriptionUI();
    renderActiveView();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  document.querySelectorAll('.tab-btn, .mobile-nav-btn').forEach(btn => {
    btn.addEventListener('click', () => switchTab(btn.getAttribute('data-tab')));
  });

  function renderActiveView() {
    if (activeTab === 'daily') renderDailyTable();
    else if (activeTab === 'analytics') renderAnalytics();
    else if (activeTab === 'history') renderHistory();
    else if (activeTab === 'barns') renderManageBarns();
    else if (activeTab === 'admin') syncAuthAndSubscriptionUI();
  }

  const datePicker = document.getElementById('datePicker');
  datePicker.value = currentDate;
  datePicker.addEventListener('change', (e) => {
    if (!e.target.value) return;
    currentDate = e.target.value;
    renderActiveView();
  });

  document.getElementById('barnSearchInput').addEventListener('input', (e) => {
    searchQuery = e.target.value;
    renderDailyTable();
  });

  // Init
  syncAuthAndSubscriptionUI();
  renderActiveView();
  if (window.lucide) lucide.createIcons();
})();