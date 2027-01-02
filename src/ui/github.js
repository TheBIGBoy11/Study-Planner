// The GitHub pages and the repository section of an assignment. Only builds markup; actions live in app.js.
import { html, icon } from './html.js';
import { locale, plural, tr, trMessage } from './i18n.js';
import { markdown } from './markdown.js';

const when = (iso) => (iso ? new Date(iso).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' }) : tr('Not recorded'));
export const visibility = (isPrivate) => tr(isPrivate ? 'Private' : 'Public');
const NOT_SIGNED_IN = 'Git is not signed in to GitHub on this PC.';

/** Explains a problem, with the way out when only the sign-in is missing. */
const problem = (message, retry) => html`<div class="empty"><h3>${trMessage(message)}</h3>
  ${message === NOT_SIGNED_IN ? html`<p>${tr('Run this in PowerShell yourself, then try again. The app never sees your password.')}</p><pre tabindex="0">git credential-manager github login</pre>` : ''}${retry}</div>`;

/** `open` gives the link to a commit, or nothing if GitHub does not have it. */
export const commitList = (commits, open) => html`<div class="list">${commits.map((c, i) => html`<div class="row step"><div>${open?.(c, i) || html`<b>${c.title}</b>`}<span class="sub">${c.author}, ${when(c.at)}</span></div><code class="sub">${c.id}</code></div>`)}</div>`;

/** Opens on the first click, adds on the second. Modules that already contain the repository are ticked. */
const moduleMenu = (repo, { act, modules, withRepo }, cls = '') => {
  const inside = new Set(withRepo(repo).map((a) => a.moduleId));
  return html`<details class="menu" name="module-menu"><summary class="${cls}" aria-label="${tr('Add {name} to a module', { name: repo })}">${tr('Add to module')}</summary><div>${modules.map((m) => (inside.has(m.id)
    ? html`<span class="muted">✓ ${m.name}</span>` : act('repo-to-module', m.name, { id: repo, arg: m.id })))}${modules.length ? '' : act('new-module', tr('Add module'))}</div></details>`;
};
/** The places in the planner that belong to a repository, as links. */
const places = (repo, { go, modules, withRepo }) => withRepo(repo).map((a) => html`<div class="place">${go('assignment', a.id, `${modules.find((m) => m.id === a.moduleId).name} / ${a.title}`)}</div>`);

export function repoRows(repos, filter, tools) {
  const { go } = tools;
  const words = filter.trim().toLowerCase();
  const list = repos.filter((r) => `${r.name} ${r.description} ${r.language}`.toLowerCase().includes(words));
  if (!list.length) return html`<p class="muted">${tr('No repository matches your search.')}</p>`;
  return html`<div class="list">${list.map((r) => html`<div class="row repo-row">
    <div>${go('repo', r.name, r.name, 'link name')}${r.description && html`<span class="sub">${r.description}</span>`}${places(r.name, tools)}</div>
    <span class="sub">${r.language}</span><span class="sub">${visibility(r.private)}${r.archived && `, ${tr('archived')}`}</span>
    <span class="sub">${tr('Changed {when}', { when: when(r.pushedAt) })}</span>${moduleMenu(r.name, tools)}</div>`)}</div>`;
}

export function reposView(hub, filter, tools) {
  const { act, empty } = tools;
  const head = html`<div class="head"><h1>GitHub</h1><div class="actions">${hub.data || hub.error ? act('reload-repos', tr('Refresh')) : ''}</div></div>`;
  if (hub.error) return html`${head}<section>${problem(hub.error, act('reload-repos', tr('Try again')))}</section>`;
  if (!hub.data) return html`${head}<p class="muted">${tr('Loading from GitHub…')}</p>`;
  const { login, repos, more } = hub.data;
  return html`${head}<p class="muted">${tr('Signed in as {name} through Git on this PC. Loaded {when}.', { name: login, when: when(hub.at) })}</p>
    <section>${repos.length ? html`<div class="field search"><label for="repo-filter">${tr('Search repositories')}</label><input id="repo-filter" type="search" value="${filter}"></div>
      <div id="repo-list">${repoRows(repos, filter, tools)}</div>${more ? html`<p class="muted">${tr('Only the 1000 most recently changed repositories are listed.')}</p>` : ''}`
      : empty(tr('No repositories yet'), tr('Repositories you create on GitHub appear here.'))}</section>`;
}

export function repoView(name, info, tools) {
  const { act, go, crumbs, fact, empty } = tools;
  const linked = places(name, tools);
  const top = html`${crumbs(go('github', '', 'GitHub'), name)}<div class="head"><h1>${name.split('/')[1]}</h1><div class="actions">${act('reload-repo', tr('Refresh'), { id: name })}${act('open-github', tr('Open on GitHub'), { id: name })}${act('link-assignment', tr('Link to an assignment'), { id: name })}${moduleMenu(name, tools, 'primary')}</div></div>`;
  if (info?.error) return html`${top}<section>${problem(info.error, act('reload-repo', tr('Try again'), { id: name }))}</section>`;
  if (!info) return html`${top}<p class="muted">${tr('Loading from GitHub…')}</p>`;
  const r = info.data;
  return html`${top}${r.description && html`<p class="result">${r.description}</p>`}
    <dl class="facts">${fact(tr('Visibility'), visibility(r.private), r.private ? '' : tr('Everyone can see it'))}${fact(tr('Main branch'), r.branch)}${fact(tr('Language'), r.language || tr('Not recorded'))}
      ${fact(tr('Last upload'), when(r.pushedAt))}${fact(tr('Open issues and pull requests'), r.openIssues)}
      ${fact(tr('Linked assignments'), linked.length ? linked : tr('None'))}</dl>
    <section><h2 class="head">${tr('Latest commits')}</h2>${r.commits.length ? html`<p class="muted hint">${tr('Open a commit to see its files and the README from that time.')}</p>${commitList(r.commits, (c) => go('commit', `${name}@${c.sha}`, c.title, 'link name'))}${r.more ? html`<div class="actions git-actions">${act('older-commits', tr('Show older commits'), { id: name })}</div>` : ''}` : empty(tr('No commits yet'), tr('This repository is still empty.'))}</section>
    ${r.files.length ? html`<section><h2 class="head">${tr('Files')}</h2><div class="list note"><ul class="files">${r.files.map((f) => html`<li>${f.name}${f.folder ? '/' : ''}</li>`)}</ul></div></section>` : ''}
    ${r.readme.trim() ? html`<section><h2 class="head">README</h2><div class="list note">${markdown(r.readme)}</div></section>` : ''}`;
}

const SHOWN = 1000;
export function commitView(repo, info, { act, go, crumbs, fact, empty }) {
  const c = info?.data;
  const top = html`${crumbs(go('github', '', 'GitHub'), go('repo', repo, repo), c?.id || tr('One commit'))}<div class="head"><h1>${c?.title || tr('One commit')}</h1>${c?.parent ? html`<div class="actions">${go('commit', `${repo}@${c.parent}`, tr('Previous commit'), '')}</div>` : ''}</div>`;
  if (info?.error) return html`${top}<section>${problem(info.error, act('reload-commit', tr('Try again')))}</section>`;
  if (!c) return html`${top}<p class="muted">${tr('Loading from GitHub…')}</p>`;
  const amount = (f) => html`<span class="sub">+${f.additions} −${f.deletions}</span>`;
  return html`${top}${c.message && html`<p class="result">${c.message}</p>`}
    <dl class="facts">${fact(tr('Author'), c.author || tr('Not recorded'))}${fact(tr('Date'), when(c.at))}${fact(tr('Changed files'), `${c.changed.length}${c.moreChanged ? '+' : ''}`)}${fact(tr('Lines'), `+${c.additions} −${c.deletions}`)}</dl>
    <section><h2 class="head">${tr('Changed in this commit')}</h2>${c.changed.length ? html`<div class="list note"><ul class="files">${c.changed.map((f) => html`<li>${f.patch
      ? html`<details class="patch"><summary>${fileLabel(f)} ${amount(f)}</summary><pre tabindex="0">${f.patch}</pre></details>` : html`${fileLabel(f)} ${amount(f)}`}</li>`)}</ul>${c.moreChanged ? html`<small>${tr('Only the first 300 files are listed.')}</small>` : ''}</div>`
      : empty(tr('No files changed'), tr('This commit has only a message.'))}</section>
    ${c.files.length ? html`<section><h2 class="head">${tr('All files at that time')}</h2><div class="list note"><details class="patch" ${c.files.length <= 40 ? html`open` : ''}><summary>${plural(c.files.length, 'file')}</summary><ul class="files">${c.files.slice(0, SHOWN).map((f) => html`<li>${f}</li>`)}</ul></details>${c.files.length > SHOWN || c.moreFiles ? html`<small>${tr('The list is too long and is not complete.')}</small>` : ''}</div></section>` : ''}
    <section><h2 class="head">${tr('README at that time')}</h2>${c.readme.trim() ? html`<div class="list note">${markdown(c.readme)}</div>` : empty(tr('No README at that time'), tr('The repository had no README after this commit, or it was empty.'))}</section>`;
}

const KIND = { new: 'New', changed: 'Changed', deleted: 'Deleted', renamed: 'Renamed', conflict: 'Conflict' };
export const fileLabel = (f) => html`${f.path} <span class="sub">${tr(KIND[f.kind])}${f.from ? ` (${f.from})` : ''}</span>`;

/** The part of the repository section that depends on the folder. Shown again after every Git action. */
export function gitPanel(assignment, info, busy, { act, go, fact }) {
  const { id, repo } = assignment;
  if (busy) return html`<div class="list note"><p>${trMessage(busy)}</p></div>`;
  if (info?.error) return problem(info.error, html`<div class="actions">${act('git-refresh', tr('Try again'), { id })}${act('git-folder', tr('Choose another folder'), { id })}</div>`);
  if (!info) return html`<p class="muted">${tr('Reading the Git status…')}</p>`;
  const conflicts = info.files.some((f) => f.kind === 'conflict');
  const online = Boolean(info.repo && info.branch);
  return html`<dl class="facts git-facts">${fact(tr('Branch'), info.branch || tr('No branch checked out'), info.upstream ? tr('Connected with {name}', { name: info.upstream }) : tr('Not on GitHub yet'))}
      ${fact(tr('Changed files'), info.files.length, info.files.length ? tr('Not committed yet') : tr('Everything is committed'))}
      ${fact(tr('To upload'), plural(info.ahead, 'commit'))}
      ${fact(tr('To get'), info.upstream ? plural(info.behind, 'commit') : tr('Unknown'), info.upstream ? tr('As of the last contact with GitHub') : '')}</dl>
    ${conflicts ? html`<p class="notice"><b>${tr('Some files have conflicts. Solve them in a Git program first.')}</b></p>` : ''}
    ${!info.repo ? html`<p class="muted">${tr('This folder is not connected to a GitHub repository. You can commit, but not upload.')}</p>` : ''}
    <div class="actions git-actions">${info.files.length && !conflicts ? act('git-commit', tr('Commit…'), { id, cls: 'primary' }) : ''}
      ${online && info.head && (info.ahead || !info.upstream) ? act('git-push', tr('Upload…'), { id, cls: info.files.length ? '' : 'primary' }) : ''}
      ${online && info.upstream ? act('git-pull', tr('Get changes'), { id }) : ''}${info.repo ? act('git-fetch', tr('Check GitHub'), { id }) : ''}
      ${act('git-refresh', tr('Refresh'), { id })}</div>
    ${info.files.length ? html`<div class="list note"><h3>${tr('Changed files')}</h3><ul class="files">${info.files.slice(0, 100).map((f) => html`<li>${fileLabel(f)}</li>`)}</ul>${info.files.length > 100 ? html`<small>${tr('And {n} more.', { n: info.files.length - 100 })}</small>` : ''}</div>` : ''}
    ${info.recent.length ? html`<h3 class="git-title">${tr('Latest commits on this PC')}</h3>${commitList(info.recent, (c, i) => info.repo && info.upstream && i >= info.ahead && go('commit', `${info.repo}@${c.id}`, c.title, 'link name'))}` : ''}`;
}

export function repoSection(a, panel, { act, go, empty }) {
  const { id, repo, repoFolder } = a;
  const linked = repo || repoFolder;
  return html`<section id="repository"><div class="head"><h2>${tr('Repository')}</h2>${linked ? html`<div class="actions">${repoFolder ? act('open-folder', tr('Open folder'), { id }) : ''}${repo ? act('open-github', tr('Open on GitHub'), { id: repo }) : ''}${act('unlink-repo', tr('Unlink'), { id })}</div>` : ''}</div>
    ${!linked ? empty(tr('No repository linked'), tr('Link a GitHub repository to see its state here, commit your work and upload it. Or choose a Git folder you already have on this PC.'), html`<div class="actions">${act('link-repo', tr('Link repository'), { id })}${act('git-folder', tr('Choose folder on this PC'), { id })}</div>`) : html`
      <p class="repo-line">${icon('branch')}${repo ? go('repo', repo, repo, 'link name') : tr('Not connected to GitHub')}</p>
      ${repoFolder ? html`<ul class="files"><li>${repoFolder}</li></ul><div id="git">${panel}</div>`
        : empty(tr('Not on this PC yet'), tr('Copy the repository to this PC, or choose the folder if you already have it.'), html`<div class="actions">${act('git-clone', tr('Copy to this PC'), { id, cls: 'primary' })}${act('git-folder', tr('Choose existing folder'), { id })}</div>`)}`}</section>`;
}
