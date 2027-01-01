/**
 * @desc  Shows the state of the daily backup of this instance (status file written by infoserver-backup); display only. Requires the privilege server_admin.
 * @args  –
 * @example  #[BackupStatus]#
 */
import { readFileSync } from 'fs';
import path             from 'path';
import { config }       from '../lib/config.js';
import { esc }          from '../lib/formHelper.js';
import { t, tf }        from '../lib/texts.js';

const STATUS_FILE = process.env.BACKUP_STATUS_FILE ?? '/var/lib/infoserver/backup-status.json';
const MAX_AGE_H   = 36;   // täglicher Lauf plus Spielraum

// Textsymbole der Warnungen zu einem Status
export function backupWarnings(s, now = Date.now()) {
   const out = [];
   const last = s.backups?.[0];
   if (!s.ok) out.push('backup_warn_failed');
   if (!last || now - Date.parse(last.time) > MAX_AGE_H * 3600e3) out.push('backup_warn_old');
   if (s.remote === 'none')   out.push('backup_warn_local');
   if (s.remote === 'failed') out.push('backup_warn_remote');
   return out;
}

export default async function BackupStatus(ctx) {
   if (!ctx.session?.privileges?.includes('server_admin')) return '';
   const lang = ctx.lang ?? 'de';
   let status = null;
   try { status = JSON.parse(readFileSync(STATUS_FILE, 'utf8')); } catch { /* nicht eingerichtet */ }
   if (!status || path.resolve(status.instance ?? '') !== path.resolve(config.instanceDir))
      return `<div class="info">${t('backup_none', lang)}</div>`;

   const date = iso => new Date(iso).toLocaleString(lang === 'de' ? 'de-DE' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' });
   const size = n => n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${(n / 1e6).toFixed(1)} MB`;

   let out = backupWarnings(status).map(s => `<div class="warn">${t(s, lang)}</div>\n`).join('');
   out += `<p>${tf('backup_intro', lang, { time: esc(date(status.time)), days: esc(status.keepDays) })}</p>\n`
        + `<table class="table_fine">\n<tr><th>${t('backup_col_time', lang)}</th><th>${t('backup_col_size', lang)}</th></tr>\n`;
   for (const b of status.backups ?? [])
      out += `<tr><td>${esc(date(b.time))}</td><td style="text-align:right">${size(b.bytes)}</td></tr>\n`;
   return out + `</table>\n<p>${t('backup_howto', lang)}</p>`;
}
