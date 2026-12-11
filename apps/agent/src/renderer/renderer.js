const loginView = document.getElementById('loginView');
const policyView = document.getElementById('policyView');
const permissionView = document.getElementById('permissionView');
const mainView = document.getElementById('mainView');
const indicator = document.getElementById('indicator');
const loginError = document.getElementById('loginError');
const hello = document.getElementById('hello');
const taskList = document.getElementById('taskList');
const taskStatus = document.getElementById('taskStatus');
const taskProject = document.getElementById('taskProject');
const activityStats = document.getElementById('activityStats');
const activitySessions = document.getElementById('activitySessions');
const activityDate = document.getElementById('activityDate');
const permissionMessage = document.getElementById('permissionMessage');

let tasks = [];
let tickTimer = null;
let permissionPoll = null;

function show(view) {
  [loginView, policyView, permissionView, mainView].forEach((el) => el.classList.add('hidden'));
  view.classList.remove('hidden');
}

function setMonitoring(on) {
  indicator.textContent = on ? 'Monitoring on' : 'Monitoring off';
  indicator.className = `indicator ${on ? 'on' : 'off'}`;
}

function stopPermissionPoll() {
  if (permissionPoll) {
    clearInterval(permissionPoll);
    permissionPoll = null;
  }
}

function todayLocal() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate(),
  ).padStart(2, '0')}`;
}

function formatHms(totalSec) {
  const sec = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function activeSession(task) {
  return (task.workSessions || []).find((s) => s.isActive) || null;
}

function liveElapsedSec(task, nowMs) {
  const active = activeSession(task);
  const completedSec = Math.round((task.actualHours || 0) * 3600);
  if (!active) return completedSec;
  const base = active.durationSec || 0;
  const running = Math.max(0, Math.floor((nowMs - new Date(active.startedAt).getTime()) / 1000));
  return completedSec + base + running;
}

function switchTab(name) {
  document.querySelectorAll('.tab').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === name);
  });
  document.querySelectorAll('.tab-panel').forEach((panel) => panel.classList.add('hidden'));
  document.getElementById(`tab-${name}`).classList.remove('hidden');
  if (name === 'tasks') void loadTasks();
  if (name === 'activity') void loadActivity();
}

function renderTasks() {
  const now = Date.now();
  if (!tasks.length) {
    taskList.innerHTML = '<div class="muted">No tasks yet. Create one above.</div>';
    return;
  }
  taskList.innerHTML = tasks
    .map((t) => {
      const running = activeSession(t);
      const elapsed = formatHms(liveElapsedSec(t, now));
      return `
        <div class="task-card ${running ? 'running' : ''}" data-id="${t.id}">
          <div>
            <h4>${escapeHtml(t.title)}</h4>
            <div class="task-meta">
              ${escapeHtml(t.project?.name || 'No project')} · ${escapeHtml(t.status)} ·
              ${running ? 'Running' : 'Stopped'}
            </div>
            <div class="timer">${elapsed}</div>
          </div>
          <div class="task-actions">
            <button data-action="start" ${running ? 'disabled' : ''}>Start</button>
            <button class="ghost" data-action="stop" ${running ? '' : 'disabled'}>Stop</button>
          </div>
        </div>`;
    })
    .join('');
}

function escapeHtml(value) {
  return String(value || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

async function loadProjects() {
  const projects = await window.pmsAgent.listProjects();
  taskProject.innerHTML =
    '<option value="">Select project</option>' +
    projects
      .map((p) => `<option value="${p.id}">${escapeHtml(p.name)}</option>`)
      .join('');
}

async function loadTasks() {
  try {
    tasks = await window.pmsAgent.listTasks();
    renderTasks();
    taskStatus.textContent = `${tasks.length} task(s)`;
    const hasRunning = tasks.some((t) => Boolean(activeSession(t)));
    if (tickTimer) clearInterval(tickTimer);
    tickTimer = hasRunning ? setInterval(renderTasks, 1000) : null;
  } catch (e) {
    taskStatus.textContent = e.message || 'Failed to load tasks';
  }
}

async function loadActivity() {
  try {
    const date = activityDate.value || todayLocal();
    const data = await window.pmsAgent.activity(date);
    activityStats.innerHTML = `
      <div class="stat"><div class="label">Tracked</div><div class="value">${formatHms(
        data.trackedSeconds || 0,
      )}</div></div>
      <div class="stat"><div class="label">Active</div><div class="value">${formatHms(
        data.activeSeconds || 0,
      )}</div></div>
      <div class="stat"><div class="label">Idle</div><div class="value">${formatHms(
        data.idleSeconds || 0,
      )}</div></div>
      <div class="stat"><div class="label">Activity %</div><div class="value">${
        data.activityPercent ?? 0
      }%</div></div>`;
    if (!data.sessions?.length) {
      activitySessions.textContent = 'No work sessions for this date.';
    } else {
      activitySessions.innerHTML = data.sessions
        .map(
          (s) =>
            `<div>• ${escapeHtml(s.taskTitle || 'Untitled')} — ${formatHms(
              s.durationSec || 0,
            )}${s.isActive ? ' (active)' : ''}</div>`,
        )
        .join('');
    }
  } catch (e) {
    activityStats.innerHTML = '';
    activitySessions.textContent = e.message || 'Failed to load activity';
  }
}

async function showPermissionGate(message) {
  stopPermissionPoll();
  setMonitoring(false);
  permissionMessage.textContent =
    message ||
    'Screenshot permission required before opening the employee dashboard.';
  show(permissionView);
  permissionPoll = setInterval(() => {
    void checkPermissionAndContinue(false);
  }, 2500);
}

async function enterApp(userFullName) {
  stopPermissionPoll();
  hello.textContent = `Hello, ${userFullName || 'employee'}`;
  show(mainView);
  setMonitoring(true);
  activityDate.value = todayLocal();
  switchTab('tasks');
  await loadProjects().catch(() => undefined);
  await loadTasks();
}

async function checkPermissionAndContinue(openSettingsIfMissing) {
  const perm = await window.pmsAgent.getCapturePermission();
  permissionMessage.textContent = perm.message;
  if (perm.granted) {
    const state = await window.pmsAgent.getState();
    await enterApp(state.userFullName);
    return true;
  }
  if (openSettingsIfMissing) {
    await window.pmsAgent.openScreenPermission();
  }
  return false;
}

async function continueAfterAuth(userFullName, config) {
  hello.textContent = `Hello, ${userFullName || 'employee'}`;
  if (config && !config.policy.accepted) {
    stopPermissionPoll();
    show(policyView);
    setMonitoring(false);
    return;
  }
  const perm = await window.pmsAgent.getCapturePermission();
  if (!perm.granted) {
    await showPermissionGate(perm.message);
    return;
  }
  await enterApp(userFullName);
}

async function refresh() {
  const state = await window.pmsAgent.getState();
  if (!state.enrolled) {
    stopPermissionPoll();
    show(loginView);
    setMonitoring(false);
    return;
  }
  await continueAfterAuth(state.userFullName, state.config);
}

document.querySelectorAll('.tab').forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

document.getElementById('loginBtn').addEventListener('click', async () => {
  loginError.textContent = '';
  try {
    const result = await window.pmsAgent.login({
      email: document.getElementById('email').value,
      password: document.getElementById('password').value,
    });
    await continueAfterAuth(result.userFullName, result.config);
  } catch (e) {
    loginError.textContent = e.message || 'Login failed';
  }
});

document.getElementById('acceptBtn').addEventListener('click', async () => {
  await window.pmsAgent.acceptPolicy();
  const state = await window.pmsAgent.getState();
  await continueAfterAuth(state.userFullName, state.config);
});

document.getElementById('permOpenBtn').addEventListener('click', async () => {
  await window.pmsAgent.openScreenPermission();
});

document.getElementById('permCheckBtn').addEventListener('click', async () => {
  permissionMessage.textContent = 'Checking permission…';
  const ok = await checkPermissionAndContinue(false);
  if (!ok) permissionMessage.textContent = (await window.pmsAgent.getCapturePermission()).message;
});

document.getElementById('permLogoutBtn').addEventListener('click', async () => {
  stopPermissionPoll();
  if (tickTimer) clearInterval(tickTimer);
  await window.pmsAgent.logout();
  show(loginView);
  setMonitoring(false);
});

document.getElementById('taskForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  taskStatus.textContent = 'Creating…';
  try {
    await window.pmsAgent.createTask({
      title: document.getElementById('taskTitle').value.trim(),
      description: document.getElementById('taskDesc').value.trim(),
      projectId: document.getElementById('taskProject').value || undefined,
    });
    document.getElementById('taskTitle').value = '';
    document.getElementById('taskDesc').value = '';
    await loadTasks();
    taskStatus.textContent = 'Task created';
  } catch (err) {
    taskStatus.textContent = err.message || 'Create failed';
  }
});

taskList.addEventListener('click', async (e) => {
  const btn = e.target.closest('button[data-action]');
  if (!btn) return;
  const card = btn.closest('.task-card');
  const id = card?.dataset.id;
  if (!id) return;
  try {
    if (btn.dataset.action === 'start') await window.pmsAgent.startTimer(id);
    if (btn.dataset.action === 'stop') await window.pmsAgent.stopTimer(id);
    await loadTasks();
  } catch (err) {
    taskStatus.textContent = err.message || 'Timer action failed';
  }
});

document.getElementById('activityRefresh').addEventListener('click', () => void loadActivity());

document.getElementById('pauseBtn').addEventListener('click', async () => {
  await window.pmsAgent.pause('authorized-break');
  setMonitoring(false);
  indicator.textContent = 'Paused';
});

document.getElementById('resumeBtn').addEventListener('click', async () => {
  try {
    await window.pmsAgent.resume();
  } catch {
    /* ignore no-active-pause */
  }
  setMonitoring(true);
});

document.getElementById('captureBtn').addEventListener('click', async () => {
  const status = document.getElementById('captureStatus');
  status.textContent = 'Capturing real desktop…';
  try {
    const result = await window.pmsAgent.captureNow();
    status.textContent = result.ok
      ? `Desktop screenshot saved (${Math.round((result.sizeBytes || 0) / 1024)} KB)`
      : `Capture failed: ${result.reason || 'unknown'}`;
  } catch (e) {
    status.textContent = e.message || 'Capture failed';
  }
});

document.getElementById('permBtn').addEventListener('click', async () => {
  await window.pmsAgent.openScreenPermission();
});

document.getElementById('logoutBtn').addEventListener('click', async () => {
  stopPermissionPoll();
  if (tickTimer) clearInterval(tickTimer);
  await window.pmsAgent.logout();
  show(loginView);
  setMonitoring(false);
});

window.pmsAgent.onStatus(() => {
  void refresh();
});

void refresh();
