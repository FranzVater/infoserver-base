/**
 * @desc  Renders an admin table of currently active user sessions with login time and last-seen info.
 * @args  –
 * @example  #[SessionList]#
 */
import { query }  from '../lib/db.js';
import { esc }    from '../lib/formHelper.js';

const SESSION_TTL = 86400; // must match session.js

function fmtTime(unixSec) {
   if (!unixSec) return '—';
   const d = new Date(unixSec * 1000);
   const pad = n => String(n).padStart(2, '0');
   return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())} `
        + `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function timeAgo(unixSec) {
   const diff = Math.floor(Date.now() / 1000) - unixSec;
   if (diff <    60) return 'gerade eben';
   if (diff <  3600) return `vor ${Math.floor(diff / 60)} Min.`;
   if (diff < 86400) return `vor ${Math.floor(diff / 3600)} Std.`;
   return `vor ${Math.floor(diff / 86400)} Tag(en)`;
}

export default async function SessionList(ctx, argsStr) {
   const now    = Math.floor(Date.now() / 1000);
   const curSid = ctx.sid ?? '';

   const rows = await query(`
      SELECT sid, userid, fullname, nickname, lang, expires_at
      FROM   is_sessions
      WHERE  expires_at > $1
      ORDER  BY expires_at DESC
   `, [now]);

   if (!rows?.length) {
      return `<p><em>Keine aktiven Sitzungen.</em></p>`;
   }

   let out = `<table class="list_table" style="width:100%;">
<thead>
  <tr>
    <th>Name</th>
    <th>Sprache</th>
    <th style="text-align:right;">Letzte Aktivität</th>
    <th style="text-align:right;">Läuft ab</th>
    <th style="text-align:right;">Session-ID</th>
  </tr>
</thead>
<tbody>`;

   for (const r of rows) {
      const lastActive = r.expires_at ? r.expires_at - SESSION_TTL : null;
      const isCurrent  = r.sid === curSid;
      const rowStyle   = isCurrent ? ' style="background:#e8f0fe;font-weight:bold;"' : '';
      const name       = esc(r.fullname || r.nickname || `User ${r.userid}`);
      const sidShort   = esc(r.sid?.slice(0, 8) ?? '?');

      out += `<tr${rowStyle}>
  <td>${name}${isCurrent ? ' <em style="font-weight:normal;color:#666;">(diese Sitzung)</em>' : ''}</td>
  <td>${esc(r.lang ?? '—')}</td>
  <td style="text-align:right;" title="${fmtTime(lastActive)}">${timeAgo(lastActive)}</td>
  <td style="text-align:right;">${fmtTime(r.expires_at)}</td>
  <td style="text-align:right;font-family:monospace;color:#888;">${sidShort}…</td>
</tr>`;
   }

   out += `</tbody>
<tfoot>
  <tr><td colspan="5" style="padding-top:0.4em;color:#666;">${rows.length} aktive Sitzung${rows.length !== 1 ? 'en' : ''}</td></tr>
</tfoot>
</table>`;

   return out;
}
