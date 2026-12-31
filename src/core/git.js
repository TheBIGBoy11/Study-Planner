// Runs the Git installed on this PC, in a folder the user linked. Git is started directly, never through a shell.
// Nothing here forces, merges, rebases or deletes anything.
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { checkFolder, collect, stopTree } from './claude.js';
import { isRepo, sameRepo } from './model.js';

const SHORT = 30_000, NETWORK = 180_000, CLONE = 1_800_000;

/** Always a full path, so a "git.exe" lying in a project folder can never be started instead. */
async function findGit(env = process.env) {
  const exe = process.platform === 'win32' ? 'git.exe' : 'git';
  const places = [
    ...(env.PATH || env.Path || '').split(path.delimiter).filter(Boolean).map((d) => path.join(d, exe)),
    path.join(env.ProgramFiles || '', 'Git', 'cmd', exe),
    path.join(env.LOCALAPPDATA || '', 'Programs', 'Git', 'cmd', exe),
  ];
  for (const file of places) if (path.isAbsolute(file) && await fs.access(file).then(() => true, () => false)) return file;
  throw new Error('Git is not installed on this PC.');
}

/** Turns the usual failures into plain words. Anything else is shown as Git wrote it. */
export function gitProblem(text) {
  if (/not a git repository/i.test(text)) return 'This folder is not a Git project.';
  if (/could not read (username|password)|authentication failed|cannot prompt|interactivity has been disabled/i.test(text)) return 'Git is not signed in to GitHub on this PC.';
  if (/could not resolve host|failed to connect|couldn't connect|timed out/i.test(text)) return 'GitHub could not be reached. Check your internet connection.';
  if (/not possible to fast-forward|diverg/i.test(text)) return 'Your PC and GitHub both have new commits. Combine them in a Git program first. Nothing was changed.';
  if (/\[rejected\]|fetch first|non-fast-forward/i.test(text)) return 'GitHub has commits that are not on this PC yet. Get them first.';
  if (/would be overwritten/i.test(text)) return 'Files you changed would be overwritten. Commit them first. Nothing was changed.';
  if (/tell me who you are|unable to auto-detect email/i.test(text)) return 'Git does not know your name and email address yet. Set them up in Git first.';
  return `Git reported: ${text.trim().slice(0, 1000) || 'unknown error'}`;
}

export async function git(args, { cwd, input = '', limit = SHORT, allowFail = false } = {}) {
  const env = { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never', LC_ALL: 'C' };
  for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE']) delete env[k];
  const child = spawn(await findGit(), args, { cwd, env, shell: false, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  let late = false;
  const timer = setTimeout(() => { late = true; stopTree(child); }, limit);
  child.stdin.on('error', () => {}); // the process ended early; its exit is reported instead
  child.stdin.end(input, 'utf8');
  const { code, out, err } = await collect(child);
  clearTimeout(timer);
  if (code === 0) return out;
  if (allowFail) return null;
  throw new Error(late ? 'Git took too long and was stopped.' : gitProblem(err || out));
}

/** "owner/name" for a GitHub address, otherwise null. */
export const repoOf = (url) => /^(?:https:\/\/(?:[^@/]+@)?github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/i.exec((url || '').trim())?.[1] ?? null;

const KIND = (xy) => (/[AC]/.test(xy) ? 'new' : xy.includes('D') ? 'deleted' : 'changed');

/** Reads `git status --porcelain=v2 --branch -z`. */
export function parseStatus(text) {
  const out = { branch: null, empty: false, upstream: null, ahead: 0, behind: 0, files: [] };
  const rows = text.split('\0');
  const rest = (row, n) => row.split(' ').slice(n).join(' ');
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (row.startsWith('# branch.oid')) out.empty = row.endsWith('(initial)');
    else if (row.startsWith('# branch.head ')) out.branch = row.slice(14) === '(detached)' ? null : row.slice(14);
    else if (row.startsWith('# branch.upstream ')) out.upstream = row.slice(18);
    else if (row.startsWith('# branch.ab ')) [, out.ahead, out.behind] = /\+(\d+) -(\d+)/.exec(row).map(Number);
    else if (row.startsWith('1 ')) out.files.push({ path: rest(row, 8), kind: KIND(row.slice(2, 4)) });
    else if (row.startsWith('2 ')) out.files.push({ path: rest(row, 9), kind: 'renamed', from: rows[++i] });
    else if (row.startsWith('u ')) out.files.push({ path: rest(row, 10), kind: 'conflict' });
    else if (row.startsWith('? ')) out.files.push({ path: row.slice(2), kind: 'new' });
  }
  return out;
}

const LOG = ['--no-show-signature', '--format=%h%x1f%aI%x1f%an%x1f%s%x1e'];
const commits = (text) => (text || '').split('\x1e').map((r) => r.trim()).filter(Boolean).map((r) => {
  const [id, at, author, title] = r.split('\x1f');
  return { id, at, author, title };
});

/** What is going on in a folder. Only reads, and does not contact GitHub. */
export async function gitStatus(folder) {
  const cwd = await checkFolder(folder);
  if ((await git(['rev-parse', '--show-cdup'], { cwd })).trim()) throw new Error('Choose the main folder of the Git project, not a folder inside it.');
  const status = parseStatus(await git(['--no-optional-locks', '-c', 'core.fsmonitor=false', 'status', '--porcelain=v2', '--branch', '-z', '--untracked-files=normal'], { cwd }));
  const setting = async (name) => (await git(['config', '--get', name], { cwd, allowFail: true }))?.trim();
  const repo = repoOf(await setting('remote.origin.pushurl') || await setting('remote.origin.url'));
  if (status.empty) return { ...status, folder: cwd, repo, head: null, waiting: [], recent: [] };
  const range = status.upstream ? ['@{u}..HEAD'] : ['HEAD', '--not', '--remotes=origin'];
  if (!status.upstream) status.ahead = Number(await git(['rev-list', '--count', ...range], { cwd, allowFail: true }));
  return {
    ...status, folder: cwd, repo, head: (await git(['rev-parse', 'HEAD'], { cwd })).trim(),
    waiting: commits(await git(['log', '-n', '50', ...LOG, ...range], { cwd, allowFail: true })),
    recent: commits(await git(['log', '-n', '5', ...LOG], { cwd })),
  };
}

/** Commits exactly the chosen files. Other changes stay as they are. */
export async function gitCommit({ folder, message, files }) {
  if (typeof message !== 'string' || !message.trim()) throw new Error('Describe what you changed.');
  const now = await gitStatus(folder);
  if (now.files.some((f) => f.kind === 'conflict')) throw new Error('Some files have conflicts. Solve them in a Git program first.');
  const chosen = now.files.filter((f) => files?.includes(f.path));
  if (!chosen.length) throw new Error('Choose at least one file.');
  if (chosen.length !== files.length) throw new Error('The files changed in the meantime. Check them again.');
  const options = { cwd: now.folder, limit: NETWORK };
  const list = ['--pathspec-from-file=-', '--pathspec-file-nul'];
  // Git refuses to add a path that a rename has already removed, so only the new name is added.
  await git(['--literal-pathspecs', 'add', '-A', ...list], { ...options, input: chosen.map((f) => f.path).join('\0') });
  await git(['--literal-pathspecs', 'commit', '-m', message.trim(), ...list], { ...options, input: chosen.flatMap((f) => (f.from ? [f.path, f.from] : [f.path])).join('\0') });
}

/** Asks GitHub what is new, without changing any file. */
export async function gitFetch(folder) {
  await git(['fetch', 'origin'], { cwd: await checkFolder(folder), limit: NETWORK });
}

/** Takes over new commits only when nothing has to be merged. */
export async function gitPull(folder) {
  const { folder: cwd, upstream } = await gitStatus(folder);
  if (!upstream) throw new Error('This branch is not on GitHub yet, so there is nothing to get.');
  await git(['pull', '--ff-only'], { cwd, limit: NETWORK });
}

/** Uploads the current branch. `repo`, `branch` and `head` are what the user saw and confirmed. */
export async function gitPush({ folder, repo, branch, head }) {
  const now = await gitStatus(folder);
  if (!now.repo) throw new Error('This folder is not connected to a GitHub repository.');
  if (!now.branch) throw new Error('No branch is checked out in this folder.');
  if (!sameRepo(now.repo, repo) || now.branch !== branch || now.head !== head) throw new Error('The project changed in the meantime. Check it again.');
  const target = now.upstream?.startsWith('origin/') ? now.upstream.slice(7) : now.branch;
  await git(['push', '-u', 'origin', `HEAD:refs/heads/${target}`], { cwd: now.folder, limit: NETWORK });
}

/** Copies a repository into a new folder inside `parent` and returns that folder. */
export async function gitClone({ repo, parent }) {
  if (!isRepo(repo)) throw new Error('This is not a valid repository name.');
  if (typeof parent !== 'string' || !path.isAbsolute(parent) || !await fs.stat(parent).then((s) => s.isDirectory(), () => false)) throw new Error('That project folder does not exist.');
  const target = path.join(parent, repo.split('/')[1]);
  if (await fs.access(target).then(() => true, () => false)) throw new Error(`The folder ${target} already exists. Choose another place, or link the existing folder.`);
  await git(['clone', '-c', 'core.longpaths=true', `https://github.com/${repo}.git`, target], { cwd: parent, limit: CLONE });
  return target;
}
