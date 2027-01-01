/**
 * @desc  Parses a local ICS file and renders upcoming calendar events as an HTML list.
 * @args  -file <string>  Path to the ICS file (relative to workbase).  [-limit <int>  Max events to show.]
 * @example  #[RemoteCalendar -file kalender.ics -limit 10]#
 */
import { readFileSync } from 'node:fs';
import { join }         from 'node:path';
import { parseArgs }    from '../lib/parseArgs.js';
import { config }       from '../lib/config.js';
import { t, tf }               from '../lib/texts.js';

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// ── ICS parser (RFC 5545) ─────────────────────────────────────────────────────
function parseICS(text) {
   // Unfold continuation lines
   const unfolded = text.replace(/\r\n[ \t]/g, '').replace(/\r/g, '').replace(/\n[ \t]/g, '');
   const events   = [];
   let inEvent    = false;
   let props      = {};

   for (const line of unfolded.split('\n')) {
      if (line === 'BEGIN:VEVENT')     { inEvent = true; props = {}; continue; }
      if (line === 'END:VEVENT')       { if (inEvent) events.push(props); inEvent = false; continue; }
      if (!inEvent || !line.includes(':')) continue;

      const colon   = line.indexOf(':');
      const fullKey = line.slice(0, colon);
      const value   = line.slice(colon + 1)
         .replace(/\\n/g, '\n').replace(/\\,/g, ',')
         .replace(/\\;/g, ';').replace(/\\\\/g, '\\');
      const prop    = fullKey.split(';')[0].toUpperCase();
      props[prop]   = value;
      props['_raw_' + prop] = fullKey;
   }
   return events;
}

function icsDate(raw) {
   if (!raw) return null;
   const m = raw.match(/^(\d{4})(\d{2})(\d{2})/);
   return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

function icsTime(raw) {
   if (!raw) return null;
   const m = raw.match(/T(\d{2})(\d{2})/);
   return m ? `${m[1]}:${m[2]}` : null;
}

function formatDate(isoDate) {
   if (!isoDate) return '';
   const [y, mo, d] = isoDate.split('-');
   return `${d}.${mo}.${y}`;
}

// ── Processor ─────────────────────────────────────────────────────────────────
export default async function RemoteCalendar(ctx, argsStr) {
   const opts = parseArgs(argsStr, ctx.params);
   const id   = opts['-id'] || opts.id || '';
   if (!id) return `<div class="warn">RemoteCalendar: ${t('remotecal_no_id', ctx.lang ?? 'de')}</div>`;

   const max  = parseInt(opts['-max']  ?? '50', 10);
   const days = parseInt(opts['-days'] ?? '90', 10);
   const past = (opts['-past'] ?? '0') === '1';
   const lang = ctx.lang ?? 'de';

   const icsPath = join(config.workbase, lang, 'calendars', `${id}.ics`);
   let icsText;
   try {
      icsText = readFileSync(icsPath, 'utf8');
   } catch {
      return `<div class="warn">${t('remotecal_not_found', lang)}: ${esc(id)}</div>`;
   }

   const events  = parseICS(icsText);
   const today   = new Date(); today.setHours(0, 0, 0, 0);
   const todayS  = today.toISOString().slice(0, 10);
   const cutoff  = new Date(today.getTime() + days * 86_400_000);
   const cutoffS = cutoff.toISOString().slice(0, 10);

   const filtered = events
      .map(e => ({ ...e, _date: icsDate(e.DTSTART) }))
      .filter(e => {
         if (!e._date) return false;
         if (!past && e._date < todayS)  return false;
         if (e._date > cutoffS)           return false;
         return true;
      })
      .sort((a, b) => a._date.localeCompare(b._date))
      .slice(0, max);

   if (!filtered.length) {
      return `<p class="muted">${tf('remotecal_none', lang, { days })}</p>`;
   }

   const rows = filtered.map(e => {
      const time    = icsTime(e.DTSTART);
      const endTime = icsTime(e.DTEND);
      const timeStr = time ? ` ${tf('remotecal_time', lang, { time: endTime ? `${time}–${endTime}` : time })}` : '';
      const loc     = e.LOCATION
         ? `<div class="cal-location"><span class="label">${t('ps_col_city', lang)}:</span> ${esc(e.LOCATION)}</div>` : '';
      const desc    = e.DESCRIPTION
         ? `<div class="cal-desc">${esc(e.DESCRIPTION).replace(/\n/g, '<br>')}</div>` : '';
      return `<div class="cal-event">
  <div class="cal-header">
    <span class="cal-date">${esc(formatDate(e._date))}${esc(timeStr)}</span>
    <span class="cal-title">${esc(e.SUMMARY || '(kein Titel)')}</span>
  </div>${loc}${desc}
</div>`;
   });

   return `<div class="remote-calendar">\n${rows.join('\n')}\n</div>`;
}
