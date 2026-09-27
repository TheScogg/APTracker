const ROOT_ID = 'ux-enhancements';

const getStops = () => [...document.querySelectorAll('[id^="node-elem-node-stop-"]')]
  .map((node) => {
    const number = node.id.replace('node-elem-node-stop-', '');
    const raw = node.textContent.trim();
    const name = raw.replace(new RegExp(`^${number}`), '').trim() || 'Next stop';
    return { name, number, id: node.id, node };
  }).filter((stop) => stop.number !== '20' && stop.number !== '23').sort((a, b) => Number(a.number) - Number(b.number)).slice(0, 23);

function mountEnhancements() {
  if (!document.body || document.getElementById(ROOT_ID)) return;
  const root = document.getElementById('root');
  if (!root || !root.children.length) return;

  const host = document.createElement('div');
  host.id = ROOT_ID;
  host.innerHTML = `
    <div class="ux-mode-switcher" role="group" aria-label="Workspace mode">
      <button type="button" data-mode="editor" aria-pressed="true">Editor</button>
      <button type="button" data-mode="driver" aria-pressed="false">Drive route</button>
    </div>
    <div class="ux-mobile-tools">
      <button type="button" class="ux-mobile-tools-toggle" data-mobile-tools-toggle aria-expanded="false" aria-controls="ux-mobile-tools-menu">☰ Tools</button>
      <div id="ux-mobile-tools-menu" class="ux-mobile-tools-menu" role="menu" hidden>
        <div class="ux-mobile-tools-heading">Editor tools</div>
        <button type="button" role="menuitem" data-mobile-tool-target="tool-connect">Connect aisle</button>
        <button type="button" role="menuitem" data-mobile-tool-target="tool-toggle-dir">Change direction</button>
        <button type="button" role="menuitem" data-mobile-tool-target="tool-add-junction">Add junction</button>
        <button type="button" role="menuitem" data-mobile-tool-target="tool-add-stop">Add stop</button>
        <div class="ux-mobile-tools-heading">View &amp; simulation</div>
        <button type="button" role="menuitem" data-mobile-tool-target="btn-focus-route">Focus route</button>
        <button type="button" role="menuitem" data-mobile-tool-target="btn-play-pause-sim">Play / pause simulation</button>
        <button type="button" role="menuitem" data-mobile-tool-target="btn-reset-sim">Reset simulation</button>
        <button type="button" role="menuitem" data-mobile-tool-target="btn-reset-zoom">Reset zoom</button>
      </div>
    </div>
    <div class="ux-save-state" role="status" aria-live="polite">Draft ready · local changes</div>
    <div class="ux-sync-status" role="status" aria-live="polite"><span class="ux-sync-indicator" data-sync-indicator aria-hidden="true"></span><strong data-sync-label>Online</strong><span data-sync-detail>All changes synced</span></div>
    <div class="ux-tool-help" role="status" aria-live="polite"></div>
    <section class="ux-build-palette" aria-label="SimCity build palette">
      <h2>Build palette</h2>
      <div class="ux-build-tools">
        <button type="button" data-build="select" aria-pressed="true">↖ Select</button>
        <button type="button" data-build="press">▦ Press</button>
        <button type="button" data-build="aisle">↔ Aisle</button>
        <button type="button" data-build="dropoff">↓ Drop-off</button>
        <button type="button" data-build="pickup">↑ Pickup</button>
        <button type="button" data-build="copy">⧉ Copy</button>
        <button type="button" data-build="paste">⧈ Paste</button>
        <button type="button" data-build="delete" data-danger>⌫ Delete</button>
      </div>
      <p class="ux-build-hint">Choose a tool, then click the floor. Copy/paste and Delete also work with Ctrl/Cmd+C, Ctrl/Cmd+V, and Delete.</p>
    </section>
    <section class="ux-press-inspector" hidden aria-label="Individual press editor">
      <h2>Press editor</h2>
      <label>Press code<input data-press-code></label>
      <label>Tonnage<input data-press-tonnage type="number" min="0"></label>
      <label>Part / job<input data-press-part></label>
      <button type="button" data-press-save>Save press</button>
    </section>
    <section class="ux-driver-panel" hidden aria-label="Driver route controls">
      <header><div><div class="ux-driver-kicker">Drive route · Red Route</div><h2 data-driver-stop>Next stop</h2></div><div class="ux-driver-progress" data-driver-progress>Stop 1 of 23</div><button class="ux-driver-close" type="button" aria-label="Close driver mode">×</button></header>
      <p class="ux-driver-instruction" data-driver-instruction>Follow the route to the next press. Exchange finished parts for empty totes.</p>
      <div class="ux-driver-map-cue" data-driver-map-cue role="status" aria-live="polite">Map highlight: next stop</div>
      <div class="ux-driver-meta"><div><strong data-driver-operation>Exchange</strong><span>Operation</span></div><div><strong>2 min</strong><span>Dwell</span></div><div><strong data-driver-direction>Follow blue route</strong><span>Guidance</span></div></div>
      <div class="ux-driver-actions" aria-label="Driver actions"><button class="ux-driver-complete" type="button" data-driver-complete aria-label="Mark arrival at this stop">✓ Mark arrived</button><button class="ux-driver-next" type="button" data-driver-next>Next stop</button><button class="ux-driver-report" type="button" data-driver-report>⚠ Report obstruction</button><button class="ux-driver-center" type="button" data-driver-center>Center on route</button></div>
    </section>`;
  document.body.append(host);

  // On floor devices the editor's full toolbar competes with the map. Keep
  // those controls available through one thumb-friendly Tools menu while
  // leaving the desktop toolbar unchanged.
  const installMobileTools = () => {
    const tools = host.querySelector('.ux-mobile-tools');
    if (!tools) return;
    const menu = tools.querySelector('.ux-mobile-tools-menu');
    const toggle = tools.querySelector('[data-mobile-tools-toggle]');
    const entries = [
      ['tool-connect', 'Connect aisle'],
      ['tool-toggle-dir', 'Change aisle direction'],
      ['tool-add-junction', 'Add junction'],
      ['tool-add-stop', 'Add stop'],
      ['btn-focus-route', 'Focus route'],
      ['btn-play-pause-sim', 'Play / pause simulation'],
      ['btn-reset-sim', 'Reset simulation'],
      ['btn-reset-zoom', 'Reset zoom']
    ];
    const isMobile = () => window.matchMedia?.('(max-width: 900px)').matches ?? false;
    entries.forEach(([id, label]) => {
      const source = document.getElementById(id);
      const item = menu.querySelector(`[data-mobile-tool-target="${id}"]`);
      if (item) {
        item.disabled = !source;
        item.setAttribute('aria-label', label);
        if (!item.dataset.bound) {
          item.dataset.bound = 'true';
          item.addEventListener('click', () => {
            document.getElementById(item.dataset.mobileToolTarget)?.click();
            menu.hidden = true;
            toggle.setAttribute('aria-expanded', 'false');
          });
        }
      }
      if (source) {
        source.classList.add('ux-mobile-tool-source');
        source.dataset.uxMobileToolSource = 'true';
        if (source.dataset.uxOriginalTabindex === undefined) source.dataset.uxOriginalTabindex = String(source.tabIndex);
        source.setAttribute('aria-hidden', String(isMobile()));
        source.tabIndex = isMobile() ? -1 : Number(source.dataset.uxOriginalTabindex || 0);
      }
    });
  };
  host.querySelector('.ux-mobile-tools-toggle')?.addEventListener('click', (event) => {
    event.stopPropagation();
    const toggle = event.currentTarget;
    const menu = host.querySelector('.ux-mobile-tools-menu');
    const open = menu.hidden;
    menu.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    if (open) menu.querySelector('button:not(:disabled)')?.focus();
  });
  document.addEventListener('click', (event) => {
    const tools = host.querySelector('.ux-mobile-tools');
    if (tools && !tools.contains(event.target)) {
      const menu = tools.querySelector('.ux-mobile-tools-menu');
      const toggle = tools.querySelector('[data-mobile-tools-toggle]');
      if (menu && !menu.hidden) { menu.hidden = true; toggle?.setAttribute('aria-expanded', 'false'); }
    }
  }, true);
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    const menu = host.querySelector('.ux-mobile-tools-menu');
    const toggle = host.querySelector('[data-mobile-tools-toggle]');
    if (menu && !menu.hidden) { menu.hidden = true; toggle?.setAttribute('aria-expanded', 'false'); toggle?.focus(); }
  });
  installMobileTools();
  const mobileToolsObserver = new MutationObserver(installMobileTools);
  mobileToolsObserver.observe(document.getElementById('root'), { childList: true, subtree: true });
  window.addEventListener('resize', installMobileTools, { passive: true });

  // Keep the floor map usable on touch devices. The editor already owns the
  // drag/zoom state; this layer only opts the map into pointer gestures and
  // adds a non-blocking hint so the browser does not steal a map swipe for
  // page scrolling.
  const installTouchMapAffordance = () => {
    const stage = document.getElementById('factory-svg-stage') || document.querySelector('#root main svg');
    if (!stage || stage.dataset.uxTouchReady) return;
    stage.dataset.uxTouchReady = 'true';
    stage.style.touchAction = 'none';
    stage.style.overscrollBehavior = 'contain';
    stage.setAttribute('aria-label', stage.getAttribute('aria-label') || 'Interactive factory floor map');

    // Bridge touch pointers to the editor's existing mouse-wheel and drag
    // handlers. This keeps the React map state as the single source of truth
    // while adding one-finger pan and two-finger pinch on phones/tablets.
    if (!stage.dataset.uxGestureReady) {
      stage.dataset.uxGestureReady = 'true';
      const pointers = new Map();
      let pan = null;
      let pinch = null;
      const svgTarget = () => stage.querySelector('svg') || stage;
      const backgroundTarget = () => stage.querySelector('#grid-background') || svgTarget();
      const emitMouse = (type, point, buttons = 1) => {
        const target = backgroundTarget();
        target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: point.x, clientY: point.y, button: 0, buttons, view: window }));
      };
      const emitWheel = (point, deltaY) => {
        const target = stage;
        target.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: point.x, clientY: point.y, deltaY, deltaMode: 0, view: window }));
      };
      const distance = (a, b) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      const midpoint = (a, b) => ({ x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 });
      const isInteractive = (target) => target?.closest?.('button,a,input,textarea,select,[role="button"],[data-build]');
      const isMapSurface = (target) => target === stage || target?.tagName?.toLowerCase() === 'svg' || target?.id === 'grid-background';
      stage.addEventListener('pointerdown', (event) => {
        if (event.pointerType === 'mouse' || isInteractive(event.target) || !isMapSurface(event.target)) return;
        pointers.set(event.pointerId, { clientX: event.clientX, clientY: event.clientY });
        stage.setPointerCapture?.(event.pointerId);
        if (pointers.size === 1) {
          pan = { start: { x: event.clientX, y: event.clientY }, moved: false };
          emitMouse('mousedown', pan.start, 1);
        } else if (pointers.size === 2) {
          const points = [...pointers.values()];
          if (pan) emitMouse('mouseup', points[0], 0);
          pan = null;
          pinch = { distance: distance(points[0], points[1]) || 1 };
        }
      }, { passive: false });
      stage.addEventListener('pointermove', (event) => {
        if (!pointers.has(event.pointerId)) return;
        event.preventDefault();
        pointers.set(event.pointerId, { clientX: event.clientX, clientY: event.clientY });
        const points = [...pointers.values()];
        if (points.length >= 2) {
          const nextDistance = distance(points[0], points[1]) || 1;
          if (pinch) {
            const ratio = nextDistance / pinch.distance;
            if (Math.abs(ratio - 1) > 0.025) {
              emitWheel(midpoint(points[0], points[1]), ratio > 1 ? -55 : 55);
              pinch.distance = nextDistance;
            }
          }
          return;
        }
        if (pan) {
          const point = points[0];
          const moved = Math.hypot(point.clientX - pan.start.x, point.clientY - pan.start.y) > 4;
          pan.moved ||= moved;
          emitMouse('mousemove', point, 1);
        }
      }, { passive: false });
      const endPointer = (event) => {
        if (!pointers.has(event.pointerId)) return;
        pointers.delete(event.pointerId);
        if (pointers.size === 0) {
          if (pan) emitMouse('mouseup', { x: event.clientX, y: event.clientY }, 0);
          pan = null; pinch = null;
        } else if (pointers.size === 1) {
          pinch = null;
          const point = [...pointers.values()][0];
          pan = { start: { x: point.clientX, y: point.clientY }, moved: false };
          emitMouse('mousedown', pan.start, 1);
        }
        stage.releasePointerCapture?.(event.pointerId);
      };
      stage.addEventListener('pointerup', endPointer, { passive: false });
      stage.addEventListener('pointercancel', endPointer, { passive: false });
    }
    if (!host.querySelector('.ux-touch-hint')) {
      const hint = document.createElement('div');
      hint.className = 'ux-touch-hint';
      hint.setAttribute('role', 'status');
      hint.textContent = 'Touch map: drag to pan · pinch to zoom';
      host.append(hint);
      window.setTimeout(() => hint.classList.add('is-ready'), 120);
    }
  };
  installTouchMapAffordance();
  const touchMapObserver = new MutationObserver(installTouchMapAffordance);
  touchMapObserver.observe(document.getElementById('root'), { childList: true, subtree: true });

  // On floor-sized screens, keep the route directory available without
  // covering the map. The drawer owns its expanded/collapsed state; the
  // underlying editor sidebar remains untouched on desktop.
  const installMobileDrawer = () => {
    const sidebar = document.querySelector('#root aside.w-80, #root aside.md\\:w-96, #root aside');
    if (!sidebar || sidebar.dataset.uxDrawerReady) return;
    sidebar.dataset.uxDrawerReady = 'true';
    sidebar.classList.add('ux-mobile-drawer', 'is-collapsed');
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'ux-drawer-toggle';
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-controls', sidebar.id || 'route-editor-sidebar');
    toggle.textContent = '⌃  Route details';
    if (!sidebar.id) sidebar.id = 'route-editor-sidebar';
    sidebar.insertBefore(toggle, sidebar.firstChild);
    const setDrawer = (expanded) => {
      sidebar.classList.toggle('is-expanded', expanded);
      sidebar.classList.toggle('is-collapsed', !expanded);
      toggle.setAttribute('aria-expanded', String(expanded));
      toggle.textContent = expanded ? '⌄  Hide route details' : '⌃  Route details';
    };
    toggle.addEventListener('click', () => setDrawer(sidebar.classList.contains('is-collapsed')));
    sidebar.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && sidebar.classList.contains('is-expanded')) {
        event.preventDefault(); setDrawer(false); toggle.focus();
      }
    });
  };
  installMobileDrawer();
  const drawerObserver = new MutationObserver(installMobileDrawer);
  drawerObserver.observe(document.getElementById('root'), { childList: true, subtree: true });

  // Give drivers a compact, searchable stop list in the mobile drawer. The
  // production sidebar remains untouched on desktop; this panel is a mobile
  // affordance that mirrors the stop nodes already rendered on the map.
  const installRouteDirectoryCards = () => {
    const sidebar = document.querySelector('#root aside.ux-mobile-drawer, #root aside.w-80, #root aside.md\\:w-96');
    if (!sidebar) return;
    let panel = sidebar.querySelector('.ux-route-summary');
    if (!panel) {
      panel = document.createElement('section');
      panel.className = 'ux-route-summary';
      panel.setAttribute('aria-label', 'Mobile route stops');
      panel.innerHTML = `<div class="ux-route-summary-head"><div><strong>Route stops</strong><span data-route-summary-count>Loading stops…</span></div><span class="ux-route-summary-badge">LIVE</span></div><label class="ux-route-search"><span class="sr-only">Search route stops</span><input type="search" data-route-search placeholder="Search stops…" autocomplete="off"></label><div class="ux-route-cards" data-route-cards role="list"></div>`;
      const toggle = sidebar.querySelector('.ux-drawer-toggle');
      toggle ? toggle.after(panel) : sidebar.prepend(panel);
    }
    const cards = panel.querySelector('[data-route-cards]');
    const search = panel.querySelector('[data-route-search]');
    const count = panel.querySelector('[data-route-summary-count]');
    const render = () => {
      if (!cards) return;
      const stops = getStops();
      const query = (search?.value || '').trim().toLowerCase();
      const visible = stops.filter((stop) => `${stop.number} ${stop.name}`.toLowerCase().includes(query));
      const activeIndex = Math.max(0, Number(localStorage.getItem('ap-driver-stop-index') || 0));
      const signature = `${query}|${activeIndex}|${stops.map((stop) => `${stop.number}:${stop.name}`).join('|')}`;
      if (panel.dataset.uxRouteSignature === signature) return;
      panel.dataset.uxRouteSignature = signature;
      if (count) count.textContent = `${stops.length} stops · ${visible.length} shown`;
      cards.innerHTML = visible.length ? visible.map((stop, index) => {
        const routeIndex = stops.findIndex((item) => item.number === stop.number);
        const state = routeIndex < activeIndex ? 'complete' : routeIndex === activeIndex ? 'next' : 'planned';
        const stateLabel = state === 'complete' ? 'Complete' : state === 'next' ? 'Next stop' : 'Planned';
        return `<button type="button" class="ux-route-card is-${state}" role="listitem" data-route-stop="${stop.number}" aria-label="Focus stop ${stop.number}, ${stop.name}. ${stateLabel}"><span class="ux-route-card-number">${stop.number}</span><span class="ux-route-card-copy"><strong>${stop.name}</strong><small>Stop ${routeIndex + 1} · Exchange · 2 min</small></span><span class="ux-route-card-status">${stateLabel}</span><span class="ux-route-card-focus" aria-hidden="true">⌖</span></button>`;
      }).join('') : '<p class="ux-route-empty">No stops match that search.</p>';
      cards.querySelectorAll('[data-route-stop]').forEach((card) => card.addEventListener('click', () => {
        const target = document.getElementById(`node-elem-node-stop-${card.dataset.routeStop}`);
        if (!target) return;
        target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
        target.scrollIntoView?.({ block: 'center', inline: 'center', behavior: 'smooth' });
        target.focus?.({ preventScroll: true });
        panel.closest('aside')?.classList.remove('is-expanded');
        panel.closest('aside')?.classList.add('is-collapsed');
        panel.closest('aside')?.querySelector('.ux-drawer-toggle')?.setAttribute('aria-expanded', 'false');
      }));
    };
    if (!panel.dataset.uxRouteBound) {
      panel.dataset.uxRouteBound = 'true';
      search?.addEventListener('input', render);
    }
    render();
  };
  installRouteDirectoryCards();
  const routeCardsObserver = new MutationObserver(installRouteDirectoryCards);
  routeCardsObserver.observe(document.getElementById('root'), { childList: true, subtree: true });

  let mode = 'editor';
  let stopIndex = Number(localStorage.getItem('ap-driver-stop-index') || 0);
  const driver = host.querySelector('.ux-driver-panel');
  const stopTitle = host.querySelector('[data-driver-stop]');
  const progress = host.querySelector('[data-driver-progress]');
  const instruction = host.querySelector('[data-driver-instruction]');
  const mapCue = host.querySelector('[data-driver-map-cue]');
  const saveState = host.querySelector('.ux-save-state');
  const syncStatus = host.querySelector('.ux-sync-status');
  const syncLabel = host.querySelector('[data-sync-label]');
  const syncDetail = host.querySelector('[data-sync-detail]');
  const syncIndicator = host.querySelector('[data-sync-indicator]');
  const toolHelp = host.querySelector('.ux-tool-help');
  let syncQueue = Math.max(0, Number(localStorage.getItem('ap-driver-sync-queue') || 0) || 0);
  let syncTimer = null;
  let lastSync = localStorage.getItem('ap-driver-last-sync') || '';
  const renderSyncStatus = (detail) => {
    const online = navigator.onLine !== false;
    syncStatus.dataset.state = online ? 'online' : 'offline';
    syncLabel.textContent = online ? 'Online' : 'Offline';
    syncIndicator.title = online ? 'Connection available' : 'Offline: changes saved on this device';
    syncDetail.textContent = detail || (syncQueue ? `${syncQueue} update${syncQueue === 1 ? '' : 's'} queued${lastSync ? ` · Last sync ${lastSync}` : ''}` : (lastSync ? `All changes synced · ${lastSync}` : 'All changes synced'));
  };
  const drainSyncQueue = () => {
    if (navigator.onLine === false || !syncQueue || syncTimer) return;
    renderSyncStatus(`Syncing ${syncQueue} update${syncQueue === 1 ? '' : 's'}…`);
    syncTimer = setTimeout(() => {
      syncQueue = 0;
      lastSync = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
      localStorage.setItem('ap-driver-sync-queue', '0');
      localStorage.setItem('ap-driver-last-sync', lastSync);
      syncTimer = null;
      renderSyncStatus();
    }, 850);
  };
  const queueSyncUpdate = (label) => {
    syncQueue += 1;
    localStorage.setItem('ap-driver-sync-queue', String(syncQueue));
    renderSyncStatus(navigator.onLine === false ? `${syncQueue} update${syncQueue === 1 ? '' : 's'} queued · saved locally` : `${label} queued for sync`);
    drainSyncQueue();
  };
  window.addEventListener('offline', () => renderSyncStatus(`${syncQueue || 0} update${syncQueue === 1 ? '' : 's'} queued · saved locally`));
  window.addEventListener('online', () => { renderSyncStatus(syncQueue ? `Back online · ${syncQueue} update${syncQueue === 1 ? '' : 's'} queued` : 'Connection restored'); drainSyncQueue(); });
  renderSyncStatus();
  drainSyncQueue();
  let selectedElementId = null;
  let copiedElement = null;
  let selectedBay = null;
  const pressInspector = host.querySelector('.ux-press-inspector');
  const refreshPressInspector = () => {
    const api = getEditorApi();
    const row = selectedBay && api.plan?.pressRows?.find((item) => item.id === selectedBay.rowId);
    const bay = row?.bays?.find((item) => item.id === selectedBay.bayId);
    if (!bay) { pressInspector.hidden = true; return; }
    pressInspector.hidden = false;
    host.querySelector('[data-press-code]').value = bay.pressCode || '';
    host.querySelector('[data-press-tonnage]').value = bay.tonnage || '';
    host.querySelector('[data-press-part]').value = bay.currentPart || '';
  };
  host.querySelector('[data-press-save]').addEventListener('click', () => {
    const api = getEditorApi();
    if (!selectedBay || !api.onUpdatePressBay) return;
    api.onUpdatePressBay(selectedBay.rowId, selectedBay.bayId, {
      pressCode: host.querySelector('[data-press-code]').value.trim(),
      tonnage: Number(host.querySelector('[data-press-tonnage]').value) || 0,
      currentPart: host.querySelector('[data-press-part]').value.trim()
    });
    notify('Press updated.');
    refreshPressInspector();
  });

  const getEditorApi = () => {
    if (globalThis.__AP_EDITOR_API) return { onAddPressRowAt: globalThis.__AP_EDITOR_API.addPress, onDuplicatePress: globalThis.__AP_EDITOR_API.duplicatePress, onAddNodeAt: globalThis.__AP_EDITOR_API.addNode, onAddArea: globalThis.__AP_EDITOR_API.addArea, onAddSegment: globalThis.__AP_EDITOR_API.addSegment, onDeleteSegment: globalThis.__AP_EDITOR_API.deleteSegment, onDeletePress: globalThis.__AP_EDITOR_API.deletePress, onDuplicateNode: globalThis.__AP_EDITOR_API.duplicateNode, onDeleteNode: globalThis.__AP_EDITOR_API.deleteNode, onDuplicateSegment: globalThis.__AP_EDITOR_API.duplicateSegment, onUpdatePressBay: globalThis.__AP_EDITOR_API.updatePressBay, plan: globalThis.__AP_EDITOR_API.getPlan?.() };
    const rootNode = document.getElementById('root');
    const fiberKey = rootNode && Object.keys(rootNode).find((key) => key.startsWith('__reactFiber$'));
    const fiber = fiberKey ? rootNode[fiberKey] : null;
    const seen = new WeakSet();
    const api = {};
    const visit = (node, depth = 0) => {
      if (!node || depth > 80 || seen.has(node)) return;
      seen.add(node);
      const props = node.memoizedProps;
      if (props && typeof props === 'object') {
        ['onAddPressRowAt', 'onAddNodeAt', 'onAddSegment', 'onDeleteSegment', 'onUpdatePressRowPosition', 'onUpdateNodePosition'].forEach((key) => {
          if (!api[key] && typeof props[key] === 'function') api[key] = props[key];
        });
        if (!api.plan && props.plan && Array.isArray(props.plan.nodes)) api.plan = props.plan;
      }
      visit(node.child, depth + 1); visit(node.sibling, depth + 1);
    };
    visit(fiber);
    return api;
  };
  const notify = (message) => { saveState.textContent = message; toolHelp.textContent = message; toolHelp.classList.add('is-visible'); setTimeout(() => toolHelp.classList.remove('is-visible'), 2600); };
  const activeBuild = (name) => host.querySelectorAll('[data-build]').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.build === name)));
  const place = (type) => {
    const api = getEditorApi();
    if (type === 'press' && api.onAddPressRowAt) { api.onAddPressRowAt(280, 180); setTimeout(() => { selectedElementId = getEditorApi().plan?.pressRows?.at(-1)?.id || null; }, 60); notify('Press added. Select it to move or copy it.'); return; }
    if ((type === 'dropoff' || type === 'pickup') && (api.onAddArea || api.onAddNodeAt)) { (api.onAddArea || api.onAddNodeAt)(280, 180, type === 'pickup' ? 'pickup' : 'dropoff'); setTimeout(() => { selectedElementId = getEditorApi().plan?.nodes?.at(-1)?.id || null; }, 60); notify(`${type === 'dropoff' ? 'Drop-off' : 'Pickup'} area added. Review its details in the inspector.`); return; }
    if (type === 'aisle') { document.getElementById('tool-connect')?.click(); notify('Aisle tool active: click a start node, then an end node.'); return; }
    if (type === 'select') { document.getElementById('tool-select')?.click(); notify('Select a press, stop, or aisle.'); return; }
  };
  const copySelection = () => {
    const api = getEditorApi();
    if (!selectedElementId || !api.plan) { notify('Select a press, stop, or aisle before copying.'); return; }
    const source = api.plan.pressRows?.find((item) => item.id === selectedElementId) || api.plan.nodes?.find((item) => item.id === selectedElementId) || api.plan.segments?.find((item) => item.id === selectedElementId);
    if (!source) { notify('Select a mapped element before copying.'); return; }
    copiedElement = structuredClone(source); notify(`Copied ${source.name || 'element'} to the build palette.`);
  };
  const pasteSelection = () => {
    const api = getEditorApi();
    if (!copiedElement) { notify('Nothing copied yet. Select an element and choose Copy.'); return; }
    if (copiedElement.rowCode && api.onDuplicatePress) { api.onDuplicatePress(copiedElement.id); notify('Press pasted with a safe offset.'); return; }
    if (copiedElement.type && api.onDuplicateNode) { api.onDuplicateNode(copiedElement.id); notify('Area pasted with a safe offset.'); return; }
    if (copiedElement.sourceNodeId && api.onDuplicateSegment) { api.onDuplicateSegment(copiedElement.id); notify('Aisle pasted with the same endpoints.'); return; }
    notify('This element cannot be pasted here.');
  };
  const deleteSelection = () => {
    const api = getEditorApi();
    if (selectedElementId && api.plan?.pressRows?.some((item) => item.id === selectedElementId) && api.onDeletePress) { api.onDeletePress(selectedElementId); notify('Press deleted. Use Undo to restore it.'); return; }
    if (selectedElementId && api.plan?.nodes?.some((item) => item.id === selectedElementId) && api.onDeleteNode) { api.onDeleteNode(selectedElementId); notify('Area deleted. Use Undo to restore it.'); return; }
    if (selectedElementId && api.onDeleteSegment && api.plan?.segments?.some((item) => item.id === selectedElementId)) { api.onDeleteSegment(selectedElementId); notify('Aisle deleted. Use Undo to restore it.'); return; }
    const deleteButton = [...document.querySelectorAll('button')].find((button) => /Delete Aisle Segment/i.test(button.textContent));
    if (deleteButton) { deleteButton.click(); notify('Aisle deleted. Use Undo to restore it.'); return; }
    notify('Select an aisle or press before deleting.');
  };
  host.querySelectorAll('[data-build]').forEach((button) => button.addEventListener('click', () => {
    const type = button.dataset.build; activeBuild(type);
    if (type === 'copy') copySelection(); else if (type === 'paste') pasteSelection(); else if (type === 'delete') deleteSelection(); else place(type);
  }));
  const rememberSelection = (event) => {
    const candidates = [event.target, ...(event.composedPath?.() || [])];
    const target = candidates.find((item) => item?.id && /^(node-elem-|press-row-|seg-)/.test(item.id));
    if (target) selectedElementId = target.id.replace('node-elem-', '');
    const bayTarget = candidates.find((item) => item?.id?.startsWith('press-bay-'));
    if (bayTarget) {
      const rowTarget = candidates.find((item) => item?.id?.startsWith('press-row-')) || bayTarget.closest?.('[id^=\"press-row-\"]');
      if (rowTarget) selectedElementId = rowTarget.id.replace('press-row-', '');
      selectedBay = { rowId: rowTarget?.id?.replace('press-row-', ''), bayId: bayTarget.id.replace('press-bay-', '') };
      refreshPressInspector();
    }
  };
  document.addEventListener('pointerdown', rememberSelection, true);
  document.addEventListener('click', rememberSelection, true);
  const bindSelectionTargets = () => document.querySelectorAll('[id^="node-elem-"], [id^="press-row-"], [id^="press-bay-"], [id^="seg-"]').forEach((element) => {
    if (element.dataset.uxSelectionBound) return;
    element.dataset.uxSelectionBound = 'true';
    element.setAttribute('role', 'button');
    element.setAttribute('tabindex', '0');
    if (!element.getAttribute('aria-label')) {
      const kind = element.id.startsWith('press-bay-') ? 'Press bay' : element.id.startsWith('press-row-') ? 'Press row' : element.id.startsWith('node-elem-') ? 'Route stop' : 'Aisle segment';
      element.setAttribute('aria-label', `${kind} ${element.textContent.trim().replace(/\s+/g, ' ').slice(0, 80) || element.id}`);
    }
    element.addEventListener('click', () => { selectedElementId = element.id.replace('node-elem-', ''); }, true);
    element.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
    });
  });
  bindSelectionTargets();
  new MutationObserver(bindSelectionTargets).observe(document.getElementById('root'), { childList: true, subtree: true });

  const highlightDriverStop = (stop, active) => {
    document.querySelectorAll('[id^="node-elem-node-stop-"]').forEach((node) => {
      node.classList.remove('ux-driver-current-stop', 'ux-driver-focus-pulse');
      node.removeAttribute('data-driver-stop-current');
      node.removeAttribute('aria-current');
    });
    if (!active || !stop?.node) return;
    stop.node.classList.add('ux-driver-current-stop');
    stop.node.dataset.driverStopCurrent = 'true';
    stop.node.setAttribute('aria-current', 'step');
  };
  const updateDriver = () => {
    const stops = getStops();
    const stop = stops[stopIndex] || { name: 'Route complete', number: '✓' };
    const isComplete = stop.name === 'Route complete';
    stopTitle.textContent = isComplete ? stop.name : `Press ${stop.name}`;
    progress.textContent = isComplete ? 'All stops complete' : `Stop ${stopIndex + 1} of ${Math.max(stops.length, 23)}`;
    instruction.textContent = isComplete ? 'Route complete. Return to tugger staging and sync your run.' : `Exchange finished parts for empty totes at Press ${stop.name}. Confirm the stop when the tugger is safely parked.`;
    mapCue.textContent = isComplete ? 'Map highlight: route complete' : `Map highlight: stop ${stopIndex + 1} · ${stop.name}`;
    highlightDriverStop(stop, mode === 'driver');
  };
  const setMode = (next) => {
    mode = next;
    document.body.classList.toggle('ux-driver-mode', mode === 'driver');
    driver.hidden = mode !== 'driver';
    host.querySelectorAll('[data-mode]').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.mode === mode)));
    updateDriver();
  };
  host.querySelectorAll('[data-mode]').forEach((button) => button.addEventListener('click', () => setMode(button.dataset.mode)));
  host.querySelector('.ux-driver-close').addEventListener('click', () => setMode('editor'));
  host.querySelector('[data-driver-next]').addEventListener('click', () => { stopIndex = Math.min(stopIndex + 1, 22); localStorage.setItem('ap-driver-stop-index', String(stopIndex)); updateDriver(); installRouteDirectoryCards(); });
  host.querySelector('[data-driver-complete]').addEventListener('click', () => { queueSyncUpdate('Arrival'); saveState.textContent = 'Stop acknowledged · ready for next'; host.querySelector('[data-driver-next]').focus(); });
  host.querySelector('[data-driver-report]').addEventListener('click', () => { queueSyncUpdate('Obstruction report'); saveState.textContent = 'Obstruction report queued · sync when online'; });
  host.querySelector('[data-driver-center]').addEventListener('click', () => {
    document.getElementById('btn-focus-route')?.click();
    const stop = getStops()[stopIndex];
    if (stop?.node) {
      stop.node.classList.remove('ux-driver-focus-pulse');
      requestAnimationFrame(() => stop.node.classList.add('ux-driver-focus-pulse'));
    }
    saveState.textContent = stop ? `Centered on Press ${stop.name}` : 'Route focused on map';
  });
  const labels = { 'tool-select': 'Select first, then drag after the object is highlighted.', 'tool-connect': 'Connect mode: choose a start node, then an end node. Press Escape to cancel.', 'tool-toggle-dir': 'Direction mode: click an aisle to cycle travel direction. Check the visible arrow and text.', 'tool-add-junction': 'Junction mode: click an empty floor location. Press Escape to cancel.', 'tool-add-stop': 'Stop mode: click an empty floor location, then review the stop details.' };
  Object.entries(labels).forEach(([id, message]) => document.getElementById(id)?.addEventListener('click', () => { toolHelp.textContent = message; toolHelp.classList.add('is-visible'); }));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') { document.getElementById('tool-select')?.click(); toolHelp.classList.remove('is-visible'); activeBuild('select'); }
    if (event.key === 'd' && !event.metaKey && !event.ctrlKey && document.activeElement?.tagName !== 'INPUT') setMode(mode === 'driver' ? 'editor' : 'driver');
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'c') { event.preventDefault(); copySelection(); }
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'v') { event.preventDefault(); pasteSelection(); }
    if (event.key === 'Delete' && document.activeElement?.tagName !== 'INPUT') { event.preventDefault(); deleteSelection(); }
  });
  document.querySelectorAll('button').forEach((button) => { if (!button.getAttribute('aria-label') && button.title) button.setAttribute('aria-label', button.title); });
}

const observer = new MutationObserver(mountEnhancements);
observer.observe(document.documentElement, { childList: true, subtree: true });
mountEnhancements();
