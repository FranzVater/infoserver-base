import { t } from './texts.js';

// Shared option lists (is_users.status, is_persons.sex) — kept in one place
// so forms that edit the same column can't drift out of sync with each other.
export const USER_STATUS_OPTIONS = [
   ['1', 'aktiv'], ['2', 'beantragt'], ['3', 'gekündigt'],
   ['4', 'ehemalig'], ['5', 'verstorben'], ['6', 'ausgeschlossen'],
];

export const SEX_OPTIONS = [
   ['', 'keine Angabe'], ['w', 'weiblich'], ['m', 'männlich'], ['d', 'divers'],
];

// Lucide icons (material.icons/lucide/icons/<name>.svg) for buttons and links: 1em large,
// take the text colour, sit on the text line. Add the elements of further icons here.
const LUCIDE = {
   'pencil':        '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/>',
   'trash-2':       '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/>',
   'file-pen-line': '<path d="m18 5-2.414-2.414A2 2 0 0 0 14.172 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2"/><path d="M21.378 12.626a1 1 0 0 0-3.004-3.004l-4.01 4.012a2 2 0 0 0-.506.854l-.837 2.87a.5.5 0 0 0 .62.62l2.87-.837a2 2 0 0 0 .854-.506z"/><path d="M8 18h1"/>',
   'chevron-up':    '<path d="m18 15-6-6-6 6"/>',
   'chevron-down':  '<path d="m6 9 6 6 6-6"/>',
   'x':             '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
   'folder':        '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
   'lock':          '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
};
// No single quotes or line breaks: the markup may also go into client-side JS strings
export function icon(name) {
   return `<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:-0.125em">${LUCIDE[name] ?? ''}</svg>`;
}
export const ICON_PENCIL = icon('pencil');

