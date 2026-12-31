/**
 * @desc  CRUD form for organisational units (is_ou). Requires privilege edit_ou_total to save changes.
 *        action=view shows the record read-only (with a link to the form for editors).
 * @args  [-oukind <string>  Pre-selected OU kind for new records.]
 * @example  #[StammdatenLieferant -oukind lieferant]#
 */
import { parseArgs }  from '../lib/parseArgs.js';
import { query, queryOne } from '../lib/db.js';
import { esc }        from '../lib/formHelper.js';
import { randomUUID } from 'node:crypto';

const DB_COLS = [
   'uuid','oukind','name','name2','nickname','descr',
   'street','zipcode','city','country','parentunit','postbox','contact',
   'phone1','mobile1','fax1','email1','www','note',
   'phone2','mobile2','email2','bank','iban','bic','ustid','steuernr',
];

// symbol: technischer, eindeutiger Schlüssel (wie bestehende Einträge: "stadt_darmstadt"),
// beim Anlegen aus dem Kürzel abgeleitet und danach nicht mehr geändert
async function uniqueSymbol(text) {
   const base = String(text).toLowerCase()
      .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
      .replace(/\s+/g, '_').replace(/[^a-z0-9_.-]/g, '').replace(/_+/g, '_').replace(/^_|_$/g, '')
      .slice(0, 90) || 'ou';
   for (let i = 1; ; i++) {
      const sym = i === 1 ? base : `${base}_${i}`;
      if (!await queryOne(`SELECT 1 FROM is_ou WHERE symbol=$1`, [sym])) return sym;
   }
}

export default async function StammdatenLieferant(ctx, argsStr) {
   const urlP   = ctx.params ?? {};
   const opts   = { oukind: '' };
   Object.assign(opts, parseArgs(argsStr, urlP));
   // view/edit come from the URL; create/update only from a POSTed form
   const getAction = ['edit', 'view'].includes(urlP.action) ? urlP.action : '';
   const action    = ctx.body?.action ?? getAction;
   opts.oukind   ||= urlP.oukind ?? '';
   const privs  = ctx.session?.privileges ?? [];
   const canEdit = privs.includes('edit_ou_total');

   const [oukinds, countries, parents] = await Promise.all([
      query(`SELECT textvalue AS id FROM is_symbols WHERE realm='ou' AND symbol='kind' ORDER BY textvalue`),
      query(`SELECT id, nickname AS label FROM is_countries ORDER BY nickname`),
      query(`SELECT ouid AS id, name AS label FROM is_ou ORDER BY name`),
   ]);

   let fd = {};
   let isNew = true;
   let msg = '';

   if (action === 'edit' || action === 'view') {
      const uuid = urlP.uuid ?? '';
      const ouid = urlP.ouid ?? '';
      const row  = uuid
         ? await queryOne(`SELECT ${DB_COLS.join(',')},ouid FROM is_ou WHERE uuid=$1`, [uuid])
         : ouid
            ? await queryOne(`SELECT ${DB_COLS.join(',')},ouid FROM is_ou WHERE ouid=$1`, [ouid])
            : null;
      if (row) { fd = { ...row }; isNew = false; }

   } else if ((action === 'create' || action === 'update') && canEdit) {
      for (const col of DB_COLS) fd[col] = (urlP[col] ?? '').trim() || null;
      fd.uuid      = fd.uuid || randomUUID();
      fd.parentunit = fd.parentunit ? parseInt(fd.parentunit, 10) : null;
      // Kürzel = nickname (Anzeige in Listen, z.B. Lieferant in der Belegliste),
      // in is_ou Pflicht; leer gelassen gilt der Name
      fd.nickname ||= fd.name;

      if (!fd.name) {
         msg = '<div class="error">Name ist ein Pflichtfeld.</div>';
      } else if (action === 'create') {
         const exists = await queryOne(
            `SELECT ouid FROM is_ou WHERE name=$1 OR nickname=$2`,
            [fd.name, fd.nickname]
         );
         if (exists) {
            msg = '<div class="error">Ein Eintrag mit diesem Namen oder Kürzel existiert bereits.</div>';
         } else {
            await query(
               `INSERT INTO is_ou (${DB_COLS.join(',')},symbol)
                VALUES (${DB_COLS.map((_,i) => `$${i+1}`).join(',')},$${DB_COLS.length + 1})`,
               [...DB_COLS.map(c => fd[c] ?? null), await uniqueSymbol(fd.nickname)]
            );
            msg  = '<div class="success">Eintrag angelegt.</div>';
            fd   = { uuid: randomUUID(), oukind: opts.oukind };
            isNew = true;
         }
      } else {
         const ouid = urlP.ouid ?? '';
         await query(
            `UPDATE is_ou SET ${DB_COLS.filter(c => c !== 'uuid').map((c,i) => `${c}=$${i+1}`).join(',')}
              WHERE uuid=$${DB_COLS.length}`,
            [...DB_COLS.filter(c => c !== 'uuid').map(c => fd[c] ?? null), fd.uuid]
         );
         msg  = '<div class="success">Änderungen gespeichert.</div>';
         fd.ouid = ouid;
         isNew = false;
      }
   } else if (action !== 'edit' && action !== 'view') {
      fd = { uuid: randomUUID(), oukind: opts.oukind || '' };
   }

   if (action === 'view') {
      if (isNew) return '<div class="error">Eintrag nicht gefunden.</div>';
      return renderView(fd, countries, parents, canEdit, ctx.url ?? '');
   }
   return msg + renderForm(fd, isNew, oukinds, countries, parents, canEdit, ctx.url ?? '');
}

