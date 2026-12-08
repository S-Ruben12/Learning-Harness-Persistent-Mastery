// LearnHarness-styled Mastery view: folder table, interactive mastery graph with 0/5–★ 5/5 node badges, and detail inspector.
const SVG = 'http://www.w3.org/2000/svg';
const ICONS = {
  chevron: ['M9 18l6-6-6-6'],
  book: ['M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20'],
  bookOpen: ['M12 7v14', 'M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z'],
  refresh: ['M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8', 'M21 3v5h-5', 'M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16', 'M8 16H3v5'],
  fileText: ['M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z', 'M14 2v4a2 2 0 0 0 2 2h4', 'M10 9H8', 'M16 13H8', 'M16 17H8'],
  braces: ['M8 3H7a2 2 0 0 0-2 2v5a2 2 0 0 1-2 2 2 2 0 0 1 2 2v5c0 1.1.9 2 2 2h1', 'M16 21h1a2 2 0 0 0 2-2v-5c0-1.1.9-2 2-2a2 2 0 0 1-2-2V5a2 2 0 0 0-2-2h-1'],
  close: ['M18 6 6 18', 'm6 6 12 12'],
  list: ['M8 6h13', 'M8 12h13', 'M8 18h13', 'M3 6h.01', 'M3 12h.01', 'M3 18h.01'],
  graph: ['M6 6m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0', 'M18 6m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0', 'M12 18m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0', 'M8 6h8', 'M7.2 7.6l3.6 8.8', 'M16.8 7.6l-3.6 8.8'],
  dot: [],
};
function icon(name, cls = 'lhm-icon') {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('fill', 'none'); svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2'); svg.setAttribute('stroke-linecap', 'round'); svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('class', cls);
  if (name === 'dot') { const c = document.createElementNS(SVG, 'circle'); c.setAttribute('cx', '12'); c.setAttribute('cy', '12'); c.setAttribute('r', '3'); svg.append(c); }
  for (const d of ICONS[name]) { const p = document.createElementNS(SVG, 'path'); p.setAttribute('d', d); svg.append(p); }
  return svg;
}
const el = (tag, text, cls) => {
  const node = document.createElement(tag);
  if (text !== undefined && text !== null) node.textContent = text;
  if (cls) node.className = cls;
  return node;
};
const day = v => (v === null || v === undefined || !Number.isFinite(v)) ? '—' : new Date(v).toISOString().slice(0, 10);
const LABELS = ['Unassessed', 'Novice', 'Developing', 'Competent', 'Proficient', 'Mastery'];
const scoreText = n => {
  if (!Number.isInteger(n.level)) return '0/5';
  return n.level === 5 ? '★ 5/5' : `${n.level}/5`;
};
const levelText = n => {
  if (!Number.isInteger(n.level)) return '0/5 Unassessed';
  return `${n.level === 5 ? '★ ' : ''}${n.level}/5 ${n.label || LABELS[n.level]}`;
};
const scorePill = n => {
  const pill = el('span', scoreText(n), `lhm-score-pill lhm-level-${n.level ?? 0}`);
  pill.title = levelText(n);
  return pill;
};
const MODES = { recall: 'Recall', discrimination: 'Discrimination', application: 'Application', explanation: 'Explanation', transfer: 'Transfer', composition: 'Composition', diagnosis: 'Diagnosis' };

