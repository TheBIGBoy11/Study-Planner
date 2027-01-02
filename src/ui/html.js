// Small helpers: escaped templates, icons and dialogs.
import { tr, trMessage } from './i18n.js';

class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const put = (v) => (v === null || v === undefined || v === false ? '' : v instanceof Raw ? v.s : Array.isArray(v) ? v.map(put).join('') : esc(v));
/** Every inserted value is escaped unless it was itself built with html``. */
export const html = (parts, ...values) => new Raw(parts.reduce((out, p, i) => out + put(values[i - 1]) + p));

const PATHS = {
  book: 'M4 5a2 2 0 0 1 2-2h14v16H6a2 2 0 0 0-2 2zM4 19V5M8 7h8',
  code: 'm8 7-5 5 5 5M16 7l5 5-5 5M14 4l-4 16',
  sigma: 'M18 7V4H6l7 8-7 8h12v-3',
  flask: 'M9 3h6M10 3v6L4.5 18.5A1.7 1.7 0 0 0 6 21h12a1.7 1.7 0 0 0 1.500-2.500L14 9V3M7.500 15h9',
  chart: 'M4 4v16h16M8 16v-4M12 16V8M16 16v-6',
  globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
  scale: 'M12 4v16M7 20h10M5 7h14M5 7l-3 7h6zM19 7l-3 7h6z',
  pen: 'm4 20 1-5L16 4l4 4L9 19zM14 6l4 4',
  people: 'M9 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM3 20c0-4 2.500-6 6-6s6 2 6 6M16 4.500a3.500 3.500 0 0 1 0 6M17.500 14.500c2.300.700 3.500 2.500 3.500 5.500',
  heart: 'M12 20S4 15 4 9a4 4 0 0 1 8-1 4 4 0 0 1 8 1c0 6-8 11-8 11z',
  network: 'M9 3h6v5H9zM3 16h6v5H3zM15 16h6v5h-6zM12 8v4M6 16v-4h12v4',
  cap: 'M2 9l10-5 10 5-10 5zM6 11v5c3 3 9 3 12 0v-5M22 9v6',
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
  prompt: 'M4 5h16v11H10l-4 4v-4H4zM8 9h8M8 12h5',
  data: 'M4 6c0-4 16-4 16 0v12c0 4-16 4-16 0zM4 6c0 4 16 4 16 0M4 12c0 4 16 4 16 0',
  plus: 'M12 5v14M5 12h14',
  schedule: 'M4 4v16h16M8 7h7M10 12h8M8 17h5',
  timetable: 'M4 5h16v15H4zM4 10h16M9 3v4M15 3v4M9 10v10M15 10v10',
  branch: 'M7 8v8M7 8a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5zM7 21a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5zM17 10a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5zM17 10c0 4-10 2-10 6',
  caret: 'm9 6 6 6-6 6',
  play: 'M8 5l11 7-11 7z',
  stop: 'M7 7h10v10H7z',
};
export const MODULE_ICONS = { book: 'Book', code: 'Programming', sigma: 'Mathematics', flask: 'Science', chart: 'Statistics', globe: 'Languages', scale: 'Law', pen: 'Writing', people: 'Social studies', heart: 'Health', network: 'Systems', cap: 'General studies' };
export const icon = (name) => html`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${PATHS[name] || PATHS.book}"/></svg>`;

let toastTimer;
export function toast(message, isError = false) {
  const el = document.querySelector('#toast');
  // An open dialog covers the page, so the message has to live inside it to stay visible.
  (document.querySelector('dialog[open]') || document.body).append(el);
  el.textContent = message;
  el.className = isError ? 'show error' : 'show';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = ''; }, isError ? 9000 : 3500);
}

