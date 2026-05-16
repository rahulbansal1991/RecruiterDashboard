'use strict';

// ── State ───────────────────────────────────────────────────────
let currentYear = null;
let currentWeek = null;
let currentWeekLabel = '';
let performanceData = [];
let kpiData = {};
let allRecruiters = [];
let availableWeeks = [];
let barChartInstance = null;
let pieChartInstance = null;
let editingEntryId = null;
let sortCol = null;
let sortAsc = true;

// ── Init ────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', initApp);

async function initApp() {
  await loadCurrentWeek();
  await Promise.all([loadRecruiters(), loadAvailableWeeks()]);
  await renderAll();
}

// ── Week ────────────────────────────────────────────────────────
async function loadCurrentWeek() {
  const data = await apiFetch('/api/week/current');
  currentYear = data.iso_year;
  currentWeek = data.iso_week;
  currentWeekLabel = data.label;
  document.getElementById('header-week-badge').textContent = data.label;
  document.getElementById('week-select').value = `${data.iso_year}-${data.iso_week}`;
}

async function loadAvailableWeeks() {
  availableWeeks = await apiFetch('/api/weeks/available');
  const sel = document.getElementById('week-select');

  // Build option for current week first
  const currentVal = `${currentYear}-${currentWeek}`;
  let hasCurrentWeek = availableWeeks.some(w => `${w.iso_year}-${w.iso_week}` === currentVal);

  sel.innerHTML = '';

  if (!hasCurrentWeek) {
    const opt = document.createElement('option');
    opt.value = currentVal;
    opt.textContent = currentWeekLabel + ' (current)';
    sel.appendChild(opt);
  }

  for (const w of availableWeeks) {
    const opt = document.createElement('option');
    opt.value = `${w.iso_year}-${w.iso_week}`;
    opt.textContent = w.label + (w.iso_week === currentWeek && w.iso_year === currentYear ? ' (current)' : '');
    sel.appendChild(opt);
  }

  sel.value = `${currentYear}-${currentWeek}`;
}

function onWeekChange() {
  const sel = document.getElementById('week-select');
  const [y, w] = sel.value.split('-').map(Number);
  currentYear = y;
  currentWeek = w;
  renderAll();
}

function goToCurrentWeek() {
  const today = new Date();
  // Reset to actual current week via API
  apiFetch('/api/week/current').then(data => {
    currentYear = data.iso_year;
    currentWeek = data.iso_week;
    currentWeekLabel = data.label;
    document.getElementById('header-week-badge').textContent = data.label;
    document.getElementById('week-select').value = `${data.iso_year}-${data.iso_week}`;
    renderAll();
  });
}

// ── Data ────────────────────────────────────────────────────────
async function loadRecruiters() {
  allRecruiters = await apiFetch('/api/recruiters');
}

async function renderAll() {
  const [perf, kpis] = await Promise.all([
    apiFetch(`/api/performance?iso_year=${currentYear}&iso_week=${currentWeek}`),
    apiFetch(`/api/kpis?iso_year=${currentYear}&iso_week=${currentWeek}`),
  ]);
  performanceData = perf;
  kpiData = kpis;

  renderKPICards();
  renderTable();
  renderBarChart();
  renderPieChart();
  renderProgressBars();
}

// ── KPI Cards ────────────────────────────────────────────────────
function renderKPICards() {
  setText('kpi-recruiters', kpiData.total_recruiters || 0);
  setText('kpi-target', kpiData.total_target || 0);
  setText('kpi-achieved', kpiData.total_achieved || 0);
  setText('kpi-pending', kpiData.total_pending || 0);
  setText('kpi-best', kpiData.best_performer ? kpiData.best_performer.recruiter_name : '—');
  setText('kpi-best-pct',
    kpiData.best_performer ? kpiData.best_performer.achievement_pct + '%' : ''
  );
  setText('kpi-avg', (kpiData.avg_achievement_pct || 0) + '%');
}

