(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.PoINTTrackerCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const REQUIRED_TOP_LEVEL = ['schemaVersion', 'jobCode', 'projectName', 'lastPublishedAt', 'milestones'];
  const ALLOWED_STATUS = ['Active', 'On Hold', 'Complete'];

  function normalizeJobCode(value) {
    return String(value || '').trim().replace(/\s+/g, '').toUpperCase();
  }

  function accessKey(jobCode, password) {
    return `${normalizeJobCode(jobCode)}\n${String(password || '')}`;
  }

  async function sha256Hex(value) {
    const cryptoApi = typeof globalThis !== 'undefined' ? globalThis.crypto : null;
    if (!cryptoApi || !cryptoApi.subtle) {
      throw new Error('Secure browser hashing is unavailable. Open this tracker using HTTPS in a current browser.');
    }
    const bytes = new TextEncoder().encode(String(value));
    const digest = await cryptoApi.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  }

  async function deriveDataFileName(jobCode, password) {
    if (!normalizeJobCode(jobCode) || !String(password || '')) {
      throw new Error('A job code and project password are required.');
    }
    return `${await sha256Hex(accessKey(jobCode, password))}.json`;
  }

  function isIsoDate(value) {
    return /^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
  }

  function isIsoDateTime(value) {
    return typeof value === 'string' && !Number.isNaN(Date.parse(value));
  }

  function validateSnapshot(snapshot, expectedJobCode) {
    const errors = [];
    if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) return { valid: false, errors: ['Snapshot must be an object.'] };
    REQUIRED_TOP_LEVEL.forEach(key => {
      if (snapshot[key] === undefined || snapshot[key] === null || snapshot[key] === '') errors.push(`Missing ${key}.`);
    });
    if (snapshot.schemaVersion !== 1) errors.push('Unsupported schema version.');
    if (normalizeJobCode(snapshot.jobCode) !== normalizeJobCode(expectedJobCode)) errors.push('The access details do not match this project.');
    if (!String(snapshot.projectName || '').trim()) errors.push('Project name is required.');
    if (!isIsoDateTime(snapshot.lastPublishedAt)) errors.push('lastPublishedAt must be an ISO date-time.');
    if (snapshot.projectStatus && !ALLOWED_STATUS.includes(snapshot.projectStatus)) errors.push('Invalid projectStatus.');
    if (!Array.isArray(snapshot.milestones) || snapshot.milestones.length === 0) {
      errors.push('At least one client milestone is required.');
    } else {
      const ids = new Set();
      snapshot.milestones.forEach((milestone, index) => {
        if (!milestone || typeof milestone !== 'object') {
          errors.push(`Milestone ${index + 1} is invalid.`);
          return;
        }
        if (!String(milestone.id || '').trim()) errors.push(`Milestone ${index + 1} needs an id.`);
        if (ids.has(milestone.id)) errors.push(`Milestone id ${milestone.id} is duplicated.`);
        ids.add(milestone.id);
        if (!String(milestone.name || '').trim()) errors.push(`Milestone ${index + 1} needs a name.`);
        if (!isIsoDate(milestone.date)) errors.push(`Milestone ${index + 1} has an invalid date.`);
        if (typeof milestone.complete !== 'boolean') errors.push(`Milestone ${index + 1} complete must be true or false.`);
      });
    }
    return { valid: errors.length === 0, errors };
  }

  function sortMilestones(milestones) {
    return [...milestones].sort((a, b) => a.date.localeCompare(b.date) || String(a.name).localeCompare(String(b.name)));
  }

  function programmeSummary(milestones) {
    const sorted = sortMilestones(milestones || []);
    const completed = sorted.filter(item => item.complete).length;
    const total = sorted.length;
    const next = sorted.find(item => !item.complete) || null;
    return {
      completed,
      total,
      percent: total ? Math.round((completed / total) * 100) : 0,
      next,
      sorted
    };
  }

  function safeSnapshot(input) {
    const milestones = Array.isArray(input.milestones) ? input.milestones : [];
    return {
      schemaVersion: 1,
      jobCode: normalizeJobCode(input.jobCode),
      projectName: String(input.projectName || '').trim(),
      clientName: String(input.clientName || '').trim(),
      projectStatus: ALLOWED_STATUS.includes(input.projectStatus) ? input.projectStatus : 'Active',
      summary: String(input.summary || '').trim(),
      lastPublishedAt: input.lastPublishedAt || new Date().toISOString(),
      milestones: sortMilestones(milestones.map((item, index) => ({
        id: String(item.id || `milestone-${index + 1}`).trim(),
        name: String(item.name || '').trim(),
        date: String(item.date || '').trim(),
        complete: Boolean(item.complete)
      })))
    };
  }

  return {
    normalizeJobCode,
    accessKey,
    sha256Hex,
    deriveDataFileName,
    validateSnapshot,
    sortMilestones,
    programmeSummary,
    safeSnapshot
  };
});
