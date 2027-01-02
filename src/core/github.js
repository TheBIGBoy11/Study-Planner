// Reads repositories from GitHub. It uses the sign-in that Git already keeps on this PC, asks for it each time,
// and never stores it, logs it or hands it to the interface. Nothing here changes anything on GitHub.
import os from 'node:os';
import { git } from './git.js';
import { isRepo } from './model.js';

const API = 'https://api.github.com';
const PAGES = 10;
const COMMITS = 20; // per page of the history

async function signIn() {
  const answer = await git(['credential', 'fill'], { cwd: os.homedir(), input: 'protocol=https\nhost=github.com\n\n', allowFail: true });
  const token = /^password=(.+)$/m.exec(answer || '')?.[1].trim();
  if (!token) throw new Error('Git is not signed in to GitHub on this PC.');
  return token;
}

async function read(token, path, { raw = false, missing } = {}) {
  let res;
  try {
    res = await fetch(API + path, {
      headers: { Authorization: `Bearer ${token}`, Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'study-planner' },
      signal: AbortSignal.timeout(20_000),
    });
    // 409 is GitHub's answer for a repository without any commit, 422 for a commit it does not know.
    if ([404, 409, 422].includes(res.status) && missing !== undefined) return missing;
    if (res.ok) return raw ? await res.text() : await res.json();
  } catch { throw new Error('GitHub could not be reached. Check your internet connection.'); }
  if (res.status === 401) throw new Error('GitHub did not accept the sign-in stored on this PC.');
  if (res.status === 404) throw new Error('GitHub does not show this repository. It may be deleted, renamed or not shared with you.');
  if (res.status === 429 || (res.status === 403 && res.headers.get('x-ratelimit-remaining') === '0')) throw new Error('GitHub allows no more requests for now. Try again later.');
  throw new Error(`GitHub answered with error ${res.status}.`);
}

const summary = (r) => ({
  name: r.full_name, private: r.private, description: r.description || '', language: r.language || '',
  branch: r.default_branch, archived: r.archived, pushedAt: r.pushed_at,
});

/** Every repository the signed-in account can open, last changed first. */
export async function githubRepos() {
  const token = await signIn();
  const user = read(token, '/user');
  const repos = [];
  let more = false;
  for (let page = 1; page <= PAGES; page++) {
    const list = await read(token, `/user/repos?sort=pushed&per_page=100&page=${page}`).catch(async (e) => { await user.catch(() => {}); throw e; });
    repos.push(...list.map(summary));
    more = list.length === 100;
    if (!more) break;
  }
  return { login: (await user).login, repos, more };
}

const check = (repo) => { if (!isRepo(repo)) throw new Error('This is not a valid repository name.'); return `/repos/${repo}`; };

const commitInfo = (c) => ({ id: c.sha.slice(0, 7), sha: c.sha, at: c.commit.author?.date, author: c.commit.author?.name || '', title: c.commit.message.split('\n')[0] });
const history = async (token, at, page) => {
  const list = await read(token, `${at}/commits?per_page=${COMMITS}&page=${page}`, { missing: [] });
  return { commits: list.map(commitInfo), page, more: list.length === COMMITS };
};

/** One page of older commits. Page 1 comes with the repository. */
export async function githubCommits({ repo, page }) {
  const at = check(repo);
  if (!Number.isInteger(page) || page < 1) throw new Error('This is not a valid page.');
  return history(await signIn(), at, page);
}

const KINDS = { added: 'new', copied: 'new', removed: 'deleted', renamed: 'renamed' };

/** One commit: what it changed, and the README and all files as they were right after it. */
export async function githubCommit({ repo, id }) {
  const at = check(repo);
  if (!/^[0-9a-f]{7,40}$/.test(id)) throw new Error('This is not a valid commit.');
  const token = await signIn();
  const c = await read(token, `${at}/commits/${id}`, { missing: null });
  if (!c) throw new Error('GitHub does not show this commit. It may not be uploaded yet.');
  const [readme, tree] = await Promise.all([
    read(token, `${at}/readme?ref=${c.sha}`, { raw: true, missing: '' }),
    read(token, `${at}/git/trees/${c.sha}?recursive=1`, { missing: { tree: [] } }),
  ]);
  const files = c.files || [];
  return {
    ...commitInfo(c), message: c.commit.message.split('\n').slice(1).join('\n').trim(), parent: c.parents?.[0]?.sha || '',
    additions: c.stats?.additions ?? 0, deletions: c.stats?.deletions ?? 0,
    changed: files.map((f) => ({ path: f.filename, kind: KINDS[f.status] || 'changed', from: f.previous_filename || '', additions: f.additions, deletions: f.deletions, patch: (f.patch || '').slice(0, 50_000) })),
    moreChanged: files.length >= 300,
    files: tree.tree.filter((f) => f.type !== 'tree').map((f) => f.path), moreFiles: Boolean(tree.truncated),
    readme: readme.slice(0, 200_000),
  };
}

export async function githubRepo(repo) {
  const at = check(repo);
  const token = await signIn();
  const [info, log, files, readme] = await Promise.all([
    read(token, at), history(token, at, 1),
    read(token, `${at}/contents`, { missing: [] }), read(token, `${at}/readme`, { raw: true, missing: '' }),
  ]);
  return {
    ...summary(info), openIssues: info.open_issues_count,
    ...log,
    files: files.map((f) => ({ name: f.name, folder: f.type === 'dir' })).sort((a, b) => b.folder - a.folder || a.name.localeCompare(b.name)),
    readme: readme.slice(0, 200_000),
  };
}

export async function githubIsPrivate(repo) {
  return (await read(await signIn(), check(repo))).private;
}
