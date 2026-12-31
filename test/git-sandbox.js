// A throwaway stand-in for GitHub: github.com addresses lead to bare repositories in a temporary folder,
// the sign-in is made up, and the settings of the person's own Git are not read.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';

export async function gitSandbox(dir) {
  const url = (p) => `file:///${p.replaceAll('\\', '/').replace(/^\//, '')}`;
  const remotes = path.join(dir, 'remotes');
  const config = path.join(dir, 'gitconfig');
  await fs.mkdir(path.join(remotes, 'me'), { recursive: true });
  await fs.writeFile(config, `[user]\n\tname = Tester\n\temail = tester@example.invalid\n[init]\n\tdefaultBranch = main\n[core]\n\tautocrlf = false\n[credential]\n\thelper = "!f() { echo username=me; echo password=made-up; }; f"\n[url "${url(remotes)}/"]\n\tinsteadOf = https://github.com/\n`);
  const env = { GIT_CONFIG_GLOBAL: config, GIT_CONFIG_NOSYSTEM: '1' };
  const before = Object.fromEntries(Object.keys(env).map((k) => [k, process.env[k]]));
  Object.assign(process.env, env);
  const run = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const demo = path.join(remotes, 'me', 'Demo.git');
  run(dir, 'init', '--bare', '-q', demo);
  /** A second PC that also works on the repository. */
  const other = path.join(dir, 'other');
  run(dir, 'clone', '-q', 'https://github.com/me/Demo.git', other);
  const elsewhere = async (file, text) => {
    await fs.writeFile(path.join(other, file), text);
    run(other, 'add', '-A'); run(other, 'commit', '-q', '-m', `Add ${file}`); run(other, 'push', '-q', '-u', 'origin', 'HEAD');
  };
  await elsewhere('README.md', '# Demo\n');
  return { run, demo, other, elsewhere, restore: () => { for (const [k, v] of Object.entries(before)) if (v === undefined) delete process.env[k]; else process.env[k] = v; } };
}
