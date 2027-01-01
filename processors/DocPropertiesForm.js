/**
 * @desc  Properties of a page (title, keywords, read, write and upload rights, page layout) for its owner. Path, owner and doctype stay with the administration (DocAdminForm).
 * @args  –  (URL parameters: uuid, backto)
 * @example  #[DocPropertiesForm]#
 */
import { query, queryOne }        from '../lib/db.js';
import { checkAccess }            from '../lib/session.js';
import { esc }                    from '../lib/formHelper.js';
import { t }                      from '../lib/texts.js';
import { allowedGroups, OWNER_BIT } from '../lib/docRights.js';

const FIELDS = [['audience', 'docadmin_f_audience'], ['contribute', 'docadmin_f_contribute'], ['upload', 'docprops_upload']];
const SYSTEM = { 1: 'doctype_sys_public', 2: 'doctype_sys_users', 3: 'doctype_sys_users_guests' };
const box = (cls, text) => `<div class="${cls}">${text}</div>\n`;

export default async function DocPropertiesForm(ctx) {
   const lang    = ctx.lang ?? 'de';
   const p       = ctx.params ?? {};
   const session = ctx.session;
   if (!session?.userid) return '';

   const doc = await queryOne(
      'SELECT path, title, keywords, doctype, audience, contribute, upload, skin, pagetemplate FROM is_docs WHERE uuid = $1',
      [String(p.uuid ?? '')]);
   // bei jedem Aufruf prüfen: nur wer die Seite besitzt
   const access = doc ? await checkAccess(doc.path, session) : null;
   if (typeof access !== 'number' || !(access & OWNER_BIT)) return box('error', t('docprops_denied', lang));

   const dt     = await queryOne('SELECT skins FROM is_doctypes WHERE doctype = $1', [doc.doctype]);
   const ids    = String(dt?.skins ?? '').split(',').map(s => s.trim()).filter(Boolean);
   const skins  = (await query('SELECT id::text AS id, skin, pagetemplate, cmt_skin, cmt_pagetemplate FROM is_skins ORDER BY cmt_skin, cmt_pagetemplate'))
      .filter(r => !ids.length || ids.includes(r.id));
   const layout = doc.skin && doc.pagetemplate ? `${doc.skin}#${doc.pagetemplate}` : '';

   let note = '';
   const values = { title: doc.title ?? '', keywords: doc.keywords ?? '', layout };
   for (const [f] of FIELDS) values[f] = doc[f] == null || String(doc[f]) === '0' ? '' : String(doc[f]);

   if (ctx.method === 'POST' && p.action === 'saveProps') {
      const next = {
         title:    String(p.f_title ?? '').trim(),
         keywords: String(p.f_keywords ?? '').trim(),
         layout:   String(p.f_layout ?? ''),
      };
      for (const [f] of FIELDS) next[f] = String(p[`f_${f}`] ?? '');
      const layouts = [layout, ...skins.map(r => `${r.skin}#${r.pagetemplate}`)];
      const ok = layouts.includes(next.layout)
              && FIELDS.every(([f]) => allowedGroups(f, session, doc[f]).includes(next[f]));
      if (!next.title)  note = box('error', t('docadmin_title_required', lang));
      else if (!ok)     note = box('error', t('docprops_denied', lang));
      else {
         const [skin, pagetemplate] = next.layout === layout ? [doc.skin, doc.pagetemplate] : next.layout.split('#');
         await query(
            `UPDATE is_docs SET title = $1, keywords = $2, audience = NULLIF($3,'')::bigint,
                    contribute = NULLIF($4,'')::bigint, upload = NULLIF($5,'')::bigint,
                    skin = $6, pagetemplate = $7 WHERE uuid = $8`,
            [next.title, next.keywords, next.audience, next.contribute, next.upload, skin, pagetemplate, p.uuid]);
         const back = String(p.backto ?? '');
         if (/^\/coop\/[^\\\s]*$/.test(back)) { ctx.redirect = back; return ''; }
         Object.assign(values, next);
         note = box('info', t('docprops_saved', lang));
      }
      if (note.includes('class="error"')) Object.assign(values, { title: next.title, keywords: next.keywords });
   }

   const names = new Map((await query('SELECT id::text AS id, nickname FROM is_allnames')).map(r => [r.id, r.nickname]));
   const label = id => id === '' ? t('doctype_opt_none', lang) : SYSTEM[id] ? t(SYSTEM[id], lang) : names.get(id) ?? `ID ${id}`;
   const option = (value, text, selected) =>
      `<option value="${esc(value)}"${value === selected ? ' selected' : ''}>${esc(text)}</option>`;
   const row = (text, field) => `<tr><th>${text}</th><td>${field}</td></tr>\n`;
   const input = (name, value) => `<input type="text" name="${name}" value="${esc(value)}" size="50">`;

   let rows = row(t('docprops_title', lang), input('f_title', values.title))
            + row(t('docadmin_f_keywords', lang), input('f_keywords', values.keywords));
   for (const [f, symbol] of FIELDS)
      rows += row(t(symbol, lang), `<select name="f_${f}">`
         + allowedGroups(f, session, doc[f]).map(id => option(id, label(id), values[f])).join('') + '</select>');
   const layouts = skins.map(r => [`${r.skin}#${r.pagetemplate}`, `${r.cmt_skin} – ${r.cmt_pagetemplate}`]);
   if (!layouts.some(([v]) => v === layout)) layouts.unshift([layout, t('docadmin_opt_default', lang)]);
   rows += row(t('docadmin_skinpt', lang), '<select name="f_layout">'
      + layouts.map(([v, text]) => option(v, text, values.layout)).join('') + '</select>');

   return note + `<p>${esc(doc.path.split('/').slice(2).join('/'))}</p>
<form method="post" action="${esc(ctx.url ?? '')}" accept-charset="UTF-8">
<input type="hidden" name="action" value="saveProps">
<input type="hidden" name="uuid" value="${esc(p.uuid)}">
<input type="hidden" name="backto" value="${esc(p.backto ?? '')}">
<table class="table_fine">
${rows}</table>
<p class="info">${t('docprops_hint', lang)}</p>
<p><button type="submit" class="action_button">${t('mail_save', lang)}</button></p>
</form>`;
}