// ── Table ────────────────────────────────────────────────────────
function renderTable() {
  const tbody = document.getElementById('perf-tbody');
  tbody.innerHTML = '';

  let rows = [...performanceData];

  if (sortCol) {
    rows.sort((a, b) => {
      let va = a[sortCol], vb = b[sortCol];
      if (typeof va === 'string') va = va.toLowerCase();
      if (typeof vb === 'string') vb = vb.toLowerCase();
      if (va < vb) return sortAsc ? -1 : 1;
      if (va > vb) return sortAsc ? 1 : -1;
      return 0;
    });
  }

  if (rows.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="8">
          <div class="empty-state">
            <i class="fas fa-chart-bar"></i>
            <p>No data for this week yet</p>
            <small>Click "Add Entry" to add recruiter performance data</small>
          </div>
        </td>
      </tr>`;
    return;
  }

  const weekInfo = availableWeeks.find(w => w.iso_year === currentYear && w.iso_week === currentWeek);
  const weekLabel = weekInfo ? weekInfo.label : `Week ${currentWeek}`;

  for (const r of rows) {
    const tier = r.color_tier;
    const fillPct = Math.min(r.achievement_pct, 100);
    const tr = document.createElement('tr');
    tr.className = `tier-${tier}`;
    tr.innerHTML = `
      <td class="recruiter-cell">${escHtml(r.recruiter_name)}</td>
      <td>${escHtml(weekLabel)}</td>
      <td>${r.weekly_target}</td>
      <td>${r.achieved}</td>
      <td>${r.pending}</td>
      <td>${r.female_profiles_shared ?? 0}</td>
      <td><span class="pct-badge tier-${tier}">${r.achievement_pct}%</span></td>
      <td class="bar-col">
        <div class="mini-bar-bg">
          <div class="mini-bar-fill fill-${tier}" style="width:${fillPct}%"></div>
        </div>
      </td>
      <td>
        <div class="action-btns">
          <button class="btn btn-ghost btn-sm" title="Edit" onclick="openEditModal(${r.id})">
            <i class="fas fa-pencil"></i>
          </button>
          <button class="btn btn-ghost btn-sm" title="Delete" style="color:var(--red)"
            onclick="openDeleteConfirm(${r.id}, '${escJs(r.recruiter_name)}')">
            <i class="fas fa-trash"></i>
          </button>
        </div>
      </td>`;
    tbody.appendChild(tr);
  }
}

function sortTable(col) {
  if (sortCol === col) {
    sortAsc = !sortAsc;
  } else {
    sortCol = col;
    sortAsc = true;
  }
  renderTable();
}

// ── Charts ───────────────────────────────────────────────────────
function renderBarChart() {
  const ctx = document.getElementById('barChart').getContext('2d');
  if (barChartInstance) { barChartInstance.destroy(); }

  const names   = performanceData.map(r => r.recruiter_name);
  const targets  = performanceData.map(r => r.weekly_target);
  const achieved = performanceData.map(r => r.achieved);

  barChartInstance = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: names,
      datasets: [
        {
          label: 'Target',
          data: targets,
          backgroundColor: 'rgba(37,99,235,.2)',
          borderColor: 'rgba(37,99,235,.8)',
          borderWidth: 2,
          borderRadius: 6,
        },
        {
          label: 'Achieved',
          data: achieved,
          backgroundColor: achieved.map((a, i) => {
            const pct = targets[i] > 0 ? (a / targets[i]) * 100 : 0;
            return pct >= 100 ? 'rgba(22,163,74,.75)' : pct >= 75 ? 'rgba(202,138,4,.75)' : 'rgba(220,38,38,.75)';
          }),
          borderColor: achieved.map((a, i) => {
            const pct = targets[i] > 0 ? (a / targets[i]) * 100 : 0;
            return pct >= 100 ? '#16a34a' : pct >= 75 ? '#ca8a04' : '#dc2626';
          }),
          borderWidth: 2,
          borderRadius: 6,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: 'top' },
        tooltip: {
          callbacks: {
            afterLabel: (ctx) => {
              if (ctx.datasetIndex === 1) {
                const i = ctx.dataIndex;
                const pct = targets[i] > 0 ? Math.round(achieved[i] * 100 / targets[i] * 10) / 10 : 0;
                return `Achievement: ${pct}%`;
              }
              return '';
            }
          }
        }
      },
      scales: {
        y: { beginAtZero: true, grid: { color: '#f1f5f9' } },
        x: { grid: { display: false } },
      },
    },
  });
}

function renderPieChart() {
  const ctx = document.getElementById('pieChart').getContext('2d');
  if (pieChartInstance) { pieChartInstance.destroy(); }

  const achieved = kpiData.total_achieved || 0;
  const pending  = kpiData.total_pending  || 0;

  pieChartInstance = new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels: ['Achieved', 'Pending'],
      datasets: [{
        data: achieved + pending === 0 ? [1, 0] : [achieved, pending],
        backgroundColor: ['rgba(22,163,74,.8)', 'rgba(220,38,38,.75)'],
        borderColor: ['#16a34a', '#dc2626'],
        borderWidth: 2,
        hoverOffset: 6,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '65%',
      plugins: {
        legend: { position: 'bottom' },
        tooltip: {
          callbacks: {
            label: (ctx) => {
              const total = achieved + pending;
              const pct = total > 0 ? Math.round(ctx.parsed / total * 100) : 0;
              return ` ${ctx.label}: ${ctx.parsed} (${pct}%)`;
            }
          }
        }
      },
    },
    plugins: [{
      id: 'centerLabel',
      afterDraw(chart) {
        const { ctx: c, chartArea: { left, top, right, bottom } } = chart;
        const cx = (left + right) / 2;
        const cy = (top + bottom) / 2;
        c.save();
        c.font = 'bold 20px Inter, sans-serif';
        c.fillStyle = '#1e293b';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(`${achieved}`, cx, cy - 10);
        c.font = '11px Inter, sans-serif';
        c.fillStyle = '#64748b';
        c.fillText('achieved', cx, cy + 10);
        c.restore();
      }
    }],
  });
}

function renderProgressBars() {
  const container = document.getElementById('progress-list');
  container.innerHTML = '';
  if (performanceData.length === 0) {
    container.innerHTML = '<p style="color:var(--text-light);font-size:13px;text-align:center;padding:20px 0">No data</p>';
    return;
  }
  for (const r of performanceData) {
    const fillPct = Math.min(r.achievement_pct, 100);
    const div = document.createElement('div');
    div.className = 'progress-item';
    div.innerHTML = `
      <div class="progress-meta">
        <span class="progress-name">${escHtml(r.recruiter_name)}</span>
        <span class="progress-pct tier-${r.color_tier}">${r.achievement_pct}%</span>
      </div>
      <div class="progress-bar-bg">
        <div class="progress-bar-fill fill-${r.color_tier}" style="width:${fillPct}%"></div>
      </div>`;
    container.appendChild(div);
  }
}

// ── Add Entry Modal ──────────────────────────────────────────────
function openAddModal() {
  editingEntryId = null;
  document.getElementById('modal-title').textContent = 'Add Entry';
  document.getElementById('perf-form').reset();

  // Populate recruiter dropdown
  const sel = document.getElementById('f-recruiter');
  sel.innerHTML = '<option value="">— Select Recruiter —</option>';
  sel.disabled = false;
  for (const r of allRecruiters) {
    const opt = document.createElement('option');
    opt.value = r.id;
    opt.textContent = r.name;
    sel.appendChild(opt);
  }

  // Populate week dropdown
  populateWeekDropdown();
  document.getElementById('f-week').disabled = false;

  document.getElementById('f-target').value = '';
  document.getElementById('f-achieved').value = '0';
  document.getElementById('f-female-profiles').value = '0';
  updatePreview();
  document.getElementById('perf-modal').classList.remove('hidden');
  document.getElementById('f-recruiter').focus();
}

function openEditModal(entryId) {
  const entry = performanceData.find(r => r.id === entryId);
  if (!entry) return;
  editingEntryId = entryId;
  document.getElementById('modal-title').textContent = 'Edit Entry';

  const sel = document.getElementById('f-recruiter');
  sel.innerHTML = `<option value="${entry.recruiter_id}">${escHtml(entry.recruiter_name)}</option>`;
  sel.disabled = true;

  const weekSel = document.getElementById('f-week');
  weekSel.innerHTML = `<option value="${entry.iso_year}-${entry.iso_week}">Week ${entry.iso_week}</option>`;
  weekSel.disabled = true;

  document.getElementById('f-target').value = entry.weekly_target;
  document.getElementById('f-achieved').value = entry.achieved;
  document.getElementById('f-female-profiles').value = entry.female_profiles_shared ?? 0;
  updatePreview();
  document.getElementById('perf-modal').classList.remove('hidden');
  document.getElementById('f-target').focus();
}

function closeModal(id) {
  document.getElementById(id || 'perf-modal').classList.add('hidden');
}

function populateWeekDropdown() {
  const sel = document.getElementById('f-week');
  sel.innerHTML = '';

  const currentVal = `${currentYear}-${currentWeek}`;
  const hasCurrentInList = availableWeeks.some(w => `${w.iso_year}-${w.iso_week}` === currentVal);

  if (!hasCurrentInList) {
    const opt = document.createElement('option');
    opt.value = currentVal;
    opt.textContent = currentWeekLabel + ' (current)';
    sel.appendChild(opt);
  }

  for (const w of availableWeeks) {
    const opt = document.createElement('option');
    opt.value = `${w.iso_year}-${w.iso_week}`;
    opt.textContent = w.label;
    sel.appendChild(opt);
  }

  sel.value = `${currentYear}-${currentWeek}`;
}

function updatePreview() {
  const target = parseInt(document.getElementById('f-target').value) || 0;
  const achieved = parseInt(document.getElementById('f-achieved').value) || 0;
  const pending = Math.max(0, target - achieved);
  const pct = target > 0 ? Math.round(achieved * 100 / target * 10) / 10 : 0;
  const tier = pct >= 100 ? 'green' : pct >= 75 ? 'yellow' : 'red';

  setText('prev-pending', pending);
  setText('prev-pct', pct + '%');

  const pctEl = document.getElementById('prev-pct');
  pctEl.className = `preview-value tier-${tier}`;
  pctEl.style.color = `var(--${tier})`;

  const bar = document.getElementById('prev-bar');
  bar.style.width = Math.min(pct, 100) + '%';
  bar.className = `progress-bar-fill fill-${tier}`;

  const submitBtn = document.getElementById('modal-submit');
  submitBtn.disabled = (target < 1);
}

async function submitPerformanceForm(e) {
  e.preventDefault();
  const recruiterEl = document.getElementById('f-recruiter');
  const weekEl = document.getElementById('f-week');
  const target = parseInt(document.getElementById('f-target').value);
  const achieved = parseInt(document.getElementById('f-achieved').value);
  const femaleProfiles = parseInt(document.getElementById('f-female-profiles').value) || 0;

  if (!editingEntryId && !recruiterEl.value) {
    showToast('Please select a recruiter', 'error');
    return;
  }
  if (isNaN(target) || target < 1) {
    showToast('Target must be at least 1', 'error');
    return;
  }

  try {
    if (editingEntryId) {
      await apiFetch(`/api/performance/${editingEntryId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ weekly_target: target, achieved, female_profiles_shared: femaleProfiles }),
      });
      showToast('Entry updated', 'success');
    } else {
      const [yr, wk] = weekEl.value.split('-').map(Number);
      await apiFetch('/api/performance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recruiter_id: parseInt(recruiterEl.value),
          iso_year: yr,
          iso_week: wk,
          weekly_target: target,
          achieved,
          female_profiles_shared: femaleProfiles,
        }),
      });
      showToast('Entry added', 'success');
    }
    closeModal('perf-modal');
    await loadAvailableWeeks();
    await renderAll();
  } catch (err) {
    // apiFetch already shows a toast
  }
}

