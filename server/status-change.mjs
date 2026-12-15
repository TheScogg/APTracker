// Status changes sent from clients that don't keep the full issue in memory,
// such as the native iOS app. The server applies the same change js/app.js
// makes in addStatusEntry / confirmResolve / confirmReopen, and writes only the
// status-related columns so the rest of the issue row is never rewritten.

export const DEFAULT_RESOLVE_NOTE = 'Resolved (no details provided)';

function parseJson(value, fallback) {
  if (value == null || value === '') return fallback;
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function plainObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? { ...value } : {};
}

function normalizeWorkflowId(workflowId) {
  const id = String(workflowId || '').trim();
  return /^[A-Za-z0-9_-]+$/.test(id) ? id : '';
}

export function createWorkflowId(statusKey, now = new Date(), random = Math.random) {
  const cleanStatus = String(statusKey || 'status').toLowerCase().replace(/[^a-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'status';
  const rand = random().toString(36).slice(2, 8);
  return `wf_${cleanStatus}_${now.getTime().toString(36)}_${rand}`;
}

// Mirrors getMutableStatusHistory in js/app.js for a D1 issue row.
function mutableStatusHistory(row) {
  const history = parseJson(row.legacy_status_history_json, []);
  if (Array.isArray(history) && history.length) return history.map(entry => ({ ...entry }));
  if (row.current_status_key) {
    return [{
      status: row.current_status_key,
      subStatus: row.current_sub_status_key || '',
      note: row.latest_note_preview || '',
      dateTime: row.current_status_entered_at || row.created_at || '',
      by: row.current_status_entered_by_name || row.created_by_name || ''
    }];
  }
  return [];
}

export function statusColor(statusDef) {
  const candidates = [statusDef?.swipeColor, statusDef?.cssColor, statusDef?.color];
  return candidates.find(value => typeof value === 'string' && /^#[0-9a-f]{3,8}$/i.test(value.trim()))?.trim() || '';
}

export function isKnownStatus(statuses, statusKey) {
  if (statusKey === 'open' || statusKey === 'resolved') return true;
  const keys = Object.keys(statuses || {});
  if (!keys.length) return false;
  return Object.prototype.hasOwnProperty.call(statuses, statusKey) && !String(statusKey).startsWith('__');
}

/**
 * Builds the column updates and events for one status change.
 *
 * @param {object} row       Current D1 `issues` row.
 * @param {object} change    { statusKey, subStatusKey, note, dateTime }
 * @param {object} context   { actor: { uid, name }, statuses, now, random }
 * @returns {{ columns: object, events: object[], fromStatusKey: string, isResolving: boolean, isReopening: boolean }}
 */
export function buildStatusChange(row, change, { actor, statuses = {}, now = new Date(), random = Math.random } = {}) {
  const statusKey = String(change?.statusKey || '').trim();
  if (!statusKey) throw Object.assign(new Error('statusKey is required.'), { status: 400 });
  if (!isKnownStatus(statuses, statusKey)) {
    throw Object.assign(new Error(`Unknown status "${statusKey}".`), { status: 400 });
  }
  const subStatusKey = statusKey === 'resolved' ? '' : String(change?.subStatusKey || '').trim().slice(0, 200);
  const isResolving = statusKey === 'resolved';
  const rawNote = String(change?.note || '').trim().slice(0, 4000);
  const note = isResolving ? (rawNote || DEFAULT_RESOLVE_NOTE) : rawNote;
  const nowIso = now.toISOString();
  const dateTime = String(change?.dateTime || '').trim().slice(0, 80) || nowIso;
  const actorRef = { uid: actor?.uid || '', name: actor?.name || '' };

  const history = mutableStatusHistory(row);
  const prevEntry = history[history.length - 1] || null;
  if (prevEntry && !normalizeWorkflowId(prevEntry.workflowId || prevEntry.workflowKey)) {
    prevEntry.workflowId = createWorkflowId(prevEntry.status, now, random);
  }
  const prevWorkflowId = normalizeWorkflowId(prevEntry?.workflowId || prevEntry?.workflowKey);
  const fromStatusKey = prevEntry?.status || row.current_status_key || 'open';
  const fromSubStatusKey = prevEntry?.subStatus || row.current_sub_status_key || '';
  const prevWorkflowState = row.workflow_state || null;
  const wasResolved = Boolean(Number(row.is_resolved)) || row.current_status_key === 'resolved';
  const isReopening = wasResolved && !isResolving;

  const workflowId = createWorkflowId(statusKey, now, random);
  history.push({
    status: statusKey,
    subStatus: subStatusKey,
    note,
    dateTime,
    by: actorRef.name,
    workflowId
  });

  const workflowStateHistory = plainObject(parseJson(row.workflow_state_history_json, {}));
  const workflowStateByEntry = plainObject(parseJson(row.workflow_state_by_entry_json, {}));
  const workflowStateByEntryHistory = plainObject(parseJson(row.workflow_state_by_entry_history_json, {}));
  const workflowStateByStatus = plainObject(parseJson(row.workflow_state_by_status_json, {}));

  if (isResolving) {
    const stamp = { by: actorRef, at: nowIso };
    workflowStateHistory.finished = stamp;
    workflowStateByEntry[workflowId] = 'finished';
    workflowStateByEntryHistory[workflowId] = { ...plainObject(workflowStateByEntryHistory[workflowId]), finished: stamp };
  } else {
    workflowStateByEntry[workflowId] = null;
    if (prevWorkflowId && prevWorkflowState) workflowStateByEntry[prevWorkflowId] = prevWorkflowState;
    if (fromStatusKey && prevWorkflowState) workflowStateByStatus[fromStatusKey] = prevWorkflowState;
    workflowStateByStatus[statusKey] = null;
  }

  const statusDef = statuses?.[statusKey] || null;
  const priorReopenCount = Number(row.reopened_count || 0);
  const columns = {
    legacy_status_history_json: JSON.stringify(history),
    current_status_key: statusKey,
    current_sub_status_key: subStatusKey || null,
    current_status_label: String(statusDef?.label || statusKey),
    current_sub_status_label: subStatusKey || null,
    current_status_color: statusColor(statusDef) || null,
    current_status_entered_at: nowIso,
    current_status_entered_by_uid: actorRef.uid || null,
    current_status_entered_by_name: actorRef.name || null,
    is_open: isResolving ? 0 : 1,
    is_resolved: isResolving ? 1 : 0,
    resolved_at: isResolving ? nowIso : null,
    closed_at: isResolving ? nowIso : null,
    reopened_count: isReopening ? priorReopenCount + 1 : priorReopenCount,
    workflow_state: isResolving ? 'finished' : null,
    workflow_state_history_json: JSON.stringify(workflowStateHistory),
    workflow_state_by_entry_json: JSON.stringify(workflowStateByEntry),
    workflow_state_by_entry_history_json: JSON.stringify(workflowStateByEntryHistory),
    workflow_state_by_status_json: JSON.stringify(workflowStateByStatus),
    latest_note_preview: note || row.note || null,
    updated_at: nowIso,
    updated_by_uid: actorRef.uid || null,
    updated_by_name: actorRef.name || null
  };

  const events = [];
  if (isResolving) {
    events.push({ type: 'issue_resolved', payload: { resolutionNote: note } });
  }
  if (isReopening) {
    events.push({ type: 'issue_reopened', payload: { reason: rawNote } });
  }
  events.push({
    type: 'status_changed',
    payload: {
      fromStatusKey,
      fromSubStatusKey,
      toStatusKey: statusKey,
      toSubStatusKey: subStatusKey,
      note
    }
  });

  return { columns, events, fromStatusKey, isResolving, isReopening };
}
