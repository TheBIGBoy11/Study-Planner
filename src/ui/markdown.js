// Shows Claude Code's Markdown answers as formatted text. All text goes through html``, so it is always
// escaped: an answer can never add its own markup, scripts, images or clickable links.
import { html } from './html.js';

const INLINE = /(`+)([\s\S]+?)\1(?!`)|\*\*(?=\S)([\s\S]+?)\*\*|__(?=\S)([\s\S]+?)__(?!\w)|(?<![\w*])\*(?=[^\s*])([^*]*[^\s*])\*(?![\w*])|\[([^\]]+)\]\(([^)\s]+)\)/;

function inline(text) {
  const out = [];
  let rest = text;
  for (let m; (m = INLINE.exec(rest)); rest = rest.slice(m.index + m[0].length)) {
    out.push(rest.slice(0, m.index));
    if (m[1]) out.push(html`<code>${m[2].trim() || m[2]}</code>`);
    else if (m[3] || m[4]) out.push(html`<strong>${inline(m[3] || m[4])}</strong>`);
    else if (m[5]) out.push(html`<em>${inline(m[5])}</em>`);
    else out.push(inline(m[6]), m[6] === m[7] ? '' : ` (${m[7]})`);
  }
  out.push(rest);
  return out;
}

const FENCE = /^\s*(`{3,}|~{3,})/;
const HEADING = /^ {0,3}(#{1,6})\s+(.+?)\s*#*$/;
const RULE = /^ {0,3}([-*_])(\s*\1){2,}\s*$/;
const ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
const QUOTE = /^ {0,3}>\s?/;
const DIVIDER = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
const isTable = (lines, i) => lines[i].includes('|') && lines[i + 1]?.includes('|') && DIVIDER.test(lines[i + 1]);
const startsBlock = (lines, i) => [FENCE, HEADING, RULE, ITEM, QUOTE].some((r) => r.test(lines[i])) || isTable(lines, i);
// A | inside `code` or written as \| belongs to the cell.
const cells = (line) => (line.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '').match(/(?:`[^`]*`|\\\||[^|])+|(?<=\|)(?=\|)/g) || []).map((c) => c.replaceAll('\\|', '|').trim());

function list(lines, start) {
  const [, indent, marker] = ITEM.exec(lines[start]);
  const ordered = /\d/.test(marker);
  const items = [];
  let i = start;
  while (i < lines.length) {
    const m = ITEM.exec(lines[i]);
    if (!m || m[1].length < indent.length || (m[1].length === indent.length && /\d/.test(m[2]) !== ordered)) break;
    const body = [m[3]];
    const inner = m[1].length + m[2].length + 1;
    for (i++; i < lines.length; i++) {
      const next = lines[i];
      const depth = next.length - next.trimStart().length;
      if (!next.trim()) {
        // A blank line only continues the item when indented text follows it.
        const after = lines[i + 1] ?? '';
        if (!after.trim() || after.length - after.trimStart().length <= indent.length) break;
        body.push('');
      } else if (depth > indent.length) body.push(next.slice(Math.min(depth, inner)));
      else if (!startsBlock(lines, i)) body.push(next);
      else break;
    }
    items.push(html`<li>${blocks(body, true)}</li>`);
    // Items may be separated by one blank line.
    if (i < lines.length && !lines[i].trim() && ITEM.exec(lines[i + 1] ?? '')?.[1].length === indent.length) i++;
  }
  return [ordered ? html`<ol start="${parseInt(marker, 10)}">${items}</ol>` : html`<ul>${items}</ul>`, i];
}

function blocks(lines, tight = false) {
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    let m;
    if (!line.trim()) i++;
    else if ((m = FENCE.exec(line))) {
      const code = [];
      for (i++; i < lines.length && !lines[i].trim().startsWith(m[1]); i++) code.push(lines[i]);
      i++;
      out.push(html`<pre tabindex="0">${code.join('\n')}</pre>`);
    } else if ((m = HEADING.exec(line))) {
      out.push(m[1].length < 3 ? html`<h4 class="big">${inline(m[2])}</h4>` : html`<h4>${inline(m[2])}</h4>`);
      i++;
    } else if (RULE.test(line)) { out.push(html`<hr>`); i++; }
    else if (isTable(lines, i)) {
      const head = cells(line);
      const rows = [];
      for (i += 2; i < lines.length && lines[i].trim() && lines[i].includes('|'); i++) rows.push(cells(lines[i]));
      out.push(html`<div class="table" tabindex="0"><table><thead><tr>${head.map((c) => html`<th>${inline(c)}</th>`)}</tr></thead><tbody>${rows.map((r) => html`<tr>${head.map((_, n) => html`<td>${inline(r[n] ?? '')}</td>`)}</tr>`)}</tbody></table></div>`);
    } else if (ITEM.test(line)) {
      const [el, next] = list(lines, i);
      out.push(el);
      i = next;
    } else if (QUOTE.test(line)) {
      const quote = [];
      for (; i < lines.length && QUOTE.test(lines[i]); i++) quote.push(lines[i].replace(QUOTE, ''));
      out.push(html`<blockquote>${blocks(quote)}</blockquote>`);
    } else {
      const text = [line.trim()];
      for (i++; i < lines.length && lines[i].trim() && !startsBlock(lines, i); i++) text.push(lines[i].trim());
      const body = inline(text.join('\n'));
      out.push(tight && !out.length ? body : html`<p>${body}</p>`);
    }
  }
  return out;
}

export const markdown = (text) => html`<div class="answer">${blocks(String(text).replace(/\r\n?/g, '\n').split('\n'))}</div>`;