// ── Delete Entry ─────────────────────────────────────────────────
let deletingEntryId = null;

function openDeleteConfirm(entryId, name) {
  deletingEntryId = entryId;
  setText('delete-name', name);
  document.getElementById('delete-modal').classList.remove('hidden');
}

async function confirmDeleteEntry() {
  if (!deletingEntryId) return;
  try {
    await apiFetch(`/api/performance/${deletingEntryId}`, { method: 'DELETE' });
    showToast('Entry deleted', 'success');
    closeModal('delete-modal');
    await renderAll();
  } catch (err) {}
}

// ── Manage Recruiters Modal ──────────────────────────────────────
function openAddRecruiterModal() {
  renderRecruiterList();
  document.getElementById('f-recruiter-name').value = '';
  document.getElementById('recruiter-modal').classList.remove('hidden');
  document.getElementById('f-recruiter-name').focus();
}

function renderRecruiterList() {
  const container = document.getElementById('recruiter-list-items');
  if (!container) return;
  container.innerHTML = '';
  if (allRecruiters.length === 0) {
    container.innerHTML = '<p style="color:var(--text-light);font-size:13px;text-align:center;padding:12px 0">No recruiters yet.</p>';
    return;
  }
  for (const r of allRecruiters) {
    const div = document.createElement('div');
    div.className = 'recruiter-list-item';
    div.innerHTML = `
      <span class="recruiter-list-name">${escHtml(r.name)}</span>
      <button class="btn btn-ghost btn-sm" title="Delete recruiter" style="color:var(--red)"
        onclick="deleteRecruiter(${r.id}, '${escJs(r.name)}')">
        <i class="fas fa-trash"></i>
      </button>`;
    container.appendChild(div);
  }
}

