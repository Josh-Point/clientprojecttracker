(function () {
  'use strict';

  const core = window.PoINTTrackerCore;
  const $ = id => document.getElementById(id);
  const state = { snapshot: null };

  const elements = {
    accessForm: $('accessForm'),
    jobCode: $('jobCode'),
    password: $('projectPassword'),
    togglePassword: $('togglePassword'),
    button: $('viewProjectButton'),
    error: $('formError'),
    loginView: $('loginView'),
    projectView: $('projectView'),
    back: $('backButton'),
    footerBack: $('footerBackButton')
  };

  function setBusy(isBusy) {
    elements.button.disabled = isBusy;
    elements.button.querySelector('span').textContent = isBusy ? 'Opening project…' : 'View project';
    elements.jobCode.disabled = isBusy;
    elements.password.disabled = isBusy;
  }

  function showError(message) {
    elements.error.textContent = message;
    elements.error.hidden = false;
    notifyHeight();
  }

  function clearError() {
    elements.error.textContent = '';
    elements.error.hidden = true;
  }

  function formatDate(dateString, options) {
    const date = new Date(`${dateString}T00:00:00`);
    return new Intl.DateTimeFormat('en-AU', options || { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
  }

  function formatPublished(value) {
    const date = new Date(value);
    return new Intl.DateTimeFormat('en-AU', {
      day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit'
    }).format(date);
  }

  function text(id, value) {
    $(id).textContent = value || '';
  }

  function renderMilestones(summary) {
    const rows = $('milestoneRows');
    rows.replaceChildren();
    let nextAssigned = false;

    summary.sorted.forEach(milestone => {
      const status = milestone.complete ? 'complete' : (!nextAssigned ? 'next' : 'scheduled');
      if (status === 'next') nextAssigned = true;

      const row = document.createElement('tr');
      if (milestone.complete) row.className = 'is-complete';

      const nameCell = document.createElement('td');
      const name = document.createElement('strong');
      name.textContent = milestone.name;
      nameCell.append(name);

      const dateCell = document.createElement('td');
      const date = document.createElement('time');
      date.dateTime = milestone.date;
      date.textContent = formatDate(milestone.date);
      dateCell.append(date);

      const statusCell = document.createElement('td');
      const badge = document.createElement('span');
      badge.className = `milestone-badge ${status}`;
      badge.textContent = status === 'complete' ? 'Complete' : status === 'next' ? 'Next' : 'Scheduled';
      statusCell.append(badge);

      row.append(nameCell, dateCell, statusCell);
      rows.append(row);
    });
  }

  function renderProject(snapshot) {
    state.snapshot = snapshot;
    const summary = core.programmeSummary(snapshot.milestones);
    const status = snapshot.projectStatus || 'Active';

    text('jobCodeDisplay', snapshot.jobCode);
    text('projectName', snapshot.projectName);
    text('projectMeta', snapshot.clientName || 'Client programme');
    text('projectStatusBadge', status === 'Complete' ? 'Project complete' : status === 'On Hold' ? 'Programme on hold' : 'Active project');
    $('projectStatusBadge').className = `status-badge ${status.toLowerCase().replace(/\s+/g, '-')}`;

    text('completionCount', `${summary.completed} of ${summary.total} complete`);
    text('progressPercent', `${summary.percent}%`);
    $('progressBar').style.width = `${summary.percent}%`;
    $('progressBar').parentElement.setAttribute('aria-label', `${summary.percent} percent complete`);

    if (summary.next) {
      text('nextMilestoneName', summary.next.name);
      text('nextMilestoneDate', formatDate(summary.next.date, { day: 'numeric', month: 'long', year: 'numeric' }));
    } else {
      text('nextMilestoneName', 'Programme complete');
      text('nextMilestoneDate', 'All published milestones are complete');
    }

    text('lastUpdated', `Last updated ${formatPublished(snapshot.lastPublishedAt)}`);
    text('projectSummary', snapshot.summary || 'Programme dates reflect the latest accepted project schedule.');
    renderMilestones(summary);

    elements.loginView.hidden = true;
    elements.projectView.hidden = false;
    document.title = `${snapshot.jobCode} · ${snapshot.projectName} · PoINT`;
    window.scrollTo({ top: 0, behavior: 'instant' });
    $('projectName').focus({ preventScroll: true });
    notifyHeight();
  }

  async function loadProject(jobCode, password) {
    const normalizedCode = core.normalizeJobCode(jobCode);
    if (!normalizedCode || !password) throw new Error('Enter both your job code and project password.');

    const fileName = await core.deriveDataFileName(normalizedCode, password);
    let response;
    try {
      response = await fetch(`./data/${fileName}`, { cache: 'no-store', credentials: 'same-origin' });
    } catch (_error) {
      throw new Error('The tracker could not connect. Check your internet connection and try again.');
    }

    if (!response.ok) throw new Error('We could not find a project with those access details. Check both entries and try again.');

    let snapshot;
    try {
      snapshot = await response.json();
    } catch (_error) {
      throw new Error('This project update could not be opened. Please contact your PoINT project representative.');
    }

    const validation = core.validateSnapshot(snapshot, normalizedCode);
    if (!validation.valid) {
      console.error('Invalid client snapshot:', validation.errors);
      throw new Error('This project update is temporarily unavailable. Please contact your PoINT project representative.');
    }
    renderProject(snapshot);
  }

  function exitProject() {
    state.snapshot = null;
    elements.projectView.hidden = true;
    elements.loginView.hidden = false;
    elements.accessForm.reset();
    elements.password.type = 'password';
    elements.togglePassword.textContent = 'Show';
    elements.togglePassword.setAttribute('aria-pressed', 'false');
    elements.togglePassword.setAttribute('aria-label', 'Show password');
    clearError();
    document.title = 'PoINT Project Tracker';
    window.scrollTo({ top: 0, behavior: 'instant' });
    elements.jobCode.focus();
    notifyHeight();
  }

  function notifyHeight() {
    if (window.parent === window) return;
    window.requestAnimationFrame(() => {
      const height = Math.ceil(document.documentElement.scrollHeight);
      window.parent.postMessage({ type: 'point-tracker:resize', height }, '*');
    });
  }

  elements.accessForm.addEventListener('submit', async event => {
    event.preventDefault();
    clearError();
    setBusy(true);
    try {
      await loadProject(elements.jobCode.value, elements.password.value);
    } catch (error) {
      showError(error.message || 'The project could not be opened.');
    } finally {
      setBusy(false);
    }
  });

  elements.togglePassword.addEventListener('click', () => {
    const show = elements.password.type === 'password';
    elements.password.type = show ? 'text' : 'password';
    elements.togglePassword.textContent = show ? 'Hide' : 'Show';
    elements.togglePassword.setAttribute('aria-pressed', String(show));
    elements.togglePassword.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    elements.password.focus();
  });

  elements.back.addEventListener('click', exitProject);
  elements.footerBack.addEventListener('click', exitProject);

  if ('ResizeObserver' in window) new ResizeObserver(notifyHeight).observe(document.body);
  window.addEventListener('load', notifyHeight);
})();
