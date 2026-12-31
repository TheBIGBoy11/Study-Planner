// Reads repositories from GitHub. It uses the sign-in that Git already keeps on this PC, asks for it each time,
// and never stores it, logs it or hands it to the interface. Nothing here changes anything on GitHub.
import os from 'node:os';
import { git } from './git.js';
import { isRepo } from './model.js';

const API = 'https://api.github.com';
const PAGES = 10;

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
    // 409 is GitHub's answer for a repository without any commit.
    if ([404, 409].includes(res.status) && missing !== undefined) return missing;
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

export async function githubRepo(repo) {
  const at = check(repo);
  const token = await signIn();
  const [info, commits, files, readme] = await Promise.all([
    read(token, at), read(token, `${at}/commits?per_page=10`, { missing: [] }),
    read(token, `${at}/contents`, { missing: [] }), read(token, `${at}/readme`, { raw: true, missing: '' }),
  ]);
  return {
    ...summary(info), openIssues: info.open_issues_count,
    commits: commits.map((c) => ({ id: c.sha.slice(0, 7), at: c.commit.author?.date, author: c.commit.author?.name || '', title: c.commit.message.split('\n')[0] })),
    files: files.map((f) => ({ name: f.name, folder: f.type === 'dir' })).sort((a, b) => b.folder - a.folder || a.name.localeCompare(b.name)),
    readme: readme.slice(0, 200_000),
  };
}

export async function githubIsPrivate(repo) {
  return (await read(await signIn(), check(repo))).private;
}
