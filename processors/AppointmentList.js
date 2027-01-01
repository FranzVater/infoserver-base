/**
 * @desc  Renders a filterable list of appointments with iCal download buttons.
 * @args  [-group <int>  Filter by audience group ID.]  [-kind <string>  Filter by appointment kind.]  [-limit <int>  Max rows (default 200).]
 * @example  #[AppointmentList -group $(groups) -limit 50]#
 */
import { query }      from '../lib/db.js';
import { parseArgs }  from '../lib/parseArgs.js';
import { esc }        from '../lib/formHelper.js';
import { t }          from '../lib/texts.js';
import { config }     from '../lib/config.js';

// Format appt_dt for display (Europe/Berlin)
function fmtDt(dt) {
   if (!dt) return '—';
   const d = new Date(dt);
   // Detect date-only (stored as 00:00:00 UTC)
   const isDateOnly = d.getUTCHours() === 0 && d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0;
   if (isDateOnly) {
      return d.toLocaleDateString('de-DE', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'UTC' });
   }
   return d.toLocaleString('de-DE', {
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin',
   });
}

function icalEsc(s) {
   return String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}

function makeIcal(row) {
   const d = new Date(row.appt_dt);
   const isDateOnly = d.getUTCHours() === 0 && d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0;
   const dtLine = isDateOnly
      ? `DTSTART;VALUE=DATE:${d.toISOString().slice(0, 10).replace(/-/g, '')}`
      : `DTSTART:${d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')}`;
   const now = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

   const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      `PRODID:-//${config.thisDomain}//Infoserver//DE`,
      'CALSCALE:GREGORIAN',
      'BEGIN:VEVENT',
      `UID:${row.id}@${config.thisDomain}`,
      `DTSTAMP:${now}`,
      dtLine,
      `SUMMARY:${icalEsc(row.title)}`,
   ];
   if (row.relation)        lines.push(`CATEGORIES:${icalEsc(row.relation)}`);
   if (row.container_title) lines.push(`DESCRIPTION:${icalEsc(row.container_title)}`);
   lines.push('END:VEVENT', 'END:VCALENDAR');
   return lines.join('\r\n');
}

const CSS = `<style>
.appt-list-table { width:100%; border-collapse:collapse; }
.appt-list-table th {
  text-align:left; padding:6px 10px; border-bottom:2px solid var(--border,#ddd);
  font-size:0.8em; text-transform:uppercase; letter-spacing:.06em;
  color:var(--text-3,#888); font-family:var(--code-font-family,monospace); white-space:nowrap; }
.appt-list-table td { padding:7px 10px; border-bottom:1px solid var(--border,#eee); vertical-align:top; }
.appt-list-table tr:hover td { background:var(--bg,#f8f8f8); }
.appt-dt { font-family:var(--code-font-family,monospace); white-space:nowrap; }
.appt-dt-past { color:var(--text-3,#aaa); }
.appt-rel { font-size:0.85em; color:var(--text-3,#888); }
.appt-ctx a { color:var(--accent-l,#2e7d56); text-decoration:none; }
.appt-ctx a:hover { text-decoration:underline; }
.appt-ical {
  font-size:0.85em; cursor:pointer; color:var(--accent,#1a3a2e);
  border:1px solid var(--border,#ccc); border-radius:3px; padding:2px 7px;
  background:none; white-space:nowrap; }
.appt-ical:hover { background:var(--accent-xl,#eef2ee); border-color:var(--accent-l,#2e7d56); }
.appt-empty { padding:24px; color:var(--text-3,#888); }
</style>\n`;

const CTX_URLS = {
   comlogs: (id, lang) => `/coop/works/${lang}/wikipage/portal.admin.comlogs/_wiki.html?id=${encodeURIComponent(id)}`,
   issues:  (id, lang) => `/coop/works/${lang}/wikipage/portal.issues/view.html?id=${encodeURIComponent(id)}`,
   minutes: (id, lang) => `/coop/works/${lang}/wikipage/portal.minutes/view.html?id=${encodeURIComponent(id)}`,
};
const CTX_LABELS = { comlogs: 'Comlog', issues: 'Issue', minutes: 'Protokoll' };

