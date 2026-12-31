// Draws the network plan of one assignment as SVG, plus the same numbers as a table.
import { networkPlan } from '../core/network.js';
import { plural, tr } from './i18n.js';
import { html } from './html.js';

const W = 208, H = 104, GAP_X = 60, GAP_Y = 26, PAD = 14;
const short = (s, n = 25) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** Columns by level. A link that skips columns reserves a slot in each, so it never runs through a box. */
function layout(nodes) {
  const columns = [];
  const slot = (level, item) => { (columns[level] ??= []).push(item); return item; };
  const boxes = new Map(nodes.map((n) => [n.id, slot(n.level, { node: n, from: [] })]));
  const links = nodes.flatMap((n) => n.predecessors.map((p) => {
    const points = [boxes.get(p)];
    for (let l = boxes.get(p).node.level + 1; l < n.level; l++) points.push(slot(l, { from: [points.at(-1)] }));
    boxes.get(n.id).from.push(points.at(-1));
    return { from: boxes.get(p).node, to: n, points: [...points, boxes.get(n.id)] };
  }));
  const rows = Math.max(...columns.map((c) => c.length));
  columns.forEach((column, x) => {
    const middle = (i) => i.from.reduce((sum, f) => sum + f.y, 0) / (i.from.length || 1);
    if (x) column.sort((a, b) => middle(a) - middle(b));
    column.forEach((item, i) => { item.x = PAD + x * (W + GAP_X); item.y = PAD + (i + (rows - column.length) / 2) * (H + GAP_Y); });
  });
  return { boxes: [...boxes.values()], links, width: 2 * PAD + columns.length * (W + GAP_X) - GAP_X, height: 2 * PAD + rows * (H + GAP_Y) - GAP_Y };
}

function linkPath({ points }) {
  let d = '';
  points.forEach((p, i) => {
    const y = p.y + H / 2;
    if (!i) { d = `M${p.x + W} ${y}`; return; }
    const before = points[i - 1], x0 = before.x + W, y0 = before.y + H / 2;
    const x1 = p.node ? p.x - 7 : p.x;
    d += `C${x0 + GAP_X / 2} ${y0} ${x1 - GAP_X / 2} ${y} ${x1} ${y}`;
    if (!p.node) d += `H${p.x + W}`;
  });
  return d;
}

function box({ node: n, x, y }) {
  const value = (v) => v ?? '–';
  const cells = (list, top) => list.map(([label, v], i) => {
    const w = W / list.length;
    return html`${i > 0 && html`<path class="n-line" d="M${x + i * w} ${top}v34"/>`}<text class="n-label" x="${x + (i + 0.5) * w}" y="${top + 13}">${label}</text><text class="n-value" x="${x + (i + 0.5) * w}" y="${top + 28}">${value(v)}</text>`;
  });
  return html`<g class="n-box ${n.critical ? 'critical' : ''}" data-act="edit-step" data-id="${n.id}"><title>${n.title}</title>
    <rect x="${x}" y="${y}" width="${W}" height="${H}" rx="8"/><path class="n-line" d="M${x} ${y + 34}h${W}M${x} ${y + 70}h${W}"/>
    ${cells([['FAZ', n.faz], ['D', n.duration], ['FEZ', n.fez]], y)}<text class="n-title" x="${x + W / 2}" y="${y + 57}">${short(n.title)}</text>${cells([['SAZ', n.saz], ['GP', n.gp], ['FP', n.fp], ['SEZ', n.sez]], y + 70)}</g>`;
}

export function networkView(steps, { act, empty }) {
  const plan = networkPlan(steps);
  if (!plan.nodes.length) {
    return empty(tr('No network plan yet'), steps.length < 2
      ? tr('Log at least two tasks. Then open one and choose which other tasks it waits for.')
      : tr('Open a task and choose which other tasks it waits for. The network plan then appears here.'));
  }
  const { boxes, links, width, height } = layout(plan.nodes);
  const name = (id) => plan.nodes.find((n) => n.id === id).title;
  const critical = (l) => l.from.critical && l.to.critical && l.from.fez === l.to.faz;
  const columns = [['D', 'duration'], ['FAZ', 'faz'], ['FEZ', 'fez'], ['SAZ', 'saz'], ['SEZ', 'sez'], ['GP', 'gp'], ['FP', 'fp']];
  return html`${plan.missing.length
    ? html`<div class="notice" role="note"><b>${tr('Nothing can be calculated yet. The duration is missing for:')}</b><div class="actions">${plan.missing.map((n) => act('edit-step', n.title, { id: n.id, cls: 'small' }))}</div></div>`
    : html`<p class="n-sum"><b>${tr('Shortest total duration: {days}.', { days: plural(plan.total, 'day') })}</b> ${tr('Critical tasks, where any delay moves the end: {list}.', { list: plan.nodes.filter((n) => n.critical).map((n) => n.title).join(', ') })}</p>`}
    <div class="network" tabindex="0" role="region" aria-label="${tr('Network plan')}"><svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" aria-hidden="true">
      <defs>${['arrow', 'arrow-critical'].map((id) => html`<marker id="${id}" class="${id}" viewBox="0 0 8 8" refX="1" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0l8 4-8 4z"/></marker>`)}</defs>
      ${[...links].sort((a, b) => critical(a) - critical(b)).map((l) => html`<path class="n-link ${critical(l) ? 'critical' : ''}" marker-end="url(#${critical(l) ? 'arrow-critical' : 'arrow'})" d="${linkPath(l)}"/>`)}${boxes.map(box)}</svg></div>
    <details class="n-table"><summary>${tr('As a table')}</summary><table><thead><tr><th>${tr('Task')}</th><th>${tr('Waits for')}</th>${columns.map(([label]) => html`<th>${label}</th>`)}</tr></thead>
      <tbody>${plan.nodes.map((n) => html`<tr><td>${act('edit-step', n.title, { id: n.id, cls: 'link' })}${n.critical && html`<span class="sub">${tr('Critical')}</span>`}</td><td>${n.predecessors.map(name).join(', ') || '–'}</td>${columns.map(([, key]) => html`<td>${n[key] ?? '–'}</td>`)}</tr>`)}</tbody></table></details>
    <p class="muted n-help">${tr('D: duration in days. FAZ/FEZ: earliest start/end. SAZ/SEZ: latest start/end. GP: total float. FP: free float. Day 0 is the start; every calendar day counts.')} ${tr('Calculated from your durations. Planned dates are never changed.')}
      ${plan.unlinked.length > 0 && tr('Not linked, so not included: {list}.', { list: plan.unlinked.map((s) => s.title).join(', ') })}</p>`;
}
