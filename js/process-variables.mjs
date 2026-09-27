// Shared by the floor client and D1 write validation. IDs are stable storage keys.
export const PROCESS_UNITS = {
  pressure: ['psi', 'bar', 'MPa', '%'], speed: ['mm/s', 'in/s', '%'],
  position: ['mm', 'in'], time: ['s'], temperature: ['°F', '°C'],
  rotation: ['rpm', '%'], force: ['ton (US)', 'tonne', 'kN']
};
export const PROCESS_VARIABLES = [
  ['injection_pressure', 'Injection pressure', 'Fill', 'pressure'],
  ['injection_speed', 'Injection speed', 'Fill', 'speed'],
  ['transfer_position', 'Transfer position', 'Fill', 'position'],
  ['shot_size', 'Shot size / dosing position', 'Fill', 'position'],
  ['injection_time_limit', 'Injection time limit', 'Fill', 'time'],
  ['pack_pressure', 'Pack pressure', 'Pack & hold', 'pressure'],
  ['pack_speed', 'Pack speed', 'Pack & hold', 'speed'],
  ['pack_time', 'Pack time', 'Pack & hold', 'time'],
  ['hold_pressure', 'Hold pressure', 'Pack & hold', 'pressure'],
  ['hold_speed', 'Hold speed', 'Pack & hold', 'speed'],
  ['hold_time', 'Hold time', 'Pack & hold', 'time'],
  ['decompression_distance', 'Decompression distance', 'Recovery', 'position'],
  ['decompression_speed', 'Decompression speed', 'Recovery', 'speed'],
  ['back_pressure', 'Back pressure', 'Recovery', 'pressure'],
  ['screw_speed', 'Screw speed', 'Recovery', 'rotation'],
  ['recovery_delay', 'Recovery delay', 'Recovery', 'time'],
  ['cooling_time', 'Cooling time', 'Temperature', 'time'],
  ['barrel_temperature', 'Barrel temperature', 'Temperature', 'temperature'],
  ['nozzle_temperature', 'Nozzle temperature', 'Temperature', 'temperature'],
  ['hot_runner_temperature', 'Hot runner temperature', 'Temperature', 'temperature'],
  ['mold_temperature', 'Mold temperature', 'Temperature', 'temperature'],
  ['coolant_temperature', 'Coolant temperature', 'Temperature', 'temperature'],
  ['clamp_force', 'Clamp force', 'Mold & eject', 'force'],
  ['mold_open_speed', 'Mold open speed', 'Mold & eject', 'speed'],
  ['mold_open_position', 'Mold open position', 'Mold & eject', 'position'],
  ['ejector_speed', 'Ejector speed', 'Mold & eject', 'speed'],
  ['ejector_stroke', 'Ejector stroke', 'Mold & eject', 'position'],
  ['ejector_delay', 'Ejector delay', 'Mold & eject', 'time']
].map(([id, name, group, type]) => ({ id, name, group, type }));
export const MAX_PROCESS_CHANGES = 40;
export function validateProcessChanges(value) {
  if (value === undefined) return [];
  const fail = message => { throw Object.assign(new Error(message), { status: 400 }); };
  if (!Array.isArray(value) || value.length > MAX_PROCESS_CHANGES) fail('Include no more than 40 process changes.');
  return value.map((entry, index) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) fail('Invalid process change.');
    const text = (key, max) => {
      if (entry[key] == null) return '';
      if (!['string', 'number'].includes(typeof entry[key])) fail(`Invalid ${key} in process change ${index + 1}.`);
      const s = String(entry[key]).trim();
      if (s.length > max) fail(`${key} is too long in process change ${index + 1}.`);
      return s;
    };
    const variableId = text('variableId', 80);
    const def = PROCESS_VARIABLES.find(v => v.id === variableId);
    if (!def && variableId !== 'custom') fail('Choose a known variable or a custom variable.');
    const name = def?.name || text('name', 100);
    const unit = text('unit', 24), before = text('before', 40), after = text('after', 40), detail = text('detail', 240);
    if (!name || !unit || !after) fail(`Add a name, unit and after value for process change ${index + 1}.`);
    if (def && !PROCESS_UNITS[def.type].includes(unit)) fail(`Choose a valid unit for ${name}.`);
    const numeric = s => /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(s) && Number.isFinite(Number(s));
    if (!numeric(after) || (before && !numeric(before))) fail(`Use numeric before and after values for ${name}.`);
    return { variableId, name, before, after, unit, detail };
  });
}
