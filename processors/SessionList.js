/**
 * @desc  Renders an admin table of currently active user sessions with login time and last-seen info.
 * @args  –
 * @example  #[SessionList]#
 */
import { query }  from '../lib/db.js';
import { esc }    from '../lib/formHelper.js';
import { t, tf }               from '../lib/texts.js';

const SESSION_TTL = 86400; // must match session.js

function fmtTime(unixSec) {
   if (!unixSec) return '—';
   const d = new Date(unixSec * 1000);
   const pad = n => String(n).padStart(2, '0');
   return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())} `
        + `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function timeAgo(unixSec, lang) {
   const diff = Math.floor(Date.now() / 1000) - unixSec;
   if (diff <    60) return t('session_ago_now', lang);
   if (diff <  3600) return tf('session_ago_min', lang, { n: Math.floor(diff / 60) });
   if (diff < 86400) return tf('session_ago_hours', lang, { n: Math.floor(diff / 3600) });
   return tf('session_ago_days', lang, { n: Math.floor(diff / 86400) });
}

export default async function SessionList(ctx, argsStr) {
   const now    = Math.floor(Date.now() / 1000);
   const curSid = ctx.sid ?? '';
   const lang   = ctx.lang ?? 'de';

   const rows = await query(`
      SELECT sid, userid, fullname, nickname, lang, expires_at
      FROM   is_sessions
      WHERE  expires_at > $1
      ORDER  BY expires_at DESC
   `, [now]);

   if (!rows?.length) {
      return `<p><em>${t('session_none', lang)}</em></p>`;
   }

   let out = `<table class="list_table" style="width:100%;">
<thead>
  <tr>
    <th>${t('ui_col_name', lang)}</th>
    <th>${t('ui_col_language', lang)}</th>
    <th style="text-align:right;">${t('session_col_last_active', lang)}</th>
    <th style="text-align:right;">${t('session_col_expires', lang)}</th>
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
  <td>${name}${isCurrent ? ` <em style="font-weight:normal;color:#666;">(${t('session_current', lang)})</em>` : ''}</td>
  <td>${esc(r.lang ?? '—')}</td>
  <td style="text-align:right;" title="${fmtTime(lastActive)}">${timeAgo(lastActive, lang)}</td>
  <td style="text-align:right;">${fmtTime(r.expires_at)}</td>
  <td style="text-align:right;font-family:monospace;color:#888;">${sidShort}…</td>
</tr>`;
   }

   out += `</tbody>
<tfoot>
  <tr><td colspan="5" style="padding-top:0.4em;color:#666;">${tf(rows.length === 1 ? 'session_count_one' : 'session_count', lang, { n: rows.length })}</td></tr>
</tfoot>
</table>`;

   return out;
}