async function deleteRecruiter(id, name) {
  if (!confirm(`Delete "${name}" and all their performance data?\n\nThis cannot be undone.`)) return;
  try {
    await apiFetch(`/api/recruiters/${id}`, { method: 'DELETE' });
    showToast(`"${name}" deleted`, 'success');
    await loadRecruiters();
    renderRecruiterList();
    await renderAll();
  } catch (err) {}
}

async function submitRecruiterForm(e) {
  e.preventDefault();
  const name = document.getElementById('f-recruiter-name').value.trim();
  if (!name) { showToast('Please enter a name', 'error'); return; }
  try {
    await apiFetch('/api/recruiters', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    });
    showToast(`Recruiter "${name}" added`, 'success');
    document.getElementById('f-recruiter-name').value = '';
    await loadRecruiters();
    renderRecruiterList();
  } catch (err) {}
}

// ── Export ───────────────────────────────────────────────────────
function exportCSV() {
  window.location.href = `/api/export/csv?iso_year=${currentYear}&iso_week=${currentWeek}`;
}

function exportExcel() {
  window.location.href = `/api/export/excel?iso_year=${currentYear}&iso_week=${currentWeek}`;
}

// ── Utilities ────────────────────────────────────────────────────
async function apiFetch(url, options) {
  const res = await fetch(url, options);
  const ct = res.headers.get('content-type') || '';
  if (!res.ok) {
    let msg = `Error ${res.status}`;
    if (ct.includes('application/json')) {
      const err = await res.json();
      msg = err.error || msg;
    }
    showToast(msg, 'error');
    throw new Error(msg);
  }
  if (ct.includes('application/json')) return res.json();
  return res.text();
}

function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  const icon = type === 'success' ? 'fa-check-circle' : type === 'error' ? 'fa-exclamation-circle' : 'fa-info-circle';
  toast.innerHTML = `<i class="fas ${icon}"></i> ${escHtml(message)}`;
  container.appendChild(toast);
  setTimeout(() => toast.remove(), 3500);
}

function setText(id, val) {
  const el = document.getElementById(id);
  if (el) el.textContent = val;
}

function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escJs(str) {
  return String(str).replace(/'/g, "\\'");
}
