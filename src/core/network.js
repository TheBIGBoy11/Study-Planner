// Network plan (critical path method) for the tasks of one assignment. Pure functions, no estimates.
import { dayNumber } from './time.js';

/** Days a task takes: from its planned start and end, otherwise the entered duration, otherwise unknown (null). */
export const taskDuration = (s) => (s.plannedStart && s.plannedEnd ? dayNumber(s.plannedEnd) - dayNumber(s.plannedStart) + 1 : s.durationDays ?? null);

/** Tasks so that each one comes after everything it waits for, or null if they wait for each other in a circle. */
export function inOrder(tasks) {
  const done = new Set(), order = [];
  while (order.length < tasks.length) {
    const ready = tasks.filter((t) => !done.has(t.id) && (t.predecessors || []).every((p) => done.has(p)));
    if (!ready.length) return null;
    for (const t of ready) { done.add(t.id); order.push(t); }
  }
  return order;
}

/**
 * Only linked tasks are part of the plan. Times are days since the start (0), as in textbooks:
 * faz/fez = earliest start/end, saz/sez = latest start/end, gp = total float, fp = free float.
 * If any duration is missing nothing is calculated, because every value could depend on it.
 */
export function networkPlan(steps) {
  const used = new Set(steps.flatMap((s) => s.predecessors || []));
  const linked = (s) => used.has(s.id) || s.predecessors?.length > 0;
  const nodes = inOrder(steps.filter(linked)).map((s) => ({ id: s.id, title: s.title, predecessors: s.predecessors || [], duration: taskDuration(s), level: 0 }));
  const byId = new Map(nodes.map((n) => [n.id, n]));
  for (const n of nodes) n.level = Math.max(-1, ...n.predecessors.map((p) => byId.get(p).level)) + 1;
  const plan = { nodes, unlinked: steps.filter((s) => !linked(s)), missing: nodes.filter((n) => n.duration === null), total: null };
  if (!nodes.length || plan.missing.length) return plan;

  for (const n of nodes) {
    n.faz = Math.max(0, ...n.predecessors.map((p) => byId.get(p).fez));
    n.fez = n.faz + n.duration;
  }
  plan.total = Math.max(...nodes.map((n) => n.fez));
  for (const n of [...nodes].reverse()) {
    const next = nodes.filter((x) => x.predecessors.includes(n.id));
    n.sez = Math.min(plan.total, ...next.map((x) => x.saz));
    n.saz = n.sez - n.duration;
    n.gp = n.saz - n.faz;
    n.fp = Math.min(plan.total, ...next.map((x) => x.faz)) - n.fez;
    n.critical = n.gp === 0;
  }
  return plan;
}
