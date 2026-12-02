// LearnHarness-styled Mastery view: closed topic folders, node rows, detail panel.
const SVG = 'http://www.w3.org/2000/svg';
const ICONS = {
  chevron: ['M9 18l6-6-6-6'],
  book: ['M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20'],
  bookOpen: ['M12 7v14', 'M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z'],
  refresh: ['M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8', 'M21 3v5h-5', 'M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16', 'M8 16H3v5'],
  fileText: ['M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z', 'M14 2v4a2 2 0 0 0 2 2h4', 'M10 9H8', 'M16 13H8', 'M16 17H8'],
  braces: ['M8 3H7a2 2 0 0 0-2 2v5a2 2 0 0 1-2 2 2 2 0 0 1 2 2v5c0 1.1.9 2 2 2h1', 'M16 21h1a2 2 0 0 0 2-2v-5c0-1.1.9-2 2-2a2 2 0 0 1-2-2V5a2 2 0 0 0-2-2h-1'],
  close: ['M18 6 6 18', 'm6 6 12 12'],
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
const LABELS = ['', 'Novice', 'Developing', 'Competent', 'Proficient', 'Mastery'];
const levelText = n => n.level === null || n.level === undefined ? 'Unassessed' : `${n.level}/5 ${n.label || LABELS[n.level]}`;
const MODES = { recall: 'Recall', application: 'Application', explanation: 'Explanation', transfer: 'Transfer', composition: 'Composition', diagnosis: 'Diagnosis' };

export function mountGraphView(ctx, container, signal) {
  const page = el('section', undefined, 'lh-mastery');
  const bar = el('div', undefined, 'lhm-bar');
  const search = el('input'); search.type = 'search'; search.placeholder = 'Search topics and nodes'; search.setAttribute('aria-label', 'Search learning nodes');
  const dueLabel = el('label', undefined, 'lhm-toggle'), due = el('input'); due.type = 'checkbox'; due.name = 'due';
  dueLabel.append(due, el('span', 'Due for review'));
  const status = el('span', '', 'lhm-status'); status.setAttribute('role', 'status');
  const tools = el('div', undefined, 'lhm-tools');
  bar.append(search, dueLabel, status, tools);
  const layout = el('div', undefined, 'lhm-layout');
  const table = el('div', undefined, 'lhm-table');
  const header = el('div', undefined, 'lhm-header');
  header.append(el('span', 'Name', 'lhm-grow'), el('span', 'Mastery', 'lhm-cell lhm-w-mastery'), el('span', 'Nodes', 'lhm-cell lhm-w-count'), el('span', 'Last studied', 'lhm-cell lhm-w-date'));
  const body = el('div', undefined, 'lhm-body');
  table.append(header, body);
  const legend = el('p', '1 Novice · 2 Developing · 3 Competent · 4 Proficient · 5 Mastery — automatic tutor estimates, not certification. — means unassessed.', 'lhm-legend');
  layout.append(table);
  page.append(bar, layout, legend);
  container.append(page);

  let alive = !signal.aborted, current = null, generation = 0, selected = null;
  const expanded = new Set();
  const urls = new Set();
  const fail = error => { if (alive) status.textContent = String(error?.message || error); };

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
    const avg = assessed.length ? (assessed.reduce((s, n) => s + n.level, 0) / assessed.length).toFixed(1) : '—';
    const latest = nodes.reduce((m, n) => Number.isFinite(n.lastStudiedAt) && n.lastStudiedAt > m ? n.lastStudiedAt : m, -Infinity);
    return { avg, assessed: assessed.length, latest: latest === -Infinity ? null : latest };
  }
  const cell = (name, text, width, title) => { const c = el('span', text, `lhm-cell ${width}`); c.dataset.cell = name; if (title) c.title = title; return c; };

  function render(snapshot) {
    current = snapshot;
    const byId = new Map(snapshot.nodes.map(n => [n.id, n]));
    if (selected && !byId.has(selected)) selected = null;
    const searching = search.value.trim() !== '';
    const rows = [];
    for (const [name, nodes] of groupsOf(snapshot)) {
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
          const name = el('span', undefined, 'lhm-grow lhm-nodename');
          const mark = icon('dot', `lhm-icon lhm-level-${n.level ?? 0}`);
          const label = el('span', n.title, 'lhm-name'); label.title = n.title;
          name.append(mark, label);
          if (n.reviewDue) name.append(el('span', 'review', 'lhm-tag'));
          r.append(name,
            cell('mastery', Number.isInteger(n.level) ? String(n.level) : '—', 'lhm-w-mastery', levelText(n)),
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
    layout.querySelector('.lhm-detail')?.remove();
    if (selected) layout.append(detail(byId.get(selected), byId));
    status.textContent = `${snapshot.nodes.length} nodes · ${day(Date.parse(snapshot.generatedAt))}`;
  }

  function section(title, ...children) { const s = el('section', undefined, 'lhm-section'); s.append(el('h3', title), ...children); return s; }
  function detail(n, byId) {
    const panel = el('aside', undefined, 'lhm-detail'); panel.dataset.detail = n.id;
    const head = el('div', undefined, 'lhm-detail-head');
    const close = el('button', undefined, 'lhm-iconbtn'); close.type = 'button'; close.setAttribute('aria-label', 'Close details'); close.append(icon('close'));
    close.addEventListener('click', () => { selected = null; render(current); });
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
    const status = new Map((n.facetStatus || []).map(f => [f.facet, f]));
    for (const facet of n.facets || []) {
      const f = status.get(facet) || {};
      const state = f.repairing ? 'repairing after a miss' : f.masteryReady ? 'mastery evidence' : f.proficient ? 'proficient' : (f.independentChecks ? 'building' : 'no evidence');
      const li = el('li'); li.append(el('span', facet, 'lhm-name'), el('span', `${f.independentChecks ?? 0} checks · ${state} · last ${day(f.lastSuccessAt)}`, 'lhm-muted'));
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
        const open = el('button', 'Open session', 'lhm-link'); open.type = 'button';
        open.addEventListener('click', () => { if (alive) ctx.app.openSession(e.source.chatId); });
        li.append(open);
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

  const onKey = e => { if (e.key === 'Escape' && selected && alive) { selected = null; render(current); } };
  page.addEventListener('keydown', onKey);
  if (alive) void refresh();
  const abort = () => { alive = false; };
  signal.addEventListener('abort', abort, { once: true });
  return () => {
    alive = false; signal.removeEventListener('abort', abort); page.removeEventListener('keydown', onKey);
    for (const url of urls) URL.revokeObjectURL(url); urls.clear(); page.remove();
  };
}
