/**
 * @desc  Renders a paginated audit journal from is_journal filtered by ref type, reference, and date range.
 * @args  [-reftype <string>  Reference type (usergroup|beleg|ou|person|user|page).]  [-reference <string>  Reference ID.]  [-limit <int>  Max rows (default 200).]  [-days <int>  Limit to last N days.]
 * @example  #[Journal -reftype usergroup -reference $(groups) -limit 100]#
 */
import { parseArgs }  from '../lib/parseArgs.js';
import { query }      from '../lib/db.js';
import { esc }        from '../lib/formHelper.js';
import { t }          from '../lib/texts.js';

const REFTYPE_LABEL = {
   usergroup: 'Gruppe',
   beleg:     'Beleg',
   ou:        'Org.-Einheit',
   person:    'Person',
   user:      'Benutzer',
   page:      'Seite',
};

export default async function Journal(ctx, argsStr) {
   const urlP = ctx.params ?? {};
   const lang = ctx.lang ?? 'de';
   const opts = { reftype: '', reference: '', limit: '200', sort: 'date', order: 'DESC', days: '' };
   Object.assign(opts, parseArgs(argsStr, urlP));

   // Filter-Formular-Werte aus URL-Params (GET-Filter überschreiben Prozessor-Defaults)
   const filterReftype   = urlP.jf_reftype   ?? opts.reftype;
   const filterReference = urlP.jf_reference ?? opts.reference;
   const filterUser      = urlP.jf_user      ?? '';
   const filterDays      = urlP.jf_days      ?? opts.days;
   const filterOrder     = urlP.jf_order     ?? opts.order;
   const limit           = Math.min(parseInt(urlP.jf_limit ?? opts.limit, 10) || 200, 1000);

   // SQL zusammenbauen
   const conditions = [];
   const params     = [];

   if (filterReftype) {
      params.push(filterReftype);
      conditions.push(`j.reftype = $${params.length}`);
   }
   if (filterReference) {
      params.push(`%${filterReference}%`);
      conditions.push(`j.reference ILIKE $${params.length}`);
   }
   if (filterUser) {
      params.push(`%${filterUser}%`);
      conditions.push(`(p.firstname ILIKE $${params.length} OR p.name ILIKE $${params.length})`);
   }
   if (filterDays && parseInt(filterDays, 10) > 0) {
      params.push(parseInt(filterDays, 10));
      conditions.push(`j.event_at >= now() - ($${params.length} || ' days')::interval`);
   }

   const where  = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
   const order  = filterOrder === 'ASC' ? 'ASC' : 'DESC';
   params.push(limit);

   const rows = await query(
      `SELECT j.id, j.event_at, j.reftype, j.reference, j.eventtype, j.app_id,
              j.user_id, j.msg, j.changes, j.signed,
              p.firstname, p.name
         FROM is_journal j
         LEFT JOIN is_persons p ON p.pid = j.user_id
         ${where}
         ORDER BY j.event_at ${order}
         LIMIT $${params.length}`,
      params
   );

   // Distinct reftypes für Filter-Dropdown
   const reftypeRows = await query('SELECT DISTINCT reftype FROM is_journal WHERE reftype IS NOT NULL ORDER BY reftype');

   const pageUrl = ctx.url ?? '';

   // Filter-Formular
   let out = `<form method="get" action="${esc(pageUrl)}" class="form_filter">\n`
           + `<table class="table_fine" style="margin-bottom:8px">\n`
           + `<tr>\n`
           + `  <td><label>${t('journal_label_type', lang, 'Typ')}</label></td>\n`
           + `  <td><select name="jf_reftype">\n`
           + `    <option value="">${t('journal_all', lang, '-- alle --')}</option>\n`;
   for (const r of reftypeRows) {
      const sel = r.reftype === filterReftype ? ' selected' : '';
      const lbl = REFTYPE_LABEL[r.reftype] ?? r.reftype;
      out += `    <option value="${esc(r.reftype)}"${sel}>${esc(lbl)}</option>\n`;
   }
   out += `  </select></td>\n`
        + `  <td><label>${t('journal_label_ref', lang, 'Referenz')}</label></td>\n`
        + `  <td><input type="text" name="jf_reference" value="${esc(filterReference)}" size="20"></td>\n`
        + `  <td><label>${t('journal_label_person', lang, 'Person')}</label></td>\n`
        + `  <td><input type="text" name="jf_user" value="${esc(filterUser)}" size="15"></td>\n`
        + `  <td><label>${t('journal_label_days', lang, 'Tage')}</label></td>\n`
        + `  <td><input type="number" name="jf_days" value="${esc(filterDays)}" size="4" min="1" max="3650"></td>\n`
        + `  <td><label>${t('journal_label_max', lang, 'Max.')}</label></td>\n`
        + `  <td><input type="number" name="jf_limit" value="${limit}" size="5" min="1" max="1000"></td>\n`
        + `  <td><select name="jf_order">\n`
        + `    <option value="DESC"${order === 'DESC' ? ' selected' : ''}>${t('journal_newest_first', lang, 'neueste zuerst')}</option>\n`
        + `    <option value="ASC"${order === 'ASC'  ? ' selected' : ''}>${t('journal_oldest_first', lang, 'älteste zuerst')}</option>\n`
        + `  </select></td>\n`
        + `  <td><input type="submit" value="${esc(t('journal_filter', lang, 'Filter'))}"></td>\n`
        + `</tr>\n</table>\n</form>\n`;

   // Ergebnistabelle
   out += `<p>${rows.length} ${t('journal_entries', lang, 'Einträge')}</p>\n`
        + `<table class="table_fine">\n`
        + `<tr><th>${t('journal_col_date', lang, 'Datum')}</th><th>${t('journal_col_type', lang, 'Typ')}</th>`
        + `<th>${t('journal_col_event', lang, 'Ereignis')}</th><th>${t('journal_col_ref', lang, 'Referenz')}</th>`
        + `<th>${t('journal_col_person', lang, 'Person')}</th><th>${t('journal_col_sender', lang, 'Sender')}</th>`
        + `<th>${t('journal_col_msg', lang, 'Meldung')}</th><th>${t('journal_col_changes', lang, 'Änderungen')}</th><th>✓</th></tr>\n`;

   for (const r of rows) {
      const dt      = new Date(r.event_at);
      const dateStr = `${String(dt.getDate()).padStart(2,'0')}.${String(dt.getMonth()+1).padStart(2,'0')}.${dt.getFullYear()} `
                    + `${String(dt.getHours()).padStart(2,'0')}:${String(dt.getMinutes()).padStart(2,'0')}`;
      const person  = r.firstname ? `${esc(r.firstname)} ${esc(r.name)}` : `#${r.user_id ?? '?'}`;
      const reftype = REFTYPE_LABEL[r.reftype] ?? esc(r.reftype ?? '');
      const changes = r.changes
         ? `<pre style="margin:0;white-space:pre-wrap;font-size:0.8em">${esc(r.changes)}</pre>`
         : '';
      const signed  = r.signed ? '✓' : '';

      out += `<tr>`
           + `<td style="white-space:nowrap">${dateStr}</td>`
           + `<td>${reftype}</td>`
           + `<td>${esc(r.eventtype ?? '')}</td>`
           + `<td style="font-size:0.85em">${esc(r.reference ?? '')}</td>`
           + `<td>${person}</td>`
           + `<td>${esc(r.app_id ?? '')}</td>`
           + `<td>${esc(r.msg ?? '')}</td>`
           + `<td>${changes}</td>`
           + `<td>${signed}</td>`
           + `</tr>\n`;
   }

   out += `</table>\n`;
   return out;
}
