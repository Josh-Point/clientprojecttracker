(function () {
  'use strict';

  const core = window.PoINTTrackerCore;
  const $ = id => document.getElementById(id);
  const state = { snapshot: null };

  const elements = {
    accessForm: $('accessForm'), jobCode: $('jobCode'), password: $('projectPassword'),
    togglePassword: $('togglePassword'), button: $('viewProjectButton'), error: $('formError'),
    loginView: $('loginView'), projectView: $('projectView'), back: $('backButton'), print: $('printButton')
  };

  function setBusy(isBusy) {
    elements.button.disabled = isBusy;
    elements.button.classList.toggle('loading', isBusy);
    elements.button.querySelector('span').textContent = isBusy ? 'Opening project…' : 'View project';
    elements.jobCode.disabled = isBusy;
    elements.password.disabled = isBusy;
  }

  function showError(message) {
    elements.error.textContent = message;
    elements.error.hidden = false;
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
    return {
      date: new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', year: 'numeric' }).format(date),
      time: `Published ${new Intl.DateTimeFormat('en-AU', { hour: 'numeric', minute: '2-digit' }).format(date)}`
    };
  }

  function text(id, value) {
    $(id).textContent = value || '';
  }

  function renderMilestones(summary) {
    const list = $('milestoneList');
    list.replaceChildren();
    let nextAssigned = false;

    summary.sorted.forEach((milestone, index) => {
      const status = milestone.complete ? 'complete' : (!nextAssigned ? 'next' : 'upcoming');
      if (status === 'next') nextAssigned = true;
      const item = document.createElement('li');
      item.className = `milestone ${status}`;

      const marker = document.createElement('div');
      marker.className = 'milestone-marker';
      marker.setAttribute('aria-hidden', 'true');
      marker.textContent = status === 'complete' ? '✓' : String(index + 1);

      const details = document.createElement('div');
      details.className = 'milestone-details';
      const label = document.createElement('span');
      label.className = 'milestone-status';
      label.textContent = status === 'complete' ? 'Complete' : status === 'next' ? 'Next milestone' : 'Upcoming';
      const name = document.createElement('h3');
      name.textContent = milestone.name;
      details.append(label, name);

      const date = document.createElement('time');
      date.dateTime = milestone.date;
      date.textContent = formatDate(milestone.date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

      item.append(marker, details, date);
      list.append(item);
    });
  }

  function renderProject(snapshot) {
    state.snapshot = snapshot;
    const summary = core.programmeSummary(snapshot.milestones);
    const published = formatPublished(snapshot.lastPublishedAt);
    const status = snapshot.projectStatus || 'Active';

    text('jobCodeDisplay', snapshot.jobCode);
    text('supportJobCode', snapshot.jobCode);
    text('projectName', snapshot.projectName);
    text('clientName', snapshot.clientName || 'Client programme');
    text('projectStatusBadge', status === 'Complete' ? 'Project complete' : status === 'On Hold' ? 'Programme on hold' : 'Active project');
    $('projectStatusBadge').className = `status-badge ${status.toLowerCase().replace(' ', '-')}`;

    const summaryElement = $('projectSummary');
    summaryElement.textContent = snapshot.summary || '';
    summaryElement.hidden = !snapshot.summary;

    text('progressPercent', `${summary.percent}%`);
    $('progressRing').style.setProperty('--progress', `${summary.percent * 3.6}deg`);
    $('progressRing').setAttribute('aria-label', `${summary.percent} percent complete`);
    text('completionCount', `${summary.completed} of ${summary.total}`);
    text('lastUpdatedDate', published.date);
    text('lastUpdatedTime', published.time);

    if (summary.next) {
      text('nextMilestoneName', summary.next.name);
      text('nextMilestoneDate', formatDate(summary.next.date, { day: 'numeric', month: 'long', year: 'numeric' }));
    } else {
      text('nextMilestoneName', 'Programme complete');
      text('nextMilestoneDate', 'All published milestones are complete');
    }

    renderMilestones(summary);
    elements.loginView.hidden = true;
    elements.projectView.hidden = false;
    document.title = `${snapshot.jobCode} · ${snapshot.projectName} · PoINT`;
    window.scrollTo({ top: 0, behavior: 'instant' });
    $('projectName').focus({ preventScroll: true });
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
    elements.togglePassword.setAttribute('aria-pressed', String(show));
    elements.togglePassword.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    elements.password.focus();
  });

  elements.back.addEventListener('click', () => {
    state.snapshot = null;
    elements.projectView.hidden = true;
    elements.loginView.hidden = false;
    elements.password.value = '';
    clearError();
    document.title = 'PoINT Project Tracker';
    window.scrollTo({ top: 0, behavior: 'instant' });
    elements.jobCode.focus();
  });

  elements.print.addEventListener('click', () => window.print());
})();