export function esc(s) {
   return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// onclick-Attribut für Links, deren Aktion etwas ändert: schickt die Link-URL per POST
// (bei GET verwirft lib/getActions.js solche Aktionen), optional nach einer Rückfrage.
// Verwendung: `<a href="…?action=signup&id=1" onclick="${postOnClick('Wirklich?')}">`
export function postOnClick(confirmText) {
   const ask = confirmText ? `if(!confirm(${JSON.stringify(confirmText)}))return false;` : '';
   return esc(`${ask}var f=document.createElement('form');f.method='post';f.action=this.href;`
            + `document.body.appendChild(f);f.submit();return false;`);
}

// Resolve a relative redirect URL against the current page URL.
// e.g. ctx.url="/coop/works/de/wikipage/portal.admin.tags/edit.html", relative="_wiki.html"
// → "/coop/works/de/wikipage/portal.admin.tags/_wiki.html"
export function resolveRedirect(ctx, relative) {
   const base = ctx.url.substring(0, ctx.url.lastIndexOf('/') + 1);
   const parts = (base + relative).split('/');
   const result = [];
   for (const p of parts) {
      if (p === '..') result.pop();
      else if (p !== '.') result.push(p);
   }
   return result.join('/');
}

// Normalize a param value to an array of non-empty strings.
export function toArray(v) {
   if (v == null) return [];
   if (Array.isArray(v)) return v.filter(x => x !== '');
   return String(v).split(/[\s,]+/).filter(x => x !== '');
}

// Returns a lookup function help(datasym) → text string (or '') for a given prefix+lang.
// Texts are loaded from is_texts with symbol pattern `help_<prefix>_<datasym>`.
export function makeHelpGetter(prefix, lang = 'de') {
   return (datasym) => t(`help_${prefix}_${datasym}`, lang, '');
}

// Shorthand for common UI strings from is_texts (ui_* symbols).
export function ui(symbol, lang = 'de') {
   return t(`ui_${symbol}`, lang, '');
}

// Standard group options prepend for publisher/viewer selects.
export function groupOptionsPrefix(lang = 'de') {
   return [
      ['1', t('ui_public', lang, '')    || '1 – öffentlich'],
      ['2', t('ui_registered', lang, '') || '2 – Registrierte User'],
   ];
}

// Render a table row for a form field.
// type: 'text' | 'select' | 'select_single' | 'checkbox' | 'textarea' | 'number' | 'date'
// options: [[value, label], ...] for select types
// value: string or array (for multi-select)
// missing: bool — mark label as missing
// helptext: optional help text string — renders ❓ icon next to label when set
// lang: used for UI string lookups (select placeholder)
export function makeRow({ datasym, label, mandatory = false, editable = true, type, value, options = [], missing = false, helptext = '', lang = 'de' }) {
   const labelClass = missing ? 'form_label_undef' : 'form_label';
   const star = mandatory ? ' *' : '';
   const help = helptext
      ? `<span class="helpbutton" id="help_${esc(datasym)}" data-helptext="${esc(helptext)}">&#10067;</span>`
      : '';
   let input = '';

   if (!editable) {
      const display = Array.isArray(value) ? value.map(esc).join(', ') : esc(value);
      const hidden  = Array.isArray(value)
         ? value.map(v => `<input type="hidden" name="${esc(datasym)}" value="${esc(v)}">`).join('')
         : `<input type="hidden" name="${esc(datasym)}" value="${esc(value)}">`;
      input = `<span class="form_in_ro">${display}</span>${hidden}`;
   } else if (type === 'date') {
      input = `<input type="text" name="${esc(datasym)}" value="${esc(value)}" size="12" class="datepicker">`;
   } else if (type === 'text') {
      input = `<input type="text" name="${esc(datasym)}" value="${esc(value)}" size="40">`;
   } else if (type === 'number') {
      input = `<input type="number" name="${esc(datasym)}" value="${esc(value)}" style="width:8em;">`;
   } else if (type === 'textarea') {
      const text = Array.isArray(value) ? value.join('\n') : String(value ?? '');
      input = `<textarea name="${esc(datasym)}" rows="4" cols="50">${esc(text)}</textarea>`;
   } else if (type === 'select') {
      const selected = new Set((Array.isArray(value) ? value : [value]).map(String));
      input = `<select name="${esc(datasym)}" class="chosen-select-multi" multiple style="width:100%">\n`;
      let inGroup = false;
      for (const [optVal, optLabel] of options) {
         if (optVal === null) {
            if (inGroup) input += `</optgroup>\n`;
            input += `<optgroup label="${esc(optLabel)}">\n`;
            inGroup = true;
         } else {
            const sel = selected.has(String(optVal)) ? ' selected' : '';
            input += `<option value="${esc(optVal)}"${sel}>${esc(optLabel)}</option>\n`;
         }
      }
      if (inGroup) input += `</optgroup>\n`;
      input += `</select>`;
   } else if (type === 'select_single') {
      const placeholder = t('ui_select_empty', lang, '') || '-- bitte wählen --';
      input = `<select name="${esc(datasym)}" class="chosen-select" style="width:100%">\n<option value="">${esc(placeholder)}</option>\n`;
      for (const [optVal, optLabel] of options) {
         const sel = String(value) === String(optVal) ? ' selected' : '';
         input += `<option value="${esc(optVal)}"${sel}>${esc(optLabel)}</option>\n`;
      }
      input += `</select>`;
   } else if (type === 'checkbox') {
      const checked = (value === 'true' || value === '1' || value === true) ? ' checked' : '';
      input = `<input type="hidden" name="type_${esc(datasym)}" value="checkbox">`
            + `<input type="checkbox" name="${esc(datasym)}" value="true"${checked}>`;
   }

   return `<tr>\n`
        + `  <td class="${labelClass}" style="width:12em;vertical-align:top;"><label>${esc(label)}${star}</label>${help}</td>\n`
        + `  <td class="form_in">${input}</td>\n`
        + `</tr>\n`;
}
