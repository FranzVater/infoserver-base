/**
 * @desc  Admin form for creating, editing, and deleting mailing list configurations in is_mailer.
 * @args  –
 * @example  #[MailingAdminForm]#
 */
import { query, queryOne } from '../lib/db.js';
import { sessionMemorySet } from '../lib/session.js';
import { t }                from '../lib/texts.js';

const esc  = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escA = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Parse "qtype id" or "*" into { area, id }
function parseArea(value) {
   const v = (value ?? '').trim();
   if (!v || v === '*') return { area: '*', id: '' };
   const sp = v.indexOf(' ');
   if (sp === -1) return { area: v, id: '' };
   return { area: v.slice(0, sp), id: v.slice(sp + 1) };
}

async function loadQueryTypes() {
   const rows = await query(`SELECT name FROM is_queries WHERE name LIKE 'mailto_%' ORDER BY name`);
   return rows.map(r => r.name.replace(/^mailto_/, ''));
}

function senderSelect(qtypes, selected, lang) {
   const allLabel = t('mailing_sender_all', lang, 'alle');
   const opts = [
      `<option value="*"${selected === '*' ? ' selected' : ''}>* (${esc(allLabel)})</option>`,
      ...qtypes.map(q =>
         `<option value="${escA(q)}"${selected === q ? ' selected' : ''}>${esc(q)}</option>`)
   ].join('');
   return `<select name="ml_sender_area">${opts}</select>`;
}

function receiverSelect(qtypes, selected, lang) {
   const opts = qtypes.map(q =>
      `<option value="${escA(q)}"${selected === q ? ' selected' : ''}>${esc(q)}</option>`
   ).join('');
   return `<select name="ml_receiver_area">${opts}</select>`;
}

function renderForm(ctx, data, lang, qtypes) {
   const title = data.name
      ? `${t('mailing_title_edit', lang, 'Liste ändern:')} ${esc(data.name)}`
      : t('mailing_title_new', lang, 'Neue Mailingliste');

   const { area: sArea, id: sId } = parseArea(data.sender);
   const { area: rArea, id: rId } = parseArea(data.receiver);
   const hint = t('mailing_id_hint', lang, 'ID: z.B. Gruppen-ID oder Bereich (ws1, ws2, …)');

   return `<h3>${title}</h3>
<form method="post" action="${escA(ctx.url.split('?')[0])}" accept-charset="UTF-8">
<input type="hidden" name="action"      value="save">
<input type="hidden" name="ml_origname" value="${escA(data.name ?? '')}">
<table class="formtable">
<tr><td>${t('mailing_field_name', lang, 'Name')}</td>
    <td><input type="text" name="ml_name" value="${escA(data.name ?? '')}" size="30" required></td></tr>
<tr><td>${t('mailing_field_descr', lang, 'Beschreibung')}</td>
    <td><input type="text" name="ml_cmt" value="${escA(data.cmt ?? '')}" size="50"></td></tr>
<tr><td>${t('mailing_field_sender', lang, 'Absender-Gruppe')}</td>
    <td>${senderSelect(qtypes, sArea, lang)}
        <input type="text" name="ml_sender_id" value="${escA(sId)}" size="20" placeholder="ID">
        <span class="hint">${hint}</span></td></tr>
<tr><td>${t('mailing_field_receiver', lang, 'Empfänger-Gruppe')}</td>
    <td>${receiverSelect(qtypes, rArea, lang)}
        <input type="text" name="ml_receiver_id" value="${escA(rId)}" size="20" placeholder="ID">
        <span class="hint">${hint}</span></td></tr>
<tr><td>${t('mailing_field_active', lang, 'Aktiv')}</td>
    <td><input type="checkbox" name="ml_active" value="1"${data.active ? ' checked' : ''}></td></tr>
<tr><td></td>
    <td><input type="submit" value="${escA(t('mailing_but_save', lang, 'Speichern'))}">
        <a href="${escA(ctx.url.split('?')[0])}" class="btn">${t('mailing_but_cancel', lang, 'Abbrechen')}</a></td></tr>
</table>
</form>`;
}

export default async function MailingAdminForm(ctx) {
   const action = ctx.params?.action ?? '';
   const name   = ctx.params?.name   ?? '';
   const lang   = ctx.lang ?? 'de';
   const sid    = ctx.session?.sid;

   if (action === 'delete' && name) {
      await query('DELETE FROM is_mailer WHERE name = $1', [name]);
      if (sid) await sessionMemorySet(sid, 'Message', `"${name}" ${t('mailing_deleted', lang, 'Liste gelöscht.')}`);
      ctx.redirect = ctx.url;
      return '';
   }

   if (action === 'save') {
      const newName      = String(ctx.params?.ml_name          ?? '').trim();
      const cmt          = String(ctx.params?.ml_cmt             ?? '');
      const senderArea   = String(ctx.params?.ml_sender_area     ?? '');
      const senderId     = String(ctx.params?.ml_sender_id      ?? '').trim();
      const receiverArea = String(ctx.params?.ml_receiver_area   ?? '');
      const receiverId   = String(ctx.params?.ml_receiver_id    ?? '').trim();
      const active       = ctx.params?.ml_active === '1';
      const origName     = String(ctx.params?.ml_origname        ?? '');

      if (!newName) {
         const qtypes = await loadQueryTypes();
         return `<div class="error">${t('mailing_name_required', lang, 'Name ist erforderlich.')}</div>`
              + renderForm(ctx, {}, lang, qtypes);
      }

      const sender   = senderArea === '*'
         ? '*'
         : [senderArea, senderId].filter(Boolean).join(' ');
      const receiver = [receiverArea, receiverId].filter(Boolean).join(' ');

      if (origName && origName !== newName) {
         await query('DELETE FROM is_mailer WHERE name = $1', [origName]);
      }
      await query(
         `INSERT INTO is_mailer (name, cmt, sender, receiver, active)
          VALUES ($1, $2, $3, $4, $5)
          ON CONFLICT (name) DO UPDATE SET cmt=$2, sender=$3, receiver=$4, active=$5`,
         [newName, cmt, sender, receiver, active]);
      if (sid) await sessionMemorySet(sid, 'Message', `"${newName}" ${t('mailing_saved', lang, 'Liste gespeichert.')}`);
      ctx.redirect = ctx.url.split('?')[0];
      return '';
   }

   let data = {};
   if (action === 'edit' && name) {
      data = await queryOne('SELECT * FROM is_mailer WHERE name = $1', [name]) ?? {};
   }

   const qtypes = await loadQueryTypes();
   return renderForm(ctx, data, lang, qtypes);
}