export function mountGraphView(ctx, container, signal) {
  const page = el('section', undefined, 'lh-mastery');
  const bar = el('div', undefined, 'lhm-bar');
  const search = el('input'); search.type = 'search'; search.placeholder = 'Search topics and nodes'; search.setAttribute('aria-label', 'Search learning nodes');
  const dueLabel = el('label', undefined, 'lhm-toggle'), due = el('input'); due.type = 'checkbox'; due.name = 'due';
  dueLabel.append(due, el('span', 'Due for review'));

  const viewSwitch = el('div', undefined, 'lhm-view-switch');
  viewSwitch.setAttribute('role', 'group');
  viewSwitch.setAttribute('aria-label', 'Display mode');
  const listBtn = el('button', undefined, 'lhm-switch-btn lhm-active');
  listBtn.type = 'button'; listBtn.dataset.view = 'list'; listBtn.setAttribute('aria-pressed', 'true');
  listBtn.append(icon('list'), el('span', 'List'));
  const graphBtn = el('button', undefined, 'lhm-switch-btn');
  graphBtn.type = 'button'; graphBtn.dataset.view = 'graph'; graphBtn.setAttribute('aria-pressed', 'false');
  graphBtn.append(icon('graph'), el('span', 'Graph'));
  viewSwitch.append(listBtn, graphBtn);

  const status = el('span', '', 'lhm-status'); status.setAttribute('role', 'status');
  const tools = el('div', undefined, 'lhm-tools');
  bar.append(search, dueLabel, viewSwitch, status, tools);
  const layout = el('div', undefined, 'lhm-layout');
  const table = el('div', undefined, 'lhm-table');
  const header = el('div', undefined, 'lhm-header');
  header.append(el('span', 'Name', 'lhm-grow'), el('span', 'Mastery', 'lhm-cell lhm-w-mastery'), el('span', 'Nodes', 'lhm-cell lhm-w-count'), el('span', 'Last studied', 'lhm-cell lhm-w-date'));
  const body = el('div', undefined, 'lhm-body');
  table.append(header, body);
  const graphPane = el('div', undefined, 'lhm-graph-pane');
  graphPane.hidden = true;
  const graphControls = el('div', undefined, 'lhm-graph-controls');
  const graphTopicSearch = el('input', undefined, 'lhm-graph-topic-search');
  graphTopicSearch.type = 'search';
  graphTopicSearch.placeholder = 'Filter by graph / topic…';
  graphTopicSearch.setAttribute('aria-label', 'Filter graph by topic name');
  const graphTopicList = el('datalist'); graphTopicList.id = 'lhm-graph-topics-list';
  graphTopicSearch.setAttribute('list', graphTopicList.id);
  const zoomBox = el('div', undefined, 'lhm-graph-zoom');
  const zoomOut = el('button', '−', 'lhm-zoom-btn'); zoomOut.type = 'button'; zoomOut.title = 'Zoom out';
  const zoomLbl = el('span', '100%', 'lhm-zoom-lbl');
  const zoomIn = el('button', '+', 'lhm-zoom-btn'); zoomIn.type = 'button'; zoomIn.title = 'Zoom in';
  zoomBox.append(zoomOut, zoomLbl, zoomIn);
  const graphHint = el('span', '→ Prerequisite  ⇢ Chain  ·  Hover/click a node (blue = builds on, green = leads to)', 'lhm-graph-hint');
  graphControls.append(graphTopicSearch, graphTopicList, zoomBox, graphHint);
  const graphScroll = el('div', undefined, 'lhm-graph-scroll');
  graphPane.append(graphControls, graphScroll);
  const legend = el('p', '0/5 Unassessed · 1/5 Novice · 2/5 Developing · 3/5 Competent · 4/5 Proficient · ★ 5/5 Expert Mastery — automatic tutor estimates, persistent across deleted chats.', 'lhm-legend');
  layout.append(table, graphPane);
  page.append(bar, layout, legend);
  container.append(page);

  let alive = !signal.aborted, current = null, generation = 0, selected = null, viewMode = 'list', graphFolderQuery = '', graphZoom = 1, graphFocusFn = null;
  const expanded = new Set();
  const urls = new Set();
  const fail = error => { if (alive) status.textContent = String(error?.message || error); };

  const setZoom = z => {
    graphZoom = Math.max(0.55, Math.min(1.4, Math.round(z * 100) / 100));
    zoomLbl.textContent = `${Math.round(graphZoom * 100)}%`;
    if (current && viewMode === 'graph') render(current);
  };
  zoomOut.addEventListener('click', () => setZoom(graphZoom - 0.15));
  zoomIn.addEventListener('click', () => setZoom(graphZoom + 0.15));
  graphTopicSearch.addEventListener('input', () => {
    graphFolderQuery = graphTopicSearch.value.trim().toLowerCase();
    if (current && viewMode === 'graph') render(current);
  });

  function setViewMode(mode) {
    viewMode = mode;
    listBtn.classList.toggle('lhm-active', mode === 'list');
    graphBtn.classList.toggle('lhm-active', mode === 'graph');
    listBtn.setAttribute('aria-pressed', String(mode === 'list'));
    graphBtn.setAttribute('aria-pressed', String(mode === 'graph'));
    table.hidden = mode !== 'list';
    graphPane.hidden = mode !== 'graph';
    if (current) render(current);
  }
  listBtn.addEventListener('click', () => setViewMode('list'));
  graphBtn.addEventListener('click', () => setViewMode('graph'));

  async function refresh() {
    const version = ++generation;
    try { const snapshot = await ctx.call('graph-report', {}); if (alive && version === generation) { render(snapshot); if (snapshot?.notice) status.textContent = String(snapshot.notice); } }
    catch (error) { if (version === generation) fail(error); }
  }
  const tool = (label, iconName, fn) => {
    const b = el('button', undefined, 'lhm-iconbtn'); b.type = 'button'; b.setAttribute('aria-label', label); b.title = label;
    b.append(icon(iconName));
    b.addEventListener('click', async () => {
      if (!alive || b.disabled) return; b.disabled = true;
      try { await fn(); } catch (error) { fail(error); } finally { if (alive) b.disabled = false; }
    });
    tools.append(b); return b;
  };
  async function download(kind) {
    const result = await ctx.call('graph-export', {}); if (!alive) return;
    const json = kind === 'json';
    const href = URL.createObjectURL(new Blob([json ? JSON.stringify(result.snapshot, null, 2) : result.markdown], { type: json ? 'application/json' : 'text/markdown;charset=utf-8' }));
    urls.add(href);
    const link = el('a'); link.href = href; link.download = json ? 'mastery-snapshot.json' : 'learnharness-mastery.md';
    page.append(link); link.click(); link.remove();
    setTimeout(() => { URL.revokeObjectURL(href); urls.delete(href); }, 1000);
    status.textContent = 'Downloaded';
  }
  tool('Refresh levels', 'refresh', refresh);
  tool('Export MD', 'fileText', () => download('markdown'));
  tool('Export JSON', 'braces', () => download('json'));
  search.addEventListener('input', () => { if (current) render(current); });
  due.addEventListener('change', () => { if (current) render(current); });

  function groupsOf(snapshot) {
    const query = search.value.trim().toLowerCase();
    const groups = new Map();
    for (const n of snapshot.nodes) {
      if (due.checked && !n.reviewDue) continue;
      if (query && !`${n.title} ${n.folder} ${n.id}`.toLowerCase().includes(query)) continue;
      const name = n.folder || 'Ungrouped';
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push(n);
    }
    return [...groups].sort(([a], [b]) => a.localeCompare(b));
  }
  function folderSummary(nodes) {
    const assessed = nodes.filter(n => Number.isInteger(n.level));
    const avg = assessed.length ? `${(assessed.reduce((s, n) => s + n.level, 0) / assessed.length).toFixed(1)}/5` : '0/5';
    const latest = nodes.reduce((m, n) => Number.isFinite(n.lastStudiedAt) && n.lastStudiedAt > m ? n.lastStudiedAt : m, -Infinity);
    return { avg, assessed: assessed.length, latest: latest === -Infinity ? null : latest };
  }
  const cell = (name, text, width, title) => { const c = el('span', text, `lhm-cell ${width}`); c.dataset.cell = name; if (title) c.title = title; return c; };

  function renderGraphCanvas(snapshot, groups, byId) {
    // Populate autocomplete options for topic/graph search
    graphTopicList.replaceChildren(...groups.map(([name]) => { const o = el('option'); o.setAttribute('value', name); return o; }));
    if (!groups.length) {
      graphFocusFn = null;
      graphScroll.replaceChildren(el('p', snapshot.nodes.length ? 'No matching nodes.' : 'No learning nodes yet. Start a session to begin.', 'lhm-empty'));
      return;
    }
    const visibleGroups = graphFolderQuery
      ? groups.filter(([name]) => name.toLowerCase().includes(graphFolderQuery))
      : groups;
    if (!visibleGroups.length) {
      graphFocusFn = null;
      graphScroll.replaceChildren(el('p', 'No matching graph/topic.', 'lhm-empty'));
      return;
    }

    // Collect edges among visible nodes
    const visibleIds = new Set(visibleGroups.flatMap(([, ns]) => ns.map(n => n.id)));
    const rawEdges = Array.isArray(snapshot.edges) && snapshot.edges.length
      ? snapshot.edges
      : visibleGroups.flatMap(([, ns]) => ns.flatMap(n => (n.prerequisites || []).map(p => ({ from: p, to: n.id, kind: 'prerequisite' }))));
    const edges = [];
    const edgeDedup = new Set();
    for (const e of rawEdges) {
      if (!e || !visibleIds.has(e.from) || !visibleIds.has(e.to) || e.from === e.to) continue;
      const kind = e.kind || 'chain';
      const key = `${e.from}\u0000${e.to}\u0000${kind}`;
      if (!edgeDedup.has(key)) { edgeDedup.add(key); edges.push({ from: e.from, to: e.to, kind }); }
    }

    // Topological left-to-right layered layout per cluster so arrows flow cleanly without spaghetti
    const CARD_W = 216, CARD_H = 66, GAP_X = 76, GAP_Y = 22, PAD_X = 26, PAD_Y = 20, HEADER_H = 30, CLUSTER_GAP = 36, STANDALONE_COLS = 4;
    const positions = new Map();
    const clusterBoxes = [];
    let y = PAD_Y;
    let maxRight = PAD_X * 2 + CARD_W * 2 + GAP_X;

    for (const [folderName, nodes] of visibleGroups) {
      const startY = y;
      y += HEADER_H;
      const localIds = new Set(nodes.map(n => n.id));
      const parents = new Map(nodes.map(n => [n.id, []]));
      const children = new Map(nodes.map(n => [n.id, []]));
      const connected = new Set();
      for (const e of edges) {
        if (localIds.has(e.from) && localIds.has(e.to)) {
          parents.get(e.to).push(e.from);
          children.get(e.from).push(e.to);
          connected.add(e.from); connected.add(e.to);
        }
      }
      const connectedNodes = nodes.filter(n => connected.has(n.id));
      const standaloneNodes = nodes.filter(n => !connected.has(n.id));
      let clusterRight = PAD_X + CARD_W + PAD_X;

      if (connectedNodes.length) {
        // Assign longest-path layer (cycle-safe)
        const layer = new Map();
        const visiting = new Set();
        const depthOf = id => {
          if (layer.has(id)) return layer.get(id);
          if (visiting.has(id)) return 0;
          visiting.add(id);
          const ps = parents.get(id) || [];
          const d = ps.length ? Math.max(...ps.map(p => depthOf(p) + 1)) : 0;
          visiting.delete(id);
          layer.set(id, d);
          return d;
        };
        for (const n of connectedNodes) depthOf(n.id);
        const maxLayer = Math.max(0, ...[...layer.values()]);
        const cols = Array.from({ length: maxLayer + 1 }, () => []);
        for (const n of connectedNodes) cols[layer.get(n.id)].push(n);
        // Order nodes inside each column by average parent row to reduce edge crossings
        const rowIndex = new Map();
        cols[0].sort((a, b) => (children.get(b.id).length - children.get(a.id).length) || a.title.localeCompare(b.title));
        cols[0].forEach((n, i) => rowIndex.set(n.id, i));
        for (let c = 1; c < cols.length; c++) {
          cols[c].sort((a, b) => {
            const avg = id => {
              const ps = (parents.get(id) || []).filter(p => rowIndex.has(p));
              return ps.length ? ps.reduce((s, p) => s + rowIndex.get(p), 0) / ps.length : 999;
            };
            return (avg(a.id) - avg(b.id)) || a.title.localeCompare(b.title);
          });
          cols[c].forEach((n, i) => rowIndex.set(n.id, i));
        }
        const maxColRows = Math.max(...cols.map(c => c.length));
        const blockH = maxColRows * CARD_H + Math.max(0, maxColRows - 1) * GAP_Y;
        cols.forEach((colNodes, c) => {
          const colH = colNodes.length * CARD_H + Math.max(0, colNodes.length - 1) * GAP_Y;
          const offsetY = Math.round((blockH - colH) / 2);
          colNodes.forEach((n, r) => {
            const x = PAD_X + c * (CARD_W + GAP_X);
            const ny = y + offsetY + r * (CARD_H + GAP_Y);
            positions.set(n.id, { x, y: ny, cx: x + CARD_W / 2, cy: ny + CARD_H / 2, node: n, col: c });
            clusterRight = Math.max(clusterRight, x + CARD_W + PAD_X);
          });
        });
        y += blockH + (standaloneNodes.length ? 26 : 0);
      }

      if (standaloneNodes.length) {
        const sCols = Math.min(STANDALONE_COLS, Math.max(1, standaloneNodes.length));
        standaloneNodes.forEach((n, idx) => {
          const c = idx % sCols, r = Math.floor(idx / sCols);
          const x = PAD_X + c * (CARD_W + 24);
          const ny = y + r * (CARD_H + 18);
          positions.set(n.id, { x, y: ny, cx: x + CARD_W / 2, cy: ny + CARD_H / 2, node: n, col: -1 });
          clusterRight = Math.max(clusterRight, x + CARD_W + PAD_X);
        });
        const sRows = Math.ceil(standaloneNodes.length / sCols);
        y += sRows * CARD_H + Math.max(0, sRows - 1) * 18;
      }

      maxRight = Math.max(maxRight, clusterRight);
      clusterBoxes.push({ name: folderName, count: nodes.length, summary: folderSummary(nodes), x: PAD_X - 12, y: startY, w: clusterRight - 2 * PAD_X + 24, h: y - startY + 14 });
      y += CLUSTER_GAP;
    }

    const canvasW = maxRight;
    const canvasH = Math.max(y + PAD_Y, 240);
    const prevTop = graphScroll.scrollTop, prevLeft = graphScroll.scrollLeft;
    const canvas = el('div', undefined, 'lhm-graph-canvas');
    canvas.style.width = `${canvasW}px`;
    canvas.style.height = `${canvasH}px`;
    if (graphZoom !== 1) {
      canvas.style.transform = `scale(${graphZoom})`;
      canvas.style.transformOrigin = 'top left';
    }

    for (const c of clusterBoxes) {
      const box = el('div', undefined, 'lhm-graph-cluster');
      box.style.left = `${c.x}px`; box.style.top = `${c.y}px`; box.style.width = `${Math.max(c.w, canvasW - 2 * PAD_X + 24)}px`; box.style.height = `${c.h}px`;
      box.append(el('div', `${c.name} · ${c.summary.avg} (${c.count})`, 'lhm-graph-cluster-label'));
      canvas.append(box);
    }

    // SVG edges with directional arrowheads routed border-to-border
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('class', 'lhm-graph-edges');
    svg.setAttribute('width', String(canvasW));
    svg.setAttribute('height', String(canvasH));
    svg.setAttribute('viewBox', `0 0 ${canvasW} ${canvasH}`);
    const defs = document.createElementNS(SVG, 'defs');
    const addMarker = (id, cls) => {
      const m = document.createElementNS(SVG, 'marker');
      m.setAttribute('id', id); m.setAttribute('viewBox', '0 0 10 10');
      m.setAttribute('refX', '9'); m.setAttribute('refY', '5');
      m.setAttribute('markerWidth', '6'); m.setAttribute('markerHeight', '6');
      m.setAttribute('orient', 'auto-start-reverse');
      const tri = document.createElementNS(SVG, 'path');
      tri.setAttribute('d', 'M 0 1 L 10 5 L 0 9 z');
      tri.setAttribute('class', cls);
      m.append(tri); defs.append(m);
    };
    addMarker('lhm-arr-prereq', 'lhm-arrow-prereq');
    addMarker('lhm-arr-chain', 'lhm-arrow-chain');
    addMarker('lhm-arr-in', 'lhm-arrow-in');
    addMarker('lhm-arr-out', 'lhm-arrow-out');
    svg.append(defs);

    const edgeEls = [];
    for (const e of edges) {
      const a = positions.get(e.from), b = positions.get(e.to);
      if (!a || !b) continue;
      let d;
      if (b.x >= a.x + CARD_W - 4) {
        // Left-to-right forward edge: right border -> left border
        const x1 = a.x + CARD_W, y1 = a.cy, x2 = b.x - 2, y2 = b.cy;
        const cOff = Math.max(36, (x2 - x1) * 0.45);
        d = `M ${x1} ${y1} C ${x1 + cOff} ${y1}, ${x2 - cOff} ${y2}, ${x2} ${y2}`;
      } else if (a.x >= b.x + CARD_W - 4) {
        // Right-to-left backward edge: left border -> right border
        const x1 = a.x, y1 = a.cy, x2 = b.x + CARD_W + 2, y2 = b.cy;
        const cOff = Math.max(36, (x1 - x2) * 0.45);
        d = `M ${x1} ${y1} C ${x1 - cOff} ${y1}, ${x2 + cOff} ${y2}, ${x2} ${y2}`;
      } else {
        // Same column: curve cleanly along right gutter
        const x1 = a.x + CARD_W, y1 = a.cy, x2 = b.x + CARD_W + 2, y2 = b.cy;
        const bulge = Math.min(48, Math.max(24, Math.abs(y2 - y1) * 0.25));
        d = `M ${x1} ${y1} C ${x1 + bulge} ${y1}, ${x2 + bulge} ${y2}, ${x2} ${y2}`;
      }
      const p = document.createElementNS(SVG, 'path');
      p.setAttribute('d', d);
      p.setAttribute('class', `lhm-edge lhm-edge-${e.kind}`);
      p.setAttribute('marker-end', e.kind === 'prerequisite' ? 'url(#lhm-arr-prereq)' : 'url(#lhm-arr-chain)');
      p.dataset.from = e.from; p.dataset.to = e.to; p.dataset.kind = e.kind;
      svg.append(p);
      edgeEls.push(p);
    }
    canvas.append(svg);

    const cardMap = new Map();
    const applyFocus = focusId => {
      canvas.classList.toggle('lhm-has-focus', !!focusId);
      const inNodes = new Set(), outNodes = new Set();
      for (const p of edgeEls) {
        const isIn = focusId && p.dataset.to === focusId;
        const isOut = focusId && p.dataset.from === focusId;
        p.classList.toggle('lhm-edge-in', !!isIn);
        p.classList.toggle('lhm-edge-out', !!isOut);
        if (isIn) { inNodes.add(p.dataset.from); p.setAttribute('marker-end', 'url(#lhm-arr-in)'); }
        else if (isOut) { outNodes.add(p.dataset.to); p.setAttribute('marker-end', 'url(#lhm-arr-out)'); }
        else p.setAttribute('marker-end', p.dataset.kind === 'prerequisite' ? 'url(#lhm-arr-prereq)' : 'url(#lhm-arr-chain)');
      }
      for (const [id, c] of cardMap) {
        c.classList.toggle('lhm-selected', id === selected);
        c.classList.toggle('lhm-focus-self', id === focusId);
        c.classList.toggle('lhm-rel-in', inNodes.has(id));
        c.classList.toggle('lhm-rel-out', outNodes.has(id));
      }
    };
    graphFocusFn = applyFocus;

    for (const [id, pos] of positions) {
      const n = pos.node;
      const card = el('button', undefined, `lhm-graph-node lhm-level-${n.level ?? 0}`);
      card.type = 'button';
      card.dataset.graphNodeId = id;
      card.dataset.level = String(n.level ?? 0);
      if (id === selected) card.classList.add('lhm-selected');
      card.style.left = `${pos.x}px`; card.style.top = `${pos.y}px`;
      card.style.width = `${CARD_W}px`; card.style.height = `${CARD_H}px`;
      card.title = `${n.title} — ${levelText(n)}`;
      const top = el('div', undefined, 'lhm-graph-node-top');
      top.append(scorePill(n));
      if (n.reviewDue) top.append(el('span', 'review', 'lhm-tag'));
      const title = el('span', n.title, 'lhm-graph-node-title');
      card.append(top, title);
      card.addEventListener('mouseenter', () => applyFocus(id));
      card.addEventListener('mouseleave', () => applyFocus(selected));
      // Update selection in-place without rebuilding the canvas so scroll position never jumps
      card.addEventListener('click', () => {
        selected = selected === id ? null : id;
        applyFocus(selected);
        renderDetail(byId);
      });
      cardMap.set(id, card);
      canvas.append(card);
    }

    if (selected && positions.has(selected)) applyFocus(selected);
    graphScroll.replaceChildren(canvas);
    graphScroll.scrollTop = prevTop;
    graphScroll.scrollLeft = prevLeft;
  }

  function renderDetail(byId) {
    layout.querySelector('.lhm-detail')?.remove();
    if (selected && byId.has(selected)) layout.append(detail(byId.get(selected), byId));
  }

  function render(snapshot) {
    current = snapshot;
    const byId = new Map(snapshot.nodes.map(n => [n.id, n]));
    if (selected && !byId.has(selected)) selected = null;
    const groups = groupsOf(snapshot);
    if (viewMode === 'graph') {
      renderGraphCanvas(snapshot, groups, byId);
    } else {
      const searching = search.value.trim() !== '';
      const rows = [];
      for (const [name, nodes] of groups) {
        const open = searching || expanded.has(name);
        const group = el('div', undefined, 'lhm-group'); group.dataset.folder = name;
        const row = el('div', undefined, 'lhm-row lhm-folder');
        const toggle = el('button', undefined, 'lhm-disclosure'); toggle.type = 'button';
        toggle.setAttribute('aria-expanded', String(open)); toggle.setAttribute('aria-label', `${open ? 'Collapse' : 'Expand'} ${name}`);
        const chevron = icon('chevron', 'lhm-icon lhm-chevron'); if (open) chevron.classList.add('lhm-open');
        toggle.append(chevron, icon(open ? 'bookOpen' : 'book', 'lhm-icon lhm-muted'), el('span', name, 'lhm-name lhm-grow'));
        const s = folderSummary(nodes);
        row.append(toggle,
          cell('mastery', s.avg, 'lhm-w-mastery', `Average of assessed nodes: ${s.assessed} of ${nodes.length} nodes assessed`),
          cell('count', String(nodes.length), 'lhm-w-count'),
          cell('date', day(s.latest), 'lhm-w-date'));
        toggle.addEventListener('click', () => {
          if (searching) return;
          if (expanded.has(name)) expanded.delete(name); else expanded.add(name);
          render(current);
        });
        group.append(row);
        if (open) {
          const list = el('div', undefined, 'lhm-children');
          for (const n of nodes) {
            const r = el('div', undefined, 'lhm-row lhm-node'); r.dataset.nodeId = n.id;
            r.setAttribute('role', 'button'); r.tabIndex = 0;
            if (n.id === selected) r.classList.add('lhm-selected');
            const nameEl = el('span', undefined, 'lhm-grow lhm-nodename');
            const mark = icon('dot', `lhm-icon lhm-level-${n.level ?? 0}`);
            const label = el('span', n.title, 'lhm-name'); label.title = n.title;
            nameEl.append(mark, label);
            if (n.reviewDue) nameEl.append(el('span', 'review', 'lhm-tag'));
            const mCell = cell('mastery', undefined, 'lhm-w-mastery', levelText(n));
            mCell.append(scorePill(n));
            r.append(nameEl,
              mCell,
              cell('count', '', 'lhm-w-count'),
              cell('date', day(n.lastStudiedAt), 'lhm-w-date'));
            const choose = () => { selected = selected === n.id ? null : n.id; render(current); };
            r.addEventListener('click', choose);
            r.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(); } });
            list.append(r);
          }
          group.append(list);
        }
        rows.push(group);
      }
      if (!rows.length) rows.push(el('p', snapshot.nodes.length ? 'No matching nodes.' : 'No learning nodes yet. Start a session to begin.', 'lhm-empty'));
      body.replaceChildren(...rows);
    }
    layout.querySelector('.lhm-detail')?.remove();
    if (selected) layout.append(detail(byId.get(selected), byId));
    status.textContent = `${snapshot.nodes.length} nodes · ${day(Date.parse(snapshot.generatedAt))}`;
  }

  function section(title, ...children) { const s = el('section', undefined, 'lhm-section'); s.append(el('h3', title), ...children); return s; }
  function archivedLabel() {
    const span = el('span', 'Session supprimée / archivée', 'lhm-muted lhm-session-archived');
    span.title = 'La session de chat d\'origine a été supprimée ; cette preuve de maîtrise reste conservée définitivement.';
    return span;
  }
  function detail(n, byId) {
    const panel = el('aside', undefined, 'lhm-detail'); panel.dataset.detail = n.id;
    const head = el('div', undefined, 'lhm-detail-head');
    const close = el('button', undefined, 'lhm-iconbtn'); close.type = 'button'; close.setAttribute('aria-label', 'Close details'); close.append(icon('close'));
    close.addEventListener('click', () => {
      selected = null;
      if (viewMode === 'graph' && graphFocusFn) { graphFocusFn(null); layout.querySelector('.lhm-detail')?.remove(); }
      else render(current);
    });
    head.append(el('h2', n.title), close);
    const level = el('div', undefined, 'lhm-level');
    level.append(el('span', levelText(n), `lhm-badge lhm-level-${n.level ?? 0}`));
    if (Number.isInteger(n.level)) level.append(el('span', 'estimated', 'lhm-tag'));
    if (n.reviewDue) level.append(el('span', 'review due', 'lhm-tag'));
    panel.append(head, level, el('p', n.reason, 'lhm-reason'));

    const facts = el('dl', undefined, 'lhm-facts');
    const fact = (k, v) => facts.append(el('dt', k), el('dd', v));
    fact('Folder', n.folder || 'Ungrouped');
    fact('Last studied', day(n.lastStudiedAt));
    fact('Last assessed', day(n.lastAssessedAt));
    fact('Evidence', n.evidenceSummary);
    const cal = n.calibration || {};
    fact('Calibration', cal.source === 'auto' ? `Drafted automatically · ${day(cal.at)} · the tutor may refine it before the first check` : cal.source ? `Calibrated by ${cal.source} · ${day(cal.at)}` : 'Not calibrated yet — a rubric is drafted in the background, or set when the tutor first assesses this node');
    panel.append(facts);

    const facetList = el('ul', undefined, 'lhm-list');
    const statusMap = new Map((n.facetStatus || []).map(f => [f.facet, f]));
    for (const facet of n.facets || []) {
      const f = statusMap.get(facet) || {};
      const state = f.repairing ? 'repairing after a miss' : f.masteryReady ? 'mastery evidence' : f.proficient ? 'proficient' : (f.independentChecks ? 'building' : 'no evidence');
      const adv = Number.isInteger(f.advancedChecks) ? ` (${f.advancedChecks} adv)` : '';
      const li = el('li'); li.append(el('span', facet, 'lhm-name'), el('span', `${f.independentChecks ?? 0} checks${adv} · ${state} · last ${day(f.lastSuccessAt)}`, 'lhm-muted'));
      facetList.append(li);
    }
    panel.append(section('Rubric', (n.facets || []).length ? facetList : el('p', 'No rubric yet.', 'lhm-muted')));

    const pre = el('ul', undefined, 'lhm-list');
    for (const id of n.prerequisites || []) {
      const target = byId.get(id); const li = el('li');
      const link = el('button', target ? target.title : id, 'lhm-link'); link.type = 'button';
      link.addEventListener('click', () => { if (!target) return; selected = id; expanded.add(target.folder || 'Ungrouped'); render(current); });
      li.append(link, el('span', target ? levelText(target) : 'missing node', 'lhm-muted')); pre.append(li);
    }
    panel.append(section('Builds on', (n.prerequisites || []).length ? pre : el('p', 'No prerequisites set.', 'lhm-muted')));

    const ev = el('ul', undefined, 'lhm-list');
    for (const e of (n.events || []).slice(0, 15)) {
      const li = el('li');
      const flags = [e.correct ? 'correct' : 'missed', e.independent ? 'independent' : 'assisted', MODES[e.mode] || e.mode, e.prerequisiteOf ? 'via advanced work' : null].filter(Boolean).join(' · ');
      li.append(el('span', `${day(e.at)} · ${e.facet}`, 'lhm-name'), el('span', flags, 'lhm-muted'));
      if (e.source?.chatId) {
        if (e.sourceAvailable === false) {
          li.append(archivedLabel());
        } else {
          const open = el('button', 'Open session', 'lhm-link'); open.type = 'button';
          open.addEventListener('click', () => {
            if (!alive) return;
            try {
              const res = ctx.app.openSession(e.source.chatId);
              if (res && typeof res.catch === 'function') {
                res.catch(() => { if (alive) open.replaceWith(archivedLabel()); });
              }
            } catch {
              open.replaceWith(archivedLabel());
            }
          });
          li.append(open);
        }
      }
      ev.append(li);
    }
    panel.append(section('Recent evidence', (n.events || []).length ? ev : el('p', 'No assessments recorded yet.', 'lhm-muted')));

    const edit = el('details', undefined, 'lhm-edit');
    edit.append(el('summary', 'Override calibration'));
    const form = el('form');
    const field = (name, title, value, multiline) => {
      const label = el('label', title); const input = el(multiline ? 'textarea' : 'input');
      input.name = name; input.value = value; input.maxLength = 2000; label.append(input); form.append(label); return input;
    };
    const folder = field('folder', 'Folder', n.folder || 'Ungrouped');
    const facets = field('facets', 'Rubric facets, one per line', (n.facets || []).join('\n'), true);
    const prereq = field('prerequisites', 'Prerequisite node IDs, one per line', (n.prerequisites || []).join('\n'), true);
    form.append(el('p', `Node ID ${n.id}. Your rubric is kept: the tutor won't replace it. Changing the rubric restarts evidence for this node.`, 'lhm-muted'));
    const save = el('button', 'Save', 'lhm-button'); save.type = 'submit'; form.append(save);
    form.addEventListener('submit', async event => {
      event.preventDefault(); if (!alive || save.disabled) return; save.disabled = true;
      const lines = input => input.value.split('\n').map(x => x.trim()).filter(Boolean);
      try {
        await ctx.call('graph-configure', { nodeId: n.id, folder: folder.value.trim(), facets: lines(facets), prerequisites: lines(prereq) });
        if (alive) await refresh();
      } catch (error) { fail(error); } finally { if (alive) save.disabled = false; }
    });
    edit.append(form); panel.append(edit);
    return panel;
  }

  const onKey = e => {
    if (e.key === 'Escape' && selected && alive) {
      selected = null;
      if (viewMode === 'graph' && graphFocusFn) { graphFocusFn(null); layout.querySelector('.lhm-detail')?.remove(); }
      else render(current);
    }
  };
  page.addEventListener('keydown', onKey);
  if (alive) void refresh();
  const abort = () => { alive = false; };
  signal.addEventListener('abort', abort, { once: true });
  return () => {
    alive = false; signal.removeEventListener('abort', abort); page.removeEventListener('keydown', onKey);
    for (const url of urls) URL.revokeObjectURL(url); urls.clear(); page.remove();
  };
}
