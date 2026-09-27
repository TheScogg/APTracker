import { PROCESS_VARIABLES, PROCESS_UNITS, MAX_PROCESS_CHANGES, validateProcessChanges } from './process-variables.mjs';
import { esc } from './app-utils.js';

export function renderProcessChanges(changes) {
  if (!Array.isArray(changes) || !changes.length) return '';
  return `<div class="solution-process-summary" aria-label="Process changes">${changes.map(c => `<div><strong>${esc(c.name)}</strong><span>${esc(c.before || 'Not recorded')} → <b>${esc(c.after)} ${esc(c.unit)}</b></span>${c.detail ? `<small>${esc(c.detail)}</small>` : ''}</div>`).join('')}</div>`;
}

export function createProcessVariableEditor(root) {
  let changes = [], group = 'Common';
  const common = ['injection_pressure', 'injection_speed', 'pack_pressure', 'hold_pressure', 'transfer_position', 'cooling_time', 'decompression_distance', 'back_pressure'];
  root.innerHTML = `<div class="pv-heading"><label>Process changes <span class="form-optional" data-count></span></label><button type="button" class="btn btn-ghost" data-toggle aria-expanded="false" aria-controls="solution-variable-picker">＋ Add variables</button></div>
    <div class="pv-picker" id="solution-variable-picker" hidden><input type="search" data-search aria-label="Search process variables" placeholder="Search variables…"><div class="pv-groups" aria-label="Variable groups"></div><div class="pv-options"></div><div class="pv-heading"><button type="button" class="btn btn-ghost" data-custom>＋ Custom variable</button><button type="button" class="btn btn-success" data-done>Done</button></div></div>
    <div class="pv-changes"></div><div class="pv-error" role="alert"></div>`;
  const q = selector => root.querySelector(selector);
  const picker = open => { q('.pv-picker').hidden = !open; q('[data-toggle]').setAttribute('aria-expanded', String(open)); };
  const error = message => { q('.pv-error').textContent = message; };
  function menu() {
    q('[data-count]').textContent = changes.length ? `· ${changes.length}` : 'optional';
    q('.pv-groups').innerHTML = ['Common', ...new Set(PROCESS_VARIABLES.map(v => v.group))].map(g => `<button type="button" data-group="${esc(g)}" aria-pressed="${g === group}">${esc(g)}</button>`).join('');
    const search = q('[data-search]').value.trim().toLowerCase();
    const options = PROCESS_VARIABLES.filter(v => search ? `${v.name} ${v.group}`.toLowerCase().includes(search) : group === 'Common' ? common.includes(v.id) : v.group === group);
    q('.pv-options').innerHTML = options.map(v => `<button type="button" data-variable="${v.id}" aria-pressed="${changes.some(c => c.variableId === v.id)}"><span>${esc(v.name)}</span><span aria-hidden="true">${changes.some(c => c.variableId === v.id) ? '✓' : '+'}</span></button>`).join('') || '<p>No matching variables. Add a custom variable below.</p>';
  }
  function render() {
    menu();
    q('.pv-changes').innerHTML = changes.map((c, i) => {
      const def = PROCESS_VARIABLES.find(v => v.id === c.variableId);
      return `<div class="pv-change" data-row="${i}"><div class="pv-heading">${def ? `<strong>${esc(c.name)}</strong>` : `<input data-field="name" aria-label="Custom variable name" placeholder="Variable name" maxlength="100" value="${esc(c.name)}">`}<button type="button" class="btn btn-ghost" data-remove="${i}" aria-label="Remove ${esc(c.name || 'custom variable')}">×</button></div>
        <div class="pv-values"><label>Before <span class="form-optional">optional</span><input data-field="before" inputmode="decimal" maxlength="40" placeholder="Not recorded" value="${esc(c.before)}"></label><span class="pv-arrow" aria-hidden="true">→</span><label>After<input data-field="after" inputmode="decimal" maxlength="40" placeholder="New value" value="${esc(c.after)}" required></label><label class="pv-unit">Unit${def ? `<select data-field="unit">${PROCESS_UNITS[def.type].map(u => `<option ${u === c.unit ? 'selected' : ''}>${esc(u)}</option>`).join('')}</select>` : `<input data-field="unit" maxlength="24" placeholder="Unit" value="${esc(c.unit)}" required>`}</label></div>
        <details ${c.detail ? 'open' : ''}><summary>Stage, zone or note</summary><input data-field="detail" aria-label="Stage, zone or note for ${esc(c.name)}" maxlength="240" placeholder="e.g. Stage 2 · hydraulic pressure" value="${esc(c.detail)}"><button type="button" class="btn btn-ghost" data-duplicate="${i}">＋ Another stage / zone</button></details></div>`;
    }).join('');
  }
  function add(change) {
    if (changes.length >= MAX_PROCESS_CHANGES) { error('Include no more than 40 process changes.'); return; }
    changes.push(change); error(''); render();
  }
  root.addEventListener('click', event => {
    const b = event.target.closest('button'); if (!b || !root.contains(b)) return;
    if (b.hasAttribute('data-toggle')) { picker(q('.pv-picker').hidden); if (!q('.pv-picker').hidden) q('[data-search]').focus(); }
    if (b.hasAttribute('data-done')) { picker(false); q('[data-toggle]').focus(); }
    if (b.dataset.group) { group = b.dataset.group; menu(); q(`[data-group="${group}"]`).focus(); }
    if (b.dataset.variable) {
      const v = PROCESS_VARIABLES.find(v => v.id === b.dataset.variable);
      const index = changes.findIndex(c => c.variableId === v.id);
      // Selecting an existing variable takes the operator to its values; only × removes data.
      if (index >= 0) q(`[data-row="${index}"] [data-field="after"]`).focus();
      else { add({ variableId: v.id, name: v.name, unit: PROCESS_UNITS[v.type][0], before: '', after: '', detail: '' }); q(`[data-variable="${v.id}"]`).focus(); }
    }
    if (b.hasAttribute('data-custom')) { add({ variableId: 'custom', name: '', unit: '', before: '', after: '', detail: '' }); picker(false); q('.pv-changes').lastElementChild?.querySelector('input').focus(); }
    if (b.hasAttribute('data-remove')) { changes.splice(Number(b.dataset.remove), 1); render(); q('[data-toggle]').focus(); }
    if (b.hasAttribute('data-duplicate')) { add({ ...changes[Number(b.dataset.duplicate)], before: '', after: '', detail: '' }); q('.pv-changes').lastElementChild?.querySelector('[data-field="after"]').focus(); }
  });
  root.addEventListener('input', event => {
    if (event.target.hasAttribute('data-search')) { menu(); return; }
    const row = event.target.closest('[data-row]');
    if (row && event.target.dataset.field) { changes[Number(row.dataset.row)][event.target.dataset.field] = event.target.value; error(''); }
  });
  q('[data-search]').addEventListener('keydown', event => { if (event.key === 'Escape') { event.stopPropagation(); picker(false); q('[data-toggle]').focus(); } });
  return {
    reset(value = []) { changes = (Array.isArray(value) ? value : []).map(c => ({ ...c })); group = 'Common'; q('[data-search]').value = ''; error(''); picker(false); render(); },
    read() { try { return validateProcessChanges(changes); } catch (e) { error(e.message); q('.pv-error').scrollIntoView({ block: 'nearest' }); throw e; } }
  };
}
