// Builders for photos sent from outside the web app, such as the WorkCam iOS
// camera. They mirror what js/app.js writes when someone logs an issue or adds
// photos in the browser, so issues created from the phone look the same.

// Same schedule as DEFAULT_SHIFT_SCHEDULE in js/app.js.
export const CAPTURE_SHIFT_SCHEDULE = [
  { key: 'first', startMinutes: 5 * 60 + 54 },
  { key: 'second', startMinutes: 13 * 60 + 54 },
  { key: 'third', startMinutes: 21 * 60 + 54 }
];

export function shiftForLocalMinutes(minutes, schedule = CAPTURE_SHIFT_SCHEDULE) {
  const value = Number(minutes);
  if (!Number.isFinite(value)) return '';
  for (let i = 0; i < schedule.length; i++) {
    const start = schedule[i].startMinutes;
    const end = schedule[(i + 1) % schedule.length].startMinutes;
    if (start < end ? (value >= start && value < end) : (value >= start || value < end)) {
      return schedule[i].key;
    }
  }
  return schedule[0].key;
}

export function toPressId(machineCode) {
  return 'press_' + String(machineCode || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

export function toRowId(rowName) {
  const m = String(rowName || '').match(/(\d+)/);
  if (m) return 'row_' + String(m[1]).padStart(2, '0');
  const norm = String(rowName || 'other').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  return norm ? ('row_' + norm) : 'row_other';
}

export function findRowNameForMachine(presses, machineCode) {
  for (const [rowName, machines] of Object.entries(presses || {})) {
    if (Array.isArray(machines) && machines.includes(machineCode)) return rowName;
  }
  return 'Other';
}

export function captureAttachmentId(storagePath) {
  const base = String(storagePath || '').split('/').pop().replace(/[^a-zA-Z0-9]+/g, '_');
  return `photo_wc_${base}`;
}

// Photos must have been uploaded for this exact issue, so a client can't point
// an issue at another plant's or another issue's files.
export function isCaptureStoragePathForIssue(plantId, issueId, storagePath) {
  const path = String(storagePath || '');
  return path.startsWith(`plants/${plantId}/issues/${issueId}/photos/`) && !path.includes('..');
}

function createWorkflowId(statusKey, now) {
  const cleanStatus = String(statusKey || 'status').toLowerCase().replace(/[^a-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'status';
  const rand = Math.random().toString(36).slice(2, 8);
  return `wf_${cleanStatus}_${now.getTime().toString(36)}_${rand}`;
}

export function normalizeCapturePhotos(plantId, issueId, photos, actor, nowIsoValue) {
  const list = Array.isArray(photos) ? photos : [];
  return list
    .filter(photo => photo && isCaptureStoragePathForIssue(plantId, issueId, photo.storagePath))
    .map(photo => ({
      attachmentId: captureAttachmentId(photo.storagePath),
      type: 'photo',
      fileName: String(photo.fileName || photo.name || '').slice(0, 200),
      contentType: String(photo.contentType || 'image/jpeg'),
      storagePath: photo.storagePath,
      storageBucket: photo.storageBucket || 'r2',
      downloadUrl: photo.downloadUrl || photo.url || '',
      uploadedBy: { uid: actor.uid, name: actor.name },
      takenAt: photo.takenAt || '',
      uploadedAt: photo.uploadedAt || nowIsoValue,
      sizeBytes: Number(photo.sizeBytes || 0),
      schemaVersion: 2
    }));
}

// Returns the same issue shape as buildLocalIssuePayloadFromDraft in js/app.js
// for a plain "open" issue with no timer or quality defect.
export function buildCaptureIssue({
  plantId,
  machineCode,
  rowName,
  note,
  dateTime,
  dateKey,
  shift,
  actor,
  statusDef,
  photoCount,
  now = new Date()
}) {
  const statusKey = 'open';
  const createdAt = now.toISOString();
  const workflowId = createWorkflowId(statusKey, now);
  const actorRef = { uid: actor.uid, name: actor.name };
  const cleanNote = String(note || '').trim() || 'No Description Provided';
  const statusDateTime = String(dateTime || '').trim() || createdAt;
  return {
    machine: machineCode,
    machineCode,
    note: cleanNote,
    dateTime: statusDateTime,
    dateKey: String(dateKey || '').trim() || createdAt.slice(0, 10),
    timestamp: now.getTime(),
    shift: shift || '',
    timer: null,
    userId: actor.uid,
    userName: actor.name,
    photoCount,
    createdAt,
    createdBy: actorRef,
    statusHistory: [{
      status: statusKey,
      subStatus: '',
      note: '',
      dateTime: statusDateTime,
      by: actor.name,
      workflowId
    }],
    workflowStateByEntry: { [workflowId]: null },
    schemaVersion: 2,
    plantId,
    pressId: toPressId(machineCode),
    rowId: toRowId(rowName),
    currentStatus: {
      statusKey,
      subStatusKey: '',
      label: statusDef?.label || 'Open',
      subLabel: '',
      color: statusDef?.color || '',
      enteredAt: createdAt,
      enteredDateTime: statusDateTime,
      enteredBy: actorRef,
      notePreview: cleanNote
    },
    lifecycle: { isOpen: true, isResolved: false, openedAt: createdAt },
    updatedAt: createdAt,
    updatedBy: actorRef
  };
}