/** Opens a modal. `onSubmit(form, button)` may throw to show an error and keep the dialog open. */
export function openDialog({ title, body, submit, extra, cancel = tr('Cancel'), danger, guard = true, onSubmit, onReady, wide }) {
  return new Promise((resolve) => {
    const el = document.createElement('dialog');
    if (wide) el.className = 'wide';
    el.setAttribute('aria-labelledby', 'dialog-title');
    el.innerHTML = html`<form novalidate>
      <h2 id="dialog-title">${title}</h2>
      <div class="dialog-body">${body}</div>
      <p class="form-error" role="alert"></p>
      <div class="actions end">
        <button type="button" data-cancel>${cancel}</button>
        ${extra && html`<button value="extra">${extra}</button>`}
        ${submit && html`<button value="main" class="${danger ? 'danger' : 'primary'}">${submit}</button>`}
      </div></form>`;
    document.body.append(el);
    const form = el.querySelector('form');
    const opener = document.activeElement;
    let result = null, dirty = false, warned = false, busy = false;
    const tryClose = () => {
      if (busy) return;
      if (dirty && !warned) {
        warned = true;
        el.querySelector('.form-error').textContent = tr('You have unsaved changes. Close again to discard them.');
      } else finish();
    };
    form.addEventListener('input', () => { dirty = Boolean(submit) && guard; warned = false; form.classList.toggle('changed', dirty); });
    el.addEventListener('cancel', (e) => { e.preventDefault(); tryClose(); });
    el.querySelector('[data-cancel]').addEventListener('click', tryClose);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (busy) return;
      busy = true;
      try {
        result = (await onSubmit?.(form, e.submitter?.value)) ?? true;
        finish();
      } catch (err) {
        el.querySelector('.form-error').textContent = trMessage(err.message);
      } finally { busy = false; }
    });
    // Not tied to the dialog's "close" event: that waits for the next drawn frame, which a covered window never gets.
    const finish = () => {
      el.close();
      document.body.append(document.querySelector('#toast'));
      el.remove();
      if (opener?.isConnected) opener.focus();
      resolve(result);
    };
    el.showModal();
    onReady?.(form, el);
  });
}

export const confirmDialog = (title, text, submit, danger = true) => openDialog({ title, body: html`<p>${text}</p>`, submit, danger });

export function field(f, value) {
  const id = `f-${f.name}`;
  const v = value ?? '';
  let input;
  if (f.type === 'textarea') input = html`<textarea id="${id}" name="${f.name}" rows="${f.rows || 3}" placeholder="${f.placeholder || ''}">${v}</textarea>`;
  else if (f.type === 'select') input = html`<select id="${id}" name="${f.name}">${f.options.map(([k, label]) => html`<option value="${k}" ${k === v ? html`selected` : ''}>${label}</option>`)}</select>`;
  else if (f.type === 'icons') {
    return html`<fieldset class="icon-picker"><legend>${f.label}</legend>${Object.entries(MODULE_ICONS).map(([k, label]) => html`<label title="${tr(label)}"><input type="radio" name="${f.name}" value="${k}" aria-label="${tr(label)}" ${k === (v || 'book') ? html`checked` : ''}>${icon(k)}</label>`)}</fieldset>`;
  } else if (f.type === 'colors') {
    return html`<fieldset class="icon-picker"><legend>${f.label}</legend>${f.options.map(([k, label]) => html`<label title="${label}"><input type="radio" name="${f.name}" value="${k}" aria-label="${label}" ${k === v ? html`checked` : ''}><span class="swatch c-${k}"></span></label>`)}</fieldset>`;
  } else input = html`<input id="${id}" name="${f.name}" type="${f.type || 'text'}" value="${v}" ${f.type === 'number' ? html`min="0" step="${f.step || 1}" max="${f.max || 100000}"` : ''} placeholder="${f.placeholder || ''}">`;
  return html`<div class="field ${f.half ? 'half' : ''}"><label for="${id}">${f.label}</label>${input}${f.hint && html`<small>${f.hint}</small>`}</div>`;
}

export async function formDialog({ title, fields, values = {}, submit = tr('Save'), extra, onSubmit }) {
  return openDialog({
    title, submit, extra, body: html`<div class="fields">${fields.map((f) => field(f, values[f.name]))}</div>`,
    onSubmit: (form, button) => {
      if (button === 'extra') return 'extra';
      const out = {};
      for (const f of fields) {
        const el = form.elements[f.name];
        if (el.validity?.badInput) throw new Error(tr('{what} is not complete or not valid.', { what: f.label }));
        const raw = el.value.trim();
        if (f.required && !raw) { el.focus?.(); throw new Error(`${f.label} is required.`); }
        out[f.name] = f.type === 'number' ? (raw === '' ? null : Number(raw)) : raw;
      }
      return onSubmit(out);
    },
  });
}
