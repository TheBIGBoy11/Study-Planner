// Runs the official Claude Code CLI once per confirmed handoff: `claude -p`, prompt on stdin, JSON result.
// The program is started directly, never through a shell, so prompt text cannot become a command.
import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

/** plan: reads and plans only. acceptEdits: may also change files in the folder. Nothing broader is offered. */
export const MODES = ['plan', 'acceptEdits'];

export async function findClaude(env = process.env) {
  if (env.STUDY_PLANNER_CLAUDE) return env.STUDY_PLANNER_CLAUDE;
  const places = [
    ...(env.PATH || env.Path || '').split(path.delimiter).filter(Boolean).map((d) => path.join(d, 'claude.exe')),
    path.join(os.homedir(), '.local', 'bin', 'claude.exe'),
    path.join(env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Links', 'claude.exe'),
    path.join(env.APPDATA || '', 'npm', 'node_modules', '@anthropic-ai', 'claude-code', 'bin', 'claude.exe'),
  ];
  for (const file of places) if (path.isAbsolute(file) && await fs.access(file).then(() => true, () => false)) return file;
  return null;
}

function start(file, args, options) {
  // When the planner itself was started from inside Claude Code, do not pass that session's settings on.
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !process.env.CLAUDECODE || !/^CLAUDE(CODE$|_CODE_)/.test(k)));
  const script = file.endsWith('.js'); // only used by the tests
  return spawn(script ? 'node' : file, script ? [file, ...args] : args, { ...options, env, shell: false, windowsHide: true });
}

export function collect(child) {
  return new Promise((resolve) => {
    let out = '', err = '';
    child.stdout.setEncoding('utf8').on('data', (d) => { out += d; });
    child.stderr.setEncoding('utf8').on('data', (d) => { err += d; });
    child.on('error', (e) => resolve({ code: null, out, err: e.message }));
    child.on('close', (code) => resolve({ code, out, err }));
  });
}

/** Checks installation and sign-in. This does not contact a model. */
export async function claudeStatus() {
  const file = await findClaude();
  if (!file) return { installed: false, loggedIn: false, method: null };
  const child = start(file, ['auth', 'status'], { stdio: ['ignore', 'pipe', 'pipe'] });
  const timer = setTimeout(() => stopTree(child), 20000);
  const { code, out } = await collect(child);
  clearTimeout(timer);
  let method = null;
  try { method = JSON.parse(out).authMethod ?? null; } catch { /* shown as unknown */ }
  return { installed: true, loggedIn: code === 0, method, file };
}

export function stopTree(child) {
  if (!child.pid || child.exitCode !== null) return;
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
  else child.kill('SIGTERM');
}

/** Reads the CLI's JSON answer. Values it did not report stay null. */
export function parseResult({ code, out, err }) {
  let data = null;
  try {
    const json = JSON.parse(out);
    data = Array.isArray(json) ? json.findLast((x) => x?.type === 'result') : json;
  } catch { /* reported as a failure below */ }
  const ok = code === 0 && Boolean(data) && !data.is_error && (data.subtype ?? 'success') === 'success';
  const num = (v) => (Number.isFinite(v) ? v : null);
  const u = data?.usage;
  const result = typeof data?.result === 'string' ? data.result : null;
  return {
    status: ok ? 'completed' : 'failed',
    result,
    error: ok ? null : (result ? null : err.trim().slice(0, 2000) || data?.subtype || 'Claude Code ended without a readable result.'),
    sessionId: data?.session_id ?? null,
    costUsd: num(data?.total_cost_usd),
    denied: Array.isArray(data?.permission_denials) ? data.permission_denials.length : null,
    tokens: u && num(u.output_tokens) !== null
      ? { input: num(u.input_tokens) ?? 0, cacheWrite: num(u.cache_creation_input_tokens) ?? 0, cacheRead: num(u.cache_read_input_tokens) ?? 0, output: u.output_tokens }
      : null,
  };
}

export async function checkFolder(folder) {
  if (typeof folder !== 'string' || !path.isAbsolute(folder)) throw new Error('Choose a project folder first.');
  const full = path.resolve(folder);
  if (!await fs.stat(full).then((s) => s.isDirectory(), () => false)) throw new Error('That project folder does not exist.');
  if (full === path.parse(full).root || full.toLowerCase() === os.homedir().toLowerCase()) {
    throw new Error('Choose a single project folder, not a whole drive or your user folder.');
  }
  return full;
}

export class ClaudeRunner {
  #run = null;
  #starting = false;
  #finished = new Map();

  get active() { return Boolean(this.#run); }

  /** Starts one run and returns its id. */
  async start({ text, folder, mode }) {
    if (this.#run || this.#starting) throw new Error('Claude Code is already working on a prompt. Wait for it or stop it first.');
    this.#starting = true;
    try {
      if (typeof text !== 'string' || !text.trim()) throw new Error('The prompt is empty.');
      if (!MODES.includes(mode)) throw new Error('Unknown permission setting.');
      const cwd = await checkFolder(folder);
      const file = await findClaude();
      if (!file) throw new Error('Claude Code is not installed on this PC.');
      const child = start(file, ['-p', '--output-format', 'json', '--permission-mode', mode], { cwd, stdio: ['pipe', 'pipe', 'pipe'] });
      const run = { id: randomUUID(), child, cancelled: false };
      this.#run = run;
      this.#finished.set(run.id, collect(child).then((output) => {
        this.#run = null;
        return run.cancelled ? { ...parseResult(output), status: 'cancelled', error: null } : parseResult(output);
      }));
      child.stdin.on('error', () => {}); // the process ended early; its exit is reported instead
      child.stdin.end(text, 'utf8');
      return run.id;
    } finally { this.#starting = false; }
  }

  /** Resolves when the run has ended. */
  async wait(id) {
    const result = this.#finished.get(id);
    if (!result) throw new Error('This run is not known.');
    try { return await result; } finally { this.#finished.delete(id); }
  }

  cancel() {
    if (!this.#run) return;
    this.#run.cancelled = true;
    stopTree(this.#run.child);
  }
}
