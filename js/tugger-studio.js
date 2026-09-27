(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const clone = value => JSON.parse(JSON.stringify(value));
  const canvasSize = { width: 850, height: 690 };
  const snapSize = 16;
  const plantDefinitions = {
    ap4: { label: 'Plant 1 / AP4 Press Room', short: 'Plant 1 · AP4' },
    ap5: { label: 'Plant 1 / AP5 Press Room', short: 'Plant 1 · AP5' },
    plant2: { label: 'Plant 2 / Press Room', short: 'Plant 2' }
  };
  const rowX = { 1: 695, 2: 555, 3: 415, 4: 275, 5: 135, 6: 55 };
  const aisleX = { 1: 625, 2: 485, 3: 345, 4: 205, 5: 95, 6: 64 };
  const pressCatalog = {
    ap4: [
      ...Array.from({ length: 16 }, (_, i) => `1-${i + 1}`),
      '2-1', '2-2', '2-3', '2-3/4', '2-5', '2-6', '2-7', '2-9', '2-10', '2-10.5', '2-11', '2-13', '2-14', '2-15', '2-16', '2-17', '2-18', '2-19', '2-20', '2-21', '2-22',
      ...Array.from({ length: 16 }, (_, i) => `3-${i + 1}`), '3-18', '3-19',
      '4-1', '4-2', '4-2/3', ...Array.from({ length: 14 }, (_, i) => `4-${i + 3}`),
      ...Array.from({ length: 12 }, (_, i) => `5-${i + 1}`),
      '6-1', '6-2', '6-3', '6-5', '6-6', '6-7'
    ],
    ap5: [...Array.from({ length: 16 }, (_, i) => `1-${i + 1}`), ...Array.from({ length: 16 }, (_, i) => `2-${i + 1}`), ...Array.from({ length: 12 }, (_, i) => `3-${i + 1}`)],
    plant2: [...Array.from({ length: 12 }, (_, i) => `1-${i + 1}`), ...Array.from({ length: 12 }, (_, i) => `2-${i + 1}`), ...Array.from({ length: 8 }, (_, i) => `3-${i + 1}`)]
  };
  const supermarketAreas = {
    ap4: [
      { id: 'sm-ap5-row-a', label: 'AP5 · Row A', parentId: 'sm-ap5', row: 6, x: 115, y: 150 },
      { id: 'sm-ap5-row-b', label: 'AP5 · Row B', parentId: 'sm-ap5', row: 6, x: 115, y: 215 },
      { id: 'sm-ap5-overflow', label: 'AP5 · Overflow', parentId: 'sm-ap5', row: 6, x: 115, y: 280 },
      { id: 'sm-4x4-bay-a', label: '4x4 · Bay A', parentId: 'sm-4x4', row: 3, x: 385, y: 415 },
      { id: 'sm-4x4-bay-b', label: '4x4 · Bay B', parentId: 'sm-4x4', row: 3, x: 385, y: 475 }
    ],
    ap5: [],
    plant2: []
  };
  const defaultNodes = [
    { id: 'p1-1', label: '1-1', type: 'press', row: 1, x: 695, y: 90 }, { id: 'p1-8', label: '1-8', type: 'press', row: 1, x: 695, y: 250 }, { id: 'p1-16', label: '1-16', type: 'press', row: 1, x: 695, y: 505 },
    { id: 'p2-3', label: '2-3', type: 'press', row: 2, x: 555, y: 90 }, { id: 'p2-5', label: '2-5', type: 'press', row: 2, x: 555, y: 120 }, { id: 'p2-6', label: '2-6', type: 'press', row: 2, x: 555, y: 150 }, { id: 'p2-7', label: '2-7', type: 'press', row: 2, x: 555, y: 180 }, { id: 'p2-9', label: '2-9', type: 'press', row: 2, x: 555, y: 230 }, { id: 'p2-10', label: '2-10.5', type: 'press', row: 2, x: 555, y: 300 }, { id: 'p2-11', label: '2-11', type: 'press', row: 2, x: 555, y: 270 }, { id: 'p2-13', label: '2-13', type: 'press', row: 2, x: 555, y: 330 }, { id: 'p2-14', label: '2-14', type: 'press', row: 2, x: 555, y: 380 }, { id: 'p2-15', label: '2-15', type: 'press', row: 2, x: 555, y: 430 }, { id: 'p2-16', label: '2-16', type: 'press', row: 2, x: 555, y: 505 },
    { id: 'p3-8', label: '3-8', type: 'press', row: 3, x: 415, y: 220 }, { id: 'p3-15', label: '3-15', type: 'press', row: 3, x: 415, y: 505 }, { id: 'p3-16', label: '3-16', type: 'press', row: 3, x: 415, y: 560 },
    { id: 'p4-3', label: '4-2/3', type: 'press', row: 4, x: 275, y: 90 }, { id: 'p4-9', label: '4-9', type: 'press', row: 4, x: 275, y: 280 }, { id: 'p4-10', label: '4-10', type: 'press', row: 4, x: 275, y: 390 }, { id: 'p4-12', label: '4-11/12', type: 'press', row: 4, x: 275, y: 540 },
    { id: 'p5-3', label: '5-3', type: 'press', row: 5, x: 135, y: 160 }, { id: 'p5-10', label: '5-10', type: 'press', row: 5, x: 135, y: 470 }, { id: 'p6-2', label: '6-2', type: 'press', row: 6, x: 55, y: 160 }, { id: 'p6-5', label: '6-5', type: 'press', row: 6, x: 55, y: 390 },
    { id: 'sm-ap5', label: 'AP5 Supermarket', type: 'supermarket', row: 6, x: 115, y: 80, w: 128, h: 48, ports: ['entry'] }, { id: 'sm-4x4', label: '4x4 Supermarket', type: 'supermarket', row: 3, x: 385, y: 350, w: 128, h: 48, ports: ['entry'] }, { id: 'dock', label: 'Receiving', type: 'dock', row: 1, x: 760, y: 600, w: 118, h: 44, ports: ['entry'] },
    ...supermarketAreas.ap4.map(area => ({ ...area, type: 'area', w: 110, h: 38, ports: ['entry'] }))
  ].map(node => ({ plant: 'ap4', w: node.w || 92, h: node.h || 38, ports: node.ports || (node.type === 'press' ? ['front', 'back'] : ['entry']), ...node }));
  const defaultAisles = [
    { id: 'a1', x: 625, y1: 45, y2: 650, w: 28, direction: 'two' }, { id: 'a2', x: 485, y1: 45, y2: 650, w: 28, direction: 'two' }, { id: 'a3', x: 345, y1: 45, y2: 650, w: 28, direction: 'one-down' }, { id: 'a4', x: 205, y1: 45, y2: 650, w: 28, direction: 'two' }, { id: 'a5', x: 95, y1: 45, y2: 650, w: 28, direction: 'one-up' }
  ];
  const defaultStopIds = ['p4-12', 'p4-10', 'p4-9', 'p4-3', 'p3-8', 'p3-15', 'p3-16', 'p2-16', 'p2-15', 'p2-14', 'p2-13', 'p2-11', 'p2-10', 'p2-9', 'p2-7', 'p2-6', 'p2-5', 'p2-3', 'sm-4x4', 'p4-3', 'p3-15', 'sm-ap5'];
  const defaultStops = defaultStopIds.map((id, order) => ({ id, port: ['sm-4x4', 'sm-ap5', 'dock'].includes(id) ? 'entry' : 'front', order: order + 1 }));
  let activePlant = 'ap4';
  let nodes = clone(defaultNodes);
  let aisles = clone(defaultAisles);
  let routeStops = clone(defaultStops);
  let svgMarkup = '';
  let mapMode = 'objects';
  let snap = true;
  let selectedId = null;
  let clipboardItem = null;
  let interaction = null;
  let showRoutePath = true;
  let routeName = 'Red Route';
  let routeColor = 'red';
  const plantDrafts = {};

  const esc = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const slug = value => String(value).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const snapValue = value => snap ? Math.round(value / snapSize) * snapSize : value;
  const rowFromLabel = label => Number(String(label).match(/^\d+/)?.[0] || 3);
  const nodeById = id => nodes.find(node => node.id === id);
  const aisleById = id => aisles.find(aisle => aisle.id === id);
  const directionLabel = direction => direction === 'two' ? 'Two way' : direction === 'one-up' ? 'One way up' : 'One way down';
  const portLabel = port => port === 'back' ? 'Back' : port === 'entry' ? 'Entry' : 'Front';
  const rowAisleX = row => aisleX[row] || 345;
  const toast = message => { const element = $('toast'); if (!element) return; element.textContent = message; element.classList.add('show'); setTimeout(() => element.classList.remove('show'), 1800); };

  function normalizeNode(node) {
    return { plant: activePlant, w: node.type === 'supermarket' ? 128 : node.type === 'dock' ? 118 : node.type === 'area' ? 110 : 92, h: node.type === 'supermarket' ? 48 : node.type === 'dock' ? 44 : 38, ports: node.type === 'press' ? ['front', 'back'] : ['entry'], ...node };
  }

  function seedPlant(plantId) {
    if (plantId === 'ap4') return { nodes: clone(defaultNodes), aisles: clone(defaultAisles), routeStops: clone(defaultStops), svgMarkup: '' };
    const catalogNodes = pressCatalog[plantId].slice(0, 8).map((label, index) => ({ id: `press-${plantId}-${slug(label)}`, label, type: 'press', plant: plantId, row: rowFromLabel(label), x: rowX[rowFromLabel(label)] || 415, y: 100 + (index % 8) * 58, w: 92, h: 38, ports: ['front', 'back'] }));
    return { nodes: catalogNodes.concat([{ id: `dock-${plantId}`, label: 'Receiving', type: 'dock', plant: plantId, row: 1, x: 760, y: 600, w: 118, h: 44, ports: ['entry'] }]), aisles: clone(defaultAisles), routeStops: [], svgMarkup: '' };
  }

  function savePlantDraft() { plantDrafts[activePlant] = { nodes: clone(nodes), aisles: clone(aisles), routeStops: clone(routeStops), svgMarkup }; }
  function loadPlantDraft(plantId) { const draft = plantDrafts[plantId] || seedPlant(plantId); nodes = draft.nodes.map(normalizeNode); aisles = clone(draft.aisles || defaultAisles); routeStops = clone(draft.routeStops || []); svgMarkup = draft.svgMarkup || ''; }

  function setupChrome() {
    const topActions = document.querySelector('.top-actions');
    const title = document.querySelector('.title strong');
    const mapHeading = document.querySelector('#mapView .panel-head h2');
    if (title && !title.id) title.id = 'plantTitle';
    if (mapHeading && !mapHeading.id) mapHeading.id = 'mapTitle';
    if (!$('plantSelect')) {
      const select = document.createElement('select');
      select.id = 'plantSelect'; select.className = 'plant-select'; select.setAttribute('aria-label', 'Select plant');
      Object.entries(plantDefinitions).forEach(([id, definition]) => { const option = document.createElement('option'); option.value = id; option.textContent = definition.short; select.appendChild(option); });
      topActions.prepend(select);
    }
    $('plantSelect').value = activePlant;
    $('plantSelect').addEventListener('change', event => { savePlantDraft(); activePlant = event.target.value; loadPlantDraft(activePlant); selectedId = null; updatePlantChrome(); renderAll(); toast(`Loaded ${plantDefinitions[activePlant].short}`); });
    $('layoutModeBtn').textContent = 'Objects';
    if (!$('panModeBtn')) { const button = document.createElement('button'); button.id = 'panModeBtn'; button.type = 'button'; button.textContent = 'Pan map'; $('aisleModeBtn').after(button); }
    if (!$('addAisleBtn')) { const button = document.createElement('button'); button.id = 'addAisleBtn'; button.type = 'button'; button.className = 'ghost'; button.textContent = '+ Add aisle'; $('addMarketBtn').after(button); }
    if (!$('addAreaBtn')) { const button = document.createElement('button'); button.id = 'addAreaBtn'; button.type = 'button'; button.className = 'ghost'; button.textContent = '+ Add area'; $('addMarketBtn').after(button); }
    const viewport = document.querySelector('#mapView .canvas-wrap'); viewport.id = 'mapViewport';
    bindToolbar(); bindViewport(viewport); addInspectorTools(); updatePlantChrome();
  }

  function bindToolbar() {
    $('layoutModeBtn').addEventListener('click', () => setMapMode('objects'));
    $('aisleModeBtn').addEventListener('click', () => setMapMode('aisles'));
    $('panModeBtn').addEventListener('click', () => setMapMode('pan'));
    $('snapOnBtn').addEventListener('click', () => { snap = true; setActive('snapOnBtn', 'snapOffBtn'); });
    $('snapOffBtn').addEventListener('click', () => { snap = false; setActive('snapOffBtn', 'snapOnBtn'); });
    $('addPressBtn').addEventListener('click', () => { const label = nextPressLabel(); const node = ensurePressOnMap(label); selectedId = node.id; renderAll(); toast(`${label} added to the map`); });
    $('addMarketBtn').addEventListener('click', () => { const id = `market-${Date.now()}`; nodes.push(normalizeNode({ id, label: 'New supermarket', type: 'supermarket', plant: activePlant, row: 3, x: 420, y: 100, w: 128, h: 48, ports: ['entry'] })); selectedId = id; renderAll(); toast('Supermarket added'); });
    $('addAreaBtn').addEventListener('click', () => { const parent = nodes.find(node => node.type === 'supermarket'); const id = `area-${Date.now()}`; nodes.push(normalizeNode({ id, label: 'New supermarket area', type: 'area', parentId: parent?.id || null, plant: activePlant, row: parent?.row || 3, x: (parent?.x || 420) + 24, y: (parent?.y || 100) + 64, w: 110, h: 38, ports: ['entry'] })); selectedId = id; renderAll(); toast('Supermarket area added'); });
    $('addAisleBtn').addEventListener('click', () => { const id = `aisle-${Date.now()}`; aisles.push({ id, x: 760, y1: 45, y2: 650, w: 28, direction: 'two' }); selectedId = id; setMapMode('aisles'); renderAll(); toast('Aisle added'); });
    $('importBtn').addEventListener('click', () => $('svgInput').click());
    $('svgInput').addEventListener('change', importSvg);
    $('exportBtn').addEventListener('click', exportTemplate);
    $('saveBtn').addEventListener('click', saveDraft);
    $('resetBtn').addEventListener('click', () => { plantDrafts[activePlant] = seedPlant(activePlant); loadPlantDraft(activePlant); selectedId = null; renderAll(); toast('Example map restored'); });
    $('labelInput').addEventListener('input', event => { const node = nodeById(selectedId); if (!node) return; node.label = event.target.value; renderAll(); });
    $('oneWayBtn').addEventListener('click', () => { const aisle = aisleById(selectedId); if (!aisle) return; aisle.direction = aisle.direction === 'one-up' ? 'one-down' : 'one-up'; renderAll(); });
    $('twoWayBtn').addEventListener('click', () => { const aisle = aisleById(selectedId); if (!aisle) return; aisle.direction = 'two'; renderAll(); });
    $('addStopBtn').addEventListener('click', addRouteStop);
    $('toggleRoutePath').addEventListener('click', () => { showRoutePath = !showRoutePath; $('toggleRoutePath').textContent = showRoutePath ? 'Hide path' : 'Show path'; renderRouteMap(); });
    $('routeName').addEventListener('input', event => { routeName = event.target.value; });
    $('routeColor').addEventListener('change', event => { routeColor = event.target.value; renderRouteMap(); });
    $('mapTab').addEventListener('click', () => { $('mapView').classList.remove('hidden'); $('routeView').classList.add('hidden'); setActiveTab('mapTab', 'routeTab'); });
    $('routeTab').addEventListener('click', () => { $('mapView').classList.add('hidden'); $('routeView').classList.remove('hidden'); setActiveTab('routeTab', 'mapTab'); renderRouteMap(); });
  }

  function setActive(first, second) { $(first).classList.add('active'); $(second).classList.remove('active'); }
  function setActiveTab(first, second) { $(first).classList.add('active'); $(second).classList.remove('active'); $(first).setAttribute('aria-selected', 'true'); $(second).setAttribute('aria-selected', 'false'); }
  function setMapMode(next) {
    mapMode = next;
    const activeId = next === 'objects' ? 'layoutModeBtn' : next === 'aisles' ? 'aisleModeBtn' : 'panModeBtn';
    ['layoutModeBtn', 'aisleModeBtn', 'panModeBtn'].forEach(id => $(id).classList.toggle('active', id === activeId));
    $('canvasHint').textContent = next === 'objects' ? 'Drag or resize objects. Presses expose front and back service nodes.' : next === 'aisles' ? 'Drag an aisle to move it. Use its lower handle to resize it.' : 'Drag the map background to pan around the room.';
    renderMap();
  }

  function bindViewport(viewport) {
    viewport.addEventListener('pointerdown', event => { if (mapMode !== 'pan' && event.button !== 1) return; interaction = { kind: 'pan', startX: event.clientX, startY: event.clientY, scrollLeft: viewport.scrollLeft, scrollTop: viewport.scrollTop }; viewport.classList.add('panning'); viewport.setPointerCapture(event.pointerId); });
    viewport.addEventListener('pointermove', event => { if (interaction?.kind !== 'pan') return; viewport.scrollLeft = interaction.scrollLeft - (event.clientX - interaction.startX); viewport.scrollTop = interaction.scrollTop - (event.clientY - interaction.startY); });
    viewport.addEventListener('pointerup', () => { if (interaction?.kind === 'pan') { interaction = null; viewport.classList.remove('panning'); } });
  }

  function addInspectorTools() {
    const body = document.querySelector('.inspector-body');
    if (!$('nodePortsField')) body.insertAdjacentHTML('beforeend', '<div class="field" id="nodePortsField"><span>Connection nodes</span><div class="port-tools"><button type="button" data-port-toggle="front">Front</button><button type="button" data-port-toggle="back">Back</button><button type="button" data-port-toggle="entry">Entry</button></div></div>');
    if (!$('clipboardField')) body.insertAdjacentHTML('beforeend', '<div class="field" id="clipboardField"><span>Clipboard</span><div class="clipboard-tools"><button id="cutBtn" type="button">Cut</button><button id="copyBtn" type="button">Copy</button><button id="pasteBtn" type="button">Paste</button></div></div>');
    document.querySelectorAll('[data-port-toggle]').forEach(button => button.addEventListener('click', () => togglePort(button.dataset.portToggle)));
    $('cutBtn').addEventListener('click', cutSelected); $('copyBtn').addEventListener('click', copySelected); $('pasteBtn').addEventListener('click', pasteClipboard);
    document.addEventListener('keydown', event => { if (event.target.matches('input,select,textarea')) return; const modifier = event.metaKey || event.ctrlKey; if (modifier && event.key.toLowerCase() === 'c') { event.preventDefault(); copySelected(); } if (modifier && event.key.toLowerCase() === 'x') { event.preventDefault(); cutSelected(); } if (modifier && event.key.toLowerCase() === 'v') { event.preventDefault(); pasteClipboard(); } if (event.key === 'Delete' || event.key === 'Backspace') { if (selectedId) { event.preventDefault(); cutSelected(); } } });
  }

  function updatePlantChrome() { $('plantTitle').textContent = plantDefinitions[activePlant].label; $('mapTitle').textContent = `${plantDefinitions[activePlant].short.replace(' · ', ' / ')} schematic map`; }
  function updateSelection(id) { selectedId = id; renderMap(); renderInspector(); }

  function mapBase(target) {
    target.classList.toggle('aisle-editing', mapMode === 'aisles'); target.classList.toggle('pan-editing', mapMode === 'pan');
    target.innerHTML = `${svgMarkup ? `<div class="svg-background">${svgMarkup}</div>` : ''}<div class="cross-aisle top"></div><div class="cross-aisle middle"></div><div class="cross-aisle bottom"></div><div class="row-label r1">ROW 1</div><div class="row-label r2">ROW 2</div><div class="row-label r3">ROW 3</div><div class="row-label r4">ROW 4</div><div class="row-label r5">ROW 5</div><div class="row-label r6">ROW 6</div><div class="aisles-layer"></div><div class="nodes-layer"></div><div class="route-layer"></div>`;
    const aislesLayer = target.querySelector('.aisles-layer'); const nodesLayer = target.querySelector('.nodes-layer');
    aislesLayer.innerHTML = aisles.map(aisle => `<button class="aisle ${selectedId === aisle.id ? 'selected' : ''}" data-aisle-id="${aisle.id}" style="left:${aisle.x}px;top:${aisle.y1}px;width:${aisle.w}px;height:${Math.max(40, aisle.y2 - aisle.y1)}px" type="button" aria-label="Aisle ${aisle.id}"><span class="aisle-label">${directionLabel(aisle.direction)}</span><span class="aisle-arrow">${aisle.direction === 'two' ? '↕' : aisle.direction === 'one-up' ? '↑' : '↓'}</span><span class="aisle-resize" aria-hidden="true"></span></button>`).join('');
    nodesLayer.innerHTML = nodes.map(node => `<button class="map-node ${node.type} ${node.type === 'area' ? 'supermarket-area' : ''} ${selectedId === node.id ? 'selected' : ''}" data-node-id="${node.id}" style="left:${node.x}px;top:${node.y}px;width:${node.w}px;height:${node.h}px" type="button" aria-label="${esc(node.label)} ${node.type}"><span>${esc(node.label)}</span><span class="node-type">${node.type === 'press' ? 'Press' : node.type === 'dock' ? 'Dock' : node.type === 'area' ? 'Supermarket area' : 'Supermarket'}</span>${node.ports.includes('front') ? '<span class="press-port front" data-port="front" title="Front service node"></span>' : ''}${node.ports.includes('back') ? '<span class="press-port back" data-port="back" title="Back service node"></span>' : ''}<span class="resize-handle" aria-hidden="true"></span></button>`).join('');
    return { aislesLayer, nodesLayer, routeLayer: target.querySelector('.route-layer') };
  }

  function renderMap() {
    const layers = mapBase($('mapCanvas'));
    layers.aislesLayer.querySelectorAll('.aisle').forEach(button => { button.addEventListener('pointerdown', startAisleInteraction); button.addEventListener('click', () => { if (!interaction?.moved) updateSelection(button.dataset.aisleId); }); });
    layers.nodesLayer.querySelectorAll('.map-node').forEach(button => { button.addEventListener('pointerdown', startNodeInteraction); button.addEventListener('click', () => { if (!interaction?.moved) updateSelection(button.dataset.nodeId); }); });
    layers.nodesLayer.querySelectorAll('.press-port').forEach(port => port.addEventListener('click', event => { event.stopPropagation(); updateSelection(port.closest('.map-node').dataset.nodeId); }));
    $('mapCanvas').addEventListener('pointermove', moveInteraction); $('mapCanvas').addEventListener('pointerup', finishInteraction); $('mapCanvas').addEventListener('pointercancel', finishInteraction);
    $('mapViewport').classList.toggle('pan-mode', mapMode === 'pan');
  }

  function startNodeInteraction(event) {
    if (mapMode !== 'objects') return; event.stopPropagation(); const node = nodeById(event.currentTarget.dataset.nodeId); if (!node) return; selectedId = node.id; const resize = event.target.closest('.resize-handle'); interaction = { kind: resize ? 'node-resize' : 'node-move', node, startX: event.clientX, startY: event.clientY, origX: node.x, origY: node.y, origW: node.w, origH: node.h, moved: false, target: event.currentTarget }; event.currentTarget.setPointerCapture(event.pointerId);
  }
  function startAisleInteraction(event) {
    if (mapMode !== 'aisles') return; event.stopPropagation(); const aisle = aisleById(event.currentTarget.dataset.aisleId); if (!aisle) return; selectedId = aisle.id; const resize = event.target.closest('.aisle-resize'); interaction = { kind: resize ? 'aisle-resize' : 'aisle-move', aisle, startX: event.clientX, startY: event.clientY, origX: aisle.x, origY1: aisle.y1, origY2: aisle.y2, moved: false, target: event.currentTarget }; event.currentTarget.setPointerCapture(event.pointerId); }
  function moveInteraction(event) {
    if (!interaction || interaction.kind === 'pan') return; const dx = event.clientX - interaction.startX; const dy = event.clientY - interaction.startY; if (Math.abs(dx) + Math.abs(dy) > 3) interaction.moved = true;
    if (interaction.kind === 'node-move') { interaction.node.x = clamp(snapValue(interaction.origX + dx), 42, canvasSize.width - 42); interaction.node.y = clamp(snapValue(interaction.origY + dy), 70, canvasSize.height - 42); interaction.target.style.left = `${interaction.node.x}px`; interaction.target.style.top = `${interaction.node.y}px`; }
    if (interaction.kind === 'node-resize') { interaction.node.w = clamp(snapValue(interaction.origW + dx), 54, 300); interaction.node.h = clamp(snapValue(interaction.origH + dy), 30, 180); interaction.target.style.width = `${interaction.node.w}px`; interaction.target.style.height = `${interaction.node.h}px`; }
    if (interaction.kind === 'aisle-move') { interaction.aisle.x = clamp(snapValue(interaction.origX + dx), 28, canvasSize.width - 28); interaction.aisle.y1 = clamp(snapValue(interaction.origY1 + dy), 30, 600); interaction.aisle.y2 = clamp(snapValue(interaction.origY2 + dy), interaction.aisle.y1 + 80, canvasSize.height - 25); interaction.target.style.left = `${interaction.aisle.x}px`; interaction.target.style.top = `${interaction.aisle.y1}px`; interaction.target.style.height = `${interaction.aisle.y2 - interaction.aisle.y1}px`; }
    if (interaction.kind === 'aisle-resize') { interaction.aisle.y2 = clamp(snapValue(interaction.origY2 + dy), interaction.aisle.y1 + 80, canvasSize.height - 25); interaction.target.style.height = `${interaction.aisle.y2 - interaction.aisle.y1}px`; }
  }
  function finishInteraction() { if (!interaction || interaction.kind === 'pan') return; const moved = interaction.moved; interaction = null; if (moved) { renderAll(); toast('Map geometry updated'); } else { renderMap(); renderInspector(); } }

  function renderInspector() {
    const node = nodeById(selectedId); const aisle = aisleById(selectedId); const item = node || aisle; $('labelInput').disabled = !node; $('labelInput').value = node?.label || ''; $('inspectorType').textContent = node ? node.type : aisle ? `Aisle ${aisle.id}` : 'Select an item'; $('typeCopy').textContent = node ? `${node.type === 'press' ? 'Press location' : node.type === 'area' ? 'Supermarket area' : node.type === 'dock' ? 'Route start' : 'Destination landmark'} · ${Math.round(node.w)} × ${Math.round(node.h)} px` : aisle ? `Travel street · ${Math.round(aisle.w)} px wide · ${Math.round(aisle.y2 - aisle.y1)} px long` : 'Click a press, supermarket, dock, or aisle.'; $('oneWayBtn').disabled = !aisle; $('twoWayBtn').disabled = !aisle; $('oneWayBtn').classList.toggle('active', Boolean(aisle && aisle.direction !== 'two')); $('twoWayBtn').classList.toggle('active', Boolean(aisle && aisle.direction === 'two')); $('cutBtn').disabled = !item; $('copyBtn').disabled = !item; $('selectionLabel').textContent = item ? (node?.label || `Aisle ${aisle.id}`) : 'Nothing selected';
    document.querySelectorAll('[data-port-toggle]').forEach(button => { button.disabled = !node || node.type !== 'press'; button.classList.toggle('active', Boolean(node?.ports.includes(button.dataset.portToggle))); });
  }

  function togglePort(port) { const node = nodeById(selectedId); if (!node || node.type !== 'press') return; if (node.ports.includes(port)) { if (node.ports.length <= 1) return toast('A press needs at least one service node'); node.ports = node.ports.filter(item => item !== port); } else node.ports.push(port); renderAll(); toast(`${portLabel(port)} service node updated`); }
  function copySelected() { const node = nodeById(selectedId); const aisle = aisleById(selectedId); if (!node && !aisle) return; clipboardItem = { kind: node ? 'node' : 'aisle', data: clone(node || aisle) }; toast(`${node ? 'Press' : 'Aisle'} copied`); }
  function cutSelected() { const node = nodeById(selectedId); const aisle = aisleById(selectedId); if (!node && !aisle) return; copySelected(); if (node) { nodes = nodes.filter(item => item.id !== node.id); routeStops = routeStops.filter(stop => stop.id !== node.id); } else aisles = aisles.filter(item => item.id !== aisle.id); selectedId = null; renderAll(); toast(`${node ? 'Press' : 'Aisle'} cut`); }
  function pasteClipboard() { if (!clipboardItem) return toast('Clipboard is empty'); const data = clone(clipboardItem.data); const suffix = Date.now(); data.id = `${clipboardItem.kind}-${slug(data.label || data.id)}-${suffix}`; data.x = clamp((data.x || 300) + 32, 42, canvasSize.width - 42); data.y = clamp((data.y || 180) + 32, 70, canvasSize.height - 42); if (clipboardItem.kind === 'node') { data.label = `${data.label} copy`; nodes.push(data); } else { data.x = clamp((data.x || 300) + 32, 28, canvasSize.width - 28); data.y1 = clamp((data.y1 || 45) + 32, 30, 600); data.y2 = clamp((data.y2 || 650) + 32, data.y1 + 80, canvasSize.height - 25); aisles.push(data); } selectedId = data.id; renderAll(); toast(`${clipboardItem.kind === 'node' ? 'Press' : 'Aisle'} pasted`); }

  function nextPressLabel() { const used = new Set(nodes.filter(node => node.type === 'press').map(node => node.label)); return pressCatalog[activePlant].find(label => !used.has(label)) || `New-${used.size + 1}`; }
  function ensurePressOnMap(label) { let node = nodes.find(item => item.type === 'press' && item.plant === activePlant && item.label === label); if (node) return node; const row = rowFromLabel(label); const sameRow = nodes.filter(item => item.type === 'press' && item.row === row); const nodeId = `press-${activePlant}-${slug(label)}-${Date.now()}`; node = normalizeNode({ id: nodeId, label, type: 'press', plant: activePlant, row, x: rowX[row] || 415, y: clamp(95 + sameRow.length * 48, 85, 610), ports: ['front', 'back'] }); nodes.push(node); return node; }
  function locationKey(id, port) { return `${id}|${port || 'entry'}`; }
  function refreshPicker() {
    const used = new Set(routeStops.map(stop => locationKey(stop.id, stop.port))); const pressOptions = pressCatalog[activePlant].flatMap(label => { const node = nodes.find(item => item.type === 'press' && item.label === label); return ['front', 'back'].filter(port => !used.has(locationKey(node?.id || `catalog-${slug(label)}`, port))).map(port => `<option value="press|${esc(label)}|${port}">Press ${esc(label)} · ${portLabel(port)}${node ? '' : ' · add to map'}</option>`); }).join(''); const locationOptions = nodes.filter(node => node.type !== 'press' && node.ports.some(port => !used.has(locationKey(node.id, port)))).flatMap(node => node.ports.filter(port => !used.has(locationKey(node.id, port))).map(port => `<option value="node|${esc(node.id)}|${port}">${esc(node.label)} · ${portLabel(port)}</option>`)).join(''); $('stopPicker').innerHTML = `<option value="">Add a plant location...</option><optgroup label="${esc(plantDefinitions[activePlant].short)} presses">${pressOptions}</optgroup><optgroup label="Map landmarks and supermarket areas">${locationOptions}</optgroup>`;
  }
  function addRouteStop() { const value = $('stopPicker').value; if (!value) return; const [kind, rawId, port] = value.split('|'); const node = kind === 'press' ? ensurePressOnMap(rawId) : nodeById(rawId); if (!node) return; routeStops.push({ id: node.id, port, order: routeStops.length + 1 }); $('stopPicker').value = ''; renderAll(); toast(`${node.label} · ${portLabel(port)} added to route`); }

  function renderStopList() { const list = $('stopList'); list.innerHTML = routeStops.map((stop, index) => { const node = nodeById(stop.id); const location = node ? `${node.label} · ${portLabel(stop.port)}` : 'Unresolved location'; const instruction = node?.type === 'press' ? `Exchange finished parts for empty totes at the ${portLabel(stop.port).toLowerCase()}` : node?.type === 'area' ? 'Service this supermarket row or area' : node?.type === 'supermarket' ? 'Deliver finished parts and return with empty totes' : 'Route start'; return `<div class="stop-row ${selectedId === stop.id ? 'selected' : ''}"><span class="stop-number">${index + 1}</span><button class="stop-copy" data-select-stop="${stop.id}" type="button" style="border:0;background:none;color:inherit;text-align:left;padding:0"><strong>${esc(location)}</strong><small>${esc(instruction)}</small></button><span class="stop-actions"><button class="icon-btn" data-move-stop="up" data-stop-index="${index}" type="button" aria-label="Move stop up">↑</button><button class="icon-btn" data-move-stop="down" data-stop-index="${index}" type="button" aria-label="Move stop down">↓</button><button class="icon-btn" data-remove-stop="${index}" type="button" aria-label="Remove stop">×</button></span></div>`; }).join(''); $('stopCount').textContent = `${routeStops.length} stops`; updateRouteStatus(); list.querySelectorAll('[data-select-stop]').forEach(button => button.addEventListener('click', () => { selectedId = button.dataset.selectStop; renderStopList(); renderRouteMap(); })); list.querySelectorAll('[data-move-stop]').forEach(button => button.addEventListener('click', () => { const index = Number(button.dataset.stopIndex); const next = button.dataset.moveStop === 'up' ? index - 1 : index + 1; if (next < 0 || next >= routeStops.length) return; [routeStops[index], routeStops[next]] = [routeStops[next], routeStops[index]]; routeStops.forEach((stop, i) => { stop.order = i + 1; }); renderStopList(); renderRouteMap(); toast('Route order updated'); })); list.querySelectorAll('[data-remove-stop]').forEach(button => button.addEventListener('click', () => { routeStops.splice(Number(button.dataset.removeStop), 1); routeStops.forEach((stop, i) => { stop.order = i + 1; }); renderAll(); toast('Stop removed from route'); })); }
  function updateRouteStatus() { const unresolved = routeStops.filter(stop => !nodeById(stop.id)).length; $('routeStatusBar').classList.toggle('warning', !routeStops.length || unresolved); $('routeStatusLabel').textContent = !routeStops.length || unresolved ? 'Route needs attention' : 'Route is ready to publish'; $('routeStatusText').textContent = !routeStops.length ? 'Add a stop from the selected plant.' : unresolved ? `${unresolved} stop${unresolved === 1 ? '' : 's'} need a map location.` : `All stops are mapped in ${plantDefinitions[activePlant].short}.`; }

  function getPortPoint(node, port) { const half = node.h / 2; if (port === 'back') return { x: node.x, y: node.y + half + 8 }; return { x: node.x, y: node.y - half - 8 }; }
  function pathFor(from, to) { const segments = []; const fromPoint = getPortPoint(from.node, from.port); const toPoint = getPortPoint(to.node, to.port); const fromAisle = rowAisleX(from.node.row); const toAisle = rowAisleX(to.node.row); if (from.node.row === to.node.row) { segments.push({ type: 'vertical', x: fromAisle, y: Math.min(fromPoint.y, toPoint.y), size: Math.abs(fromPoint.y - toPoint.y) }); return segments; } const connector = (fromPoint.y + toPoint.y) / 2 > 390 ? 620 : (fromPoint.y + toPoint.y) / 2 < 230 ? 62 : 340; segments.push({ type: 'vertical', x: fromAisle, y: Math.min(fromPoint.y, connector), size: Math.abs(fromPoint.y - connector) }); segments.push({ type: 'horizontal', x: Math.min(fromAisle, toAisle), y: connector, size: Math.abs(fromAisle - toAisle) }); segments.push({ type: 'vertical', x: toAisle, y: Math.min(toPoint.y, connector), size: Math.abs(toPoint.y - connector) }); return segments; }
  function renderRouteMap() { const routeCanvas = $('routeCanvas'); const layers = mapBase(routeCanvas); routeCanvas.style.setProperty('--route-color', { red: '#ef4444', blue: '#38bdf8', green: '#22c55e' }[routeColor] || '#f97316'); const routeLocations = routeStops.map(stop => ({ node: nodeById(stop.id), port: stop.port })).filter(location => location.node); layers.nodesLayer.innerHTML = nodes.map(node => `<div class="map-node ${node.type} ${node.type === 'area' ? 'supermarket-area' : ''}" style="left:${node.x}px;top:${node.y}px;width:${node.w}px;height:${node.h}px;opacity:.45"><span>${esc(node.label)}</span><span class="node-type">${node.type === 'press' ? 'Press' : node.type === 'area' ? 'Supermarket area' : node.type === 'dock' ? 'Dock' : 'Supermarket'}</span></div>`).join(''); if (showRoutePath) { let segments = []; routeLocations.forEach((location, index) => { if (index) segments = segments.concat(pathFor(routeLocations[index - 1], location)); }); layers.routeLayer.innerHTML = segments.map(segment => segment.type === 'horizontal' ? `<div class="route-segment horizontal" style="left:${segment.x}px;top:${segment.y}px;width:${Math.max(segment.size, 5)}px"></div>` : `<div class="route-segment vertical" style="left:${segment.x}px;top:${segment.y}px;height:${Math.max(segment.size, 5)}px"></div>`).join(''); } routeLocations.forEach((location, index) => { const point = getPortPoint(location.node, location.port); const marker = document.createElement('div'); marker.className = `route-marker ${location.node.type === 'supermarket' || location.node.type === 'area' ? 'end' : ''}`; marker.style.left = `${point.x}px`; marker.style.top = `${point.y}px`; marker.textContent = String(index + 1); marker.title = `${location.node.label} · ${portLabel(location.port)}`; layers.routeLayer.appendChild(marker); }); }

  function renderAll() { renderMap(); renderInspector(); renderStopList(); refreshPicker(); renderRouteMap(); }
  function saveDraft() { savePlantDraft(); localStorage.setItem('ap-tugger-studio-v2', JSON.stringify({ activePlant, plantDrafts, routeName, routeColor })); toast('Studio draft saved on this device'); }
  function loadDraft() { try { const saved = JSON.parse(localStorage.getItem('ap-tugger-studio-v2')); if (saved?.plantDrafts) Object.assign(plantDrafts, saved.plantDrafts); activePlant = saved?.activePlant || 'ap4'; routeName = saved?.routeName || 'Red Route'; routeColor = saved?.routeColor || 'red'; } catch { /* Use the example map when no draft is available. */ } loadPlantDraft(activePlant); $('routeName').value = routeName; $('routeColor').value = routeColor; }
  function safeSvgMarkup(text) { const doc = new DOMParser().parseFromString(text, 'image/svg+xml'); const root = doc.documentElement; if (!root || root.nodeName.toLowerCase() !== 'svg' || doc.querySelector('parsererror')) throw new Error('Invalid SVG'); doc.querySelectorAll('script,foreignObject,[onload],[onclick],[onerror]').forEach(element => element.remove()); root.setAttribute('width', '100%'); root.setAttribute('height', '100%'); return new XMLSerializer().serializeToString(root); }
  async function importSvg(event) { const file = event.target.files?.[0]; if (!file) return; try { svgMarkup = safeSvgMarkup(await file.text()); renderAll(); toast('SVG loaded as visual background'); } catch { toast('That SVG could not be imported'); } event.target.value = ''; }
  function download(name, content, type) { const link = document.createElement('a'); link.href = URL.createObjectURL(new Blob([content], { type })); link.download = name; link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 500); }
  function exportTemplate() { const manifest = { format: 'ap-tugger-manifest', version: 2, plant: activePlant, map: { name: plantDefinitions[activePlant].label, viewBox: '0 0 850 690' }, objects: nodes, network: aisles, routes: [{ name: routeName, color: routeColor, stops: routeStops }] }; const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 850 690"><rect width="850" height="690" fill="#111821"/><g id="network-guides" opacity=".35">${aisles.map(aisle => `<path id="${aisle.id}" data-ap-type="aisle" d="M${aisle.x} ${aisle.y1}V${aisle.y2}" stroke="#38bdf8" stroke-width="${Math.max(2, aisle.w / 8)}"/>`).join('')}</g><g id="operational-markers">${nodes.map(node => `<g id="${node.id}" data-ap-type="${node.type}" data-row="${node.row}" transform="translate(${node.x - node.w / 2},${node.y - node.h / 2})"><rect width="${node.w}" height="${node.h}" rx="5" fill="none" stroke="#f97316"/><text x="${node.w / 2}" y="${node.h / 2 + 4}" text-anchor="middle" fill="#e6edf3" font-family="monospace" font-size="10">${esc(node.label)}</text></g>`).join('')}</g></svg>`; download(`${slug(plantDefinitions[activePlant].short)}-template.svg`, svg, 'image/svg+xml'); download(`${slug(plantDefinitions[activePlant].short)}.tugger.json`, JSON.stringify(manifest, null, 2), 'application/json'); toast('SVG template and manifest exported'); }

  setupChrome(); loadDraft(); renderAll();
})();