export default async function AppointmentList(ctx, argsStr) {
   const opts    = parseArgs(argsStr, ctx.params);
   const session = ctx.session;
   const lang    = ctx.lang ?? 'de';

   if (!session?.userid)
      return `<div class="info">${t('msg_please_login', lang)}</div>`;

   const gids = (session.groups ?? []).filter(g => /^\d+$/.test(g) && BigInt(g) > 0n);

   // Optional group filter — intersect with user's own groups
   const groupsParam = (opts.groups ?? ctx.params?.groups ?? '')
      .split(',').map(s => s.trim()).filter(s => /^\d+$/.test(s));
   const effectiveGids = groupsParam.length
      ? groupsParam.filter(g => gids.map(String).includes(String(g)))
      : gids;

   const past  = (opts.past  ?? ctx.params?.past  ?? '') === '1';
   const days  = Math.max(1, parseInt(opts.days ?? ctx.params?.days ?? '180', 10) || 180);
   let   limit = parseInt(opts.limit ?? ctx.params?.limit ?? '200', 10);
   if (isNaN(limit) || limit < 1 || limit > 1000) limit = 200;

   // Visible if owned by one of the groups, or arranged in a comlog with one of them
   const gidList    = effectiveGids.join(',');
   const whereOwner = effectiveGids.length
      ? `AND (a.owner IN (${gidList})
              OR (cl.subject_type IN ('usergroup','peergroup') AND cl.subject_id IN (${gidList})))`
      : '';
   // From the start of today (Berlin time), so appointments already running stay listed
   const wherePast  = past ? '' : `AND a.appt_dt >= date_trunc('day', NOW() AT TIME ZONE 'Europe/Berlin') AT TIME ZONE 'Europe/Berlin'`;

   const rows = await query(`
      SELECT a.id, a.title, a.relation, a.appt_dt, a.owner,
             n.nickname AS owner_name,
             cr.container_type, cr.container_id,
             COALESCE(i.title, m.title,
                CASE cl.subject_type
                   WHEN 'person'    THEN (SELECT displayname FROM is_persons    WHERE pid  = cl.subject_id)
                   WHEN 'ou'        THEN (SELECT name        FROM is_ou         WHERE ouid = cl.subject_id)
                   WHEN 'usergroup' THEN (SELECT nickname    FROM is_usergroups WHERE ugid = cl.subject_id)
                   WHEN 'peergroup' THEN (SELECT nickname    FROM is_peergroups WHERE pgid = cl.subject_id)
                   ELSE NULL
                END) AS container_title
      FROM   is_appointments a
      LEFT JOIN is_allnames   n  ON n.id = a.owner
      LEFT JOIN is_chunk_refs cr ON cr.chunk_id = a.chunk_id
      LEFT JOIN is_issues  i     ON cr.container_type = 'issues'  AND i.id  = cr.container_id
      LEFT JOIN is_minutes m     ON cr.container_type = 'minutes' AND m.id  = cr.container_id
      LEFT JOIN is_comlogs cl    ON cr.container_type = 'comlogs' AND cl.id = cr.container_id
      WHERE  a.appt_dt IS NOT NULL
      ${wherePast}
      AND    a.appt_dt <= NOW() + INTERVAL '${days} days'
      ${whereOwner}
      ORDER  BY a.appt_dt ASC
      LIMIT  ${limit}
   `).catch(e => ({ error: e.message }));

   if (rows.error) return `<div class="error">${esc(rows.error)}</div>`;
   if (!rows.length)
      return CSS + `<div class="appt-empty">${t('appt_none', lang)}</div>`;

   const today = new Date().toISOString().slice(0, 10);

   let out = CSS;
   out += `<table class="appt-list-table"><thead><tr>`;
   out += `<th>${t('appt_col_datetime', lang)}</th><th>${t('ui_col_title', lang)}</th><th>${t('appt_col_kind', lang)}</th>`
        + `<th>${t('ui_col_group', lang)}</th><th>${t('appt_col_context', lang)}</th><th></th>`;
   out += `</tr></thead><tbody>\n`;

   const icalMap = {};

   for (const r of rows) {
      const dtStr  = r.appt_dt ? new Date(r.appt_dt).toISOString().slice(0, 10) : '';
      const isPast = dtStr && dtStr < today;

      const ct = r.container_type;
      const ctxHtml = (ct && CTX_URLS[ct])
         ? `<div class="appt-ctx"><a href="${CTX_URLS[ct](r.container_id, lang)}">${esc(CTX_LABELS[ct])}: ${esc(r.container_title || r.container_id)}</a></div>`
         : '';

      icalMap[r.id] = makeIcal(r);

      out += `<tr>`;
      out += `<td class="appt-dt${isPast ? ' appt-dt-past' : ''}">${esc(fmtDt(r.appt_dt))}</td>`;
      out += `<td>${esc(r.title)}</td>`;
      out += `<td class="appt-rel">${esc(r.relation ?? '')}</td>`;
      out += `<td class="text-muted">${esc(r.owner_name ?? '')}</td>`;
      out += `<td>${ctxHtml}</td>`;
      out += `<td><button class="appt-ical" data-id="${esc(r.id)}" title="Als .ics herunterladen">&#x1F4C5; iCal</button></td>`;
      out += `</tr>\n`;
   }

   out += `</tbody></table>\n`;

   // iCal blob-download handler — data embedded inline, no extra request needed
   out += `<script>
(function(){
  var D=${JSON.stringify(icalMap)};
  document.querySelectorAll('.appt-ical').forEach(function(btn){
    btn.addEventListener('click',function(){
      var ics=D[btn.dataset.id];
      if(!ics)return;
      var blob=new Blob([ics],{type:'text/calendar;charset=utf-8'});
      var a=document.createElement('a');
      a.href=URL.createObjectURL(blob);
      a.download='termin-'+btn.dataset.id.slice(0,8)+'.ics';
      document.body.appendChild(a); a.click();
      setTimeout(function(){ document.body.removeChild(a); URL.revokeObjectURL(a.href); },100);
    });
  });
})();
</script>\n`;

   return out;
}