function renderForm(fd, isNew, oukinds, countries, parents, canEdit, url) {
   const nextAction = isNew ? 'create' : 'update';
   const v   = k  => esc(String(fd[k] ?? ''));
   const dis = canEdit ? '' : ' disabled';
   const ro  = canEdit ? '' : ' readonly';

   const selOpts = (list, val, firstOpt = '') =>
      (firstOpt ? `<option value="">${firstOpt}</option>` : '')
      + list.map(r => {
           const id  = r.id  ?? r.textvalue ?? '';
           const lbl = r.label ?? r.id ?? id;
           return `<option value="${esc(String(id))}"${String(id) === String(val ?? '') ? ' selected' : ''}>${esc(String(lbl))}</option>`;
        }).join('');

   const row  = (label, field) =>
      `<tr><td class="form_label">${label}</td>`
      + `<td><input type="text" name="${field}" value="${v(field)}" size="40"${ro}></td></tr>`;
   const ta   = (label, field) =>
      `<tr><td class="form_label" valign="top">${label}</td>`
      + `<td><textarea name="${field}" rows="3" cols="40"${ro}>${v(field)}</textarea></td></tr>`;
   const sel  = (label, field, list, firstOpt = '') =>
      `<tr><td class="form_label">${label}</td>`
      + `<td><select name="${field}"${dis}>${selOpts(list, fd[field], firstOpt)}</select></td></tr>`;

   return `<form action="${esc(url)}" method="post">
<input type="hidden" name="uuid"   value="${v('uuid')}">
<input type="hidden" name="ouid"   value="${esc(String(fd.ouid ?? ''))}">
<input type="hidden" name="action" value="${nextAction}">
<table border="0" cellspacing="4" cellpadding="0">
${sel('Art',            'oukind',    oukinds,  '-- bitte wählen --')}
${row('Name *',         'name')}
${row('Name 2',         'name2')}
${row('Kürzel',         'nickname')}
${ta( 'Notizen',        'descr')}
${row('Straße',         'street')}
${row('PLZ',            'zipcode')}
${row('Stadt',          'city')}
${sel('Land',           'country',   countries,'-- bitte wählen --')}
${row('Postfach',       'postbox')}
${row('Kontaktperson',  'contact')}
${row('Telefon 1',      'phone1')}
${row('Mobiltelefon 1', 'mobile1')}
${row('Fax',            'fax1')}
${row('eMail 1',        'email1')}
${row('Internet',       'www')}
${row('Telefon 2',      'phone2')}
${row('Mobiltelefon 2', 'mobile2')}
${row('eMail 2',        'email2')}
${sel('Teil von',       'parentunit',
      parents.map(p => ({ id: p.id, label: p.label })), '-- kein Teil --')}
${row('Bank',           'bank')}
${row('IBAN',           'iban')}
${row('BIC',            'bic')}
${row('UStID',          'ustid')}
${row('Steuernr.',      'steuernr')}
<tr><td></td><td>
  ${canEdit ? '<button type="submit" class="action_button">Eingaben speichern</button>' : ''}
</td></tr>
</table></form>`;
}

const VIEW_FIELDS = [
   ['Art', 'oukind'], ['Name', 'name'], ['Name 2', 'name2'], ['Kürzel', 'nickname'], ['Notizen', 'descr'],
   ['Straße', 'street'], ['PLZ', 'zipcode'], ['Stadt', 'city'], ['Land', 'country'], ['Postfach', 'postbox'],
   ['Kontaktperson', 'contact'], ['Telefon 1', 'phone1'], ['Mobiltelefon 1', 'mobile1'], ['Fax', 'fax1'],
   ['eMail 1', 'email1'], ['Internet', 'www'], ['Telefon 2', 'phone2'], ['Mobiltelefon 2', 'mobile2'],
   ['eMail 2', 'email2'], ['Teil von', 'parentunit'], ['Bank', 'bank'], ['IBAN', 'iban'], ['BIC', 'bic'],
   ['UStID', 'ustid'], ['Steuernr.', 'steuernr'],
];

// read-only detail view; empty fields are left out, mail and web addresses are links
function renderView(fd, countries, parents, canEdit, url) {
   const label = (list, id) => list.find(r => String(r.id) === String(id))?.label ?? id;
   const cell  = (field, val) => {
      const s = String(val);
      if (field.startsWith('email')) return `<a href="mailto:${esc(s)}">${esc(s)}</a>`;
      if (field === 'www') {
         const href = /^https?:\/\//i.test(s) ? s : `https://${s}`;
         return `<a href="${esc(href)}" target="_blank" rel="noopener">${esc(s)}</a>`;
      }
      if (field === 'descr') return esc(s).replace(/\n/g, '<br>');
      return esc(s);
   };
   let out = '<table class="table_fine">\n';
   for (const [lbl, field] of VIEW_FIELDS) {
      let val = fd[field];
      if (val == null || val === '') continue;
      if (field === 'country')    val = label(countries, val);
      if (field === 'parentunit') val = label(parents, val);
      out += `<tr><td class="form_label">${esc(lbl)}</td><td>${cell(field, val)}</td></tr>\n`;
   }
   out += '</table>\n';
   if (canEdit) {
      const base = url.split('?')[0];
      out += `<p><a class="action_button" href="${esc(`${base}?uuid=${encodeURIComponent(fd.uuid ?? '')}&action=edit`)}">bearbeiten</a></p>\n`;
   }
   return out;
}
