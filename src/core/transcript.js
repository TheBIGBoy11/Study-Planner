// Read-only import of Claude Code session files (~/.claude/projects/**/*.jsonl).
// This is an internal, undocumented format: anything not recognised is reported as null, never guessed.
import fs from 'node:fs/promises';
import path from 'node:path';

const EDIT_TOOLS = { Edit: 'file_path', MultiEdit: 'file_path', Write: 'file_path', NotebookEdit: 'notebook_path' };

export function parseTranscript(raw) {
  const prompts = [];
  const usage = new Map();
  const edits = new Map();
  const failed = new Set();
  const answered = new Set();
  let title = null, sessionId = null, cwd = null, firstAt = null, lastAt = null, skipped = 0;

  for (const line of raw.split('\n')) {
    if (!line.trim()) continue;
    let row;
    try { row = JSON.parse(line); } catch { skipped++; continue; }
    if (row.sessionId) sessionId ??= row.sessionId;
    if (row.type === 'custom-title' && row.customTitle) title = row.customTitle;
    if (row.isSidechain || (row.type !== 'user' && row.type !== 'assistant')) continue;
    cwd ??= row.cwd ?? null;
    if (row.timestamp) { firstAt ??= row.timestamp; lastAt = row.timestamp; }
    const content = row.message?.content;
    const blocks = Array.isArray(content) ? content : [];

    if (row.type === 'user') {
      for (const b of blocks) {
        if (b.type !== 'tool_result') continue;
        answered.add(b.tool_use_id);
        if (b.is_error) failed.add(b.tool_use_id);
      }
      const automatic = row.isMeta || row.isCompactSummary || row.toolUseResult || (row.origin && row.origin.kind !== 'human');
      if (automatic || blocks.some((b) => b.type === 'tool_result')) continue;
      const text = (typeof content === 'string' ? content : blocks.filter((b) => b.type === 'text').map((b) => b.text).join('\n'))
        .replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '')
        .replace(/<\/?pasted_content\b[^>]*>/g, '')
        .trim();
      if (text) prompts.push({ externalId: row.uuid, text, at: row.timestamp ?? null });
    } else {
      // One reply is stored as several rows that repeat the same usage, so count each message id once.
      if (row.message?.id && row.message.usage) usage.set(row.message.id, row.message.usage);
      for (const b of blocks) {
        const key = b.type === 'tool_use' && Object.hasOwn(EDIT_TOOLS, b.name) ? EDIT_TOOLS[b.name] : null;
        if (key && b.input?.[key]) edits.set(b.id, b.input[key]);
      }
    }
  }

  const sum = (key) => [...usage.values()].reduce((n, u) => n + (Number(u[key]) || 0), 0);
  const files = [...new Set([...edits].filter(([id]) => answered.has(id) && !failed.has(id)).map(([, f]) => f))];
  return {
    sessionId, title, cwd, firstAt, lastAt, prompts, files, skippedLines: skipped,
    tokens: usage.size ? {
      input: sum('input_tokens'), cacheWrite: sum('cache_creation_input_tokens'),
      cacheRead: sum('cache_read_input_tokens'), output: sum('output_tokens'),
    } : null,
  };
}

/** Lists main session files, newest first. Sub-agent files live in nested folders and are not imported. */
export async function listSessions(root) {
  const found = [];
  const folders = await fs.readdir(root, { withFileTypes: true }).catch((e) => {
    if (e.code === 'ENOENT') return [];
    throw e;
  });
  for (const folder of folders.filter((f) => f.isDirectory())) {
    for (const name of await fs.readdir(path.join(root, folder.name)).catch(() => [])) {
      if (!name.endsWith('.jsonl')) continue;
      const key = `${folder.name}/${name}`;
      try {
        const file = path.join(root, folder.name, name);
        const s = parseTranscript(await fs.readFile(file, 'utf8'));
        if (!s.sessionId) continue;
        found.push({ key, title: s.title, cwd: s.cwd, lastAt: s.lastAt, promptCount: s.prompts.length });
      } catch { /* unreadable session: not offered */ }
    }
  }
  return found.sort((a, b) => (b.lastAt || '').localeCompare(a.lastAt || ''));
}

export async function readSession(root, key) {
  const file = path.resolve(root, key);
  if (!file.startsWith(path.resolve(root) + path.sep) || !file.endsWith('.jsonl')) throw new Error('Invalid session.');
  const session = parseTranscript(await fs.readFile(file, 'utf8'));
  if (!session.sessionId) throw new Error('This file is not in a format the importer recognises.');
  return session;
}
