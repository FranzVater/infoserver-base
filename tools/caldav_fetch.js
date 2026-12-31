#!/usr/bin/env node
// caldav_fetch.js — Fetches CalDAV calendars and writes ICS files
// Usage, as portal from /home/portal/infoserver-node/:
//   node --preserve-symlinks ../infoserver-base/tools/caldav_fetch.js [--dryrun]
//
// Reads:  INSTANCE_DIR via lib/config.js (instance.conf in the launch directory)
//         {INSTANCE_DIR}/siteadmin/config/caldav_fetch.ini
// Writes: {INSTANCE_DIR}/works/content/de/calendars/{name}.ics

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join }                                   from 'node:path';
import { config }                                 from '../lib/config.js';

const dryrun = process.argv.includes('--dryrun');

// ── INI parser ────────────────────────────────────────────────────────────────
function parseIni(text) {
   const result = {};
   let section  = null;
   for (const raw of text.split('\n')) {
      const line = raw.trim();
      if (!line || line.startsWith(';') || line.startsWith('#')) continue;
      const secMatch = line.match(/^\[(.+)\]$/);
      if (secMatch) { section = secMatch[1]; result[section] = {}; continue; }
      if (!section) continue;
      const eq = line.indexOf('=');
      if (eq > 0) {
         result[section][line.slice(0, eq).trim()] = line.slice(eq + 1).trim();
      }
   }
   return result;
}

const INSTANCE_DIR = config.instanceDir;

// ── caldav_fetch.ini ──────────────────────────────────────────────────────────
const iniPath = join(INSTANCE_DIR, 'siteadmin', 'config', 'caldav_fetch.ini');
let ini;
try {
   ini = parseIni(readFileSync(iniPath, 'utf8'));
} catch {
   console.error(`Cannot read ${iniPath}`);
   process.exit(1);
}

const calDir = ini.Global?.caldir?.trim() ||
               join(INSTANCE_DIR, 'works', 'content', 'de', 'calendars');

if (dryrun) {
   console.log('[dryrun] No files will be written');
   console.log(`calDir = ${calDir}`);
}

// ── CalDAV REPORT body ────────────────────────────────────────────────────────
function reportBody() {
   const y     = new Date().getFullYear();
   const start = `${y - 1}0101T000000Z`;
   const end   = `${y + 2}1231T235959Z`;
   return `<?xml version="1.0" encoding="utf-8"?>
<C:calendar-query xmlns:D="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav">
  <D:prop>
    <D:getetag/>
    <C:calendar-data/>
  </D:prop>
  <C:filter>
    <C:comp-filter name="VCALENDAR">
      <C:comp-filter name="VEVENT">
        <C:time-range start="${start}" end="${end}"/>
      </C:comp-filter>
    </C:comp-filter>
  </C:filter>
</C:calendar-query>`;
}

// ── Extract VEVENTs from CalDAV multistatus XML ───────────────────────────────
function extractVevents(xml) {
   const vevents = [];
   // Match <*:calendar-data> or <calendar-data> content (namespace prefix varies by server)
   const calDataRe = /<[^:>\s]*:?calendar-data[^>]*>([\s\S]*?)<\/[^:>\s]*:?calendar-data>/gi;
   let m;
   while ((m = calDataRe.exec(xml)) !== null) {
      const block    = m[1];
      const veventRe = /BEGIN:VEVENT[\s\S]*?END:VEVENT/g;
      let vm;
      while ((vm = veventRe.exec(block)) !== null) {
         vevents.push(vm[0].trim());
      }
   }
   return vevents;
}

// ── Fetch one calendar ────────────────────────────────────────────────────────
async function fetchCalendar(cal) {
   const { name, url, user, password } = cal;
   console.log(`Fetching: ${name}  ${url}`);

   const auth = Buffer.from(`${user}:${password}`).toString('base64');
   let resp;
   try {
      resp = await fetch(url, {
         method:  'REPORT',
         headers: {
            'Authorization': `Basic ${auth}`,
            'Content-Type':  'application/xml; charset=utf-8',
            'Depth':         '1',
         },
         body: reportBody(),
      });
   } catch (err) {
      console.error(`  ERROR: Network error: ${err.message}`);
      return;
   }

   if (!resp.ok) {
      console.error(`  ERROR: HTTP ${resp.status} ${resp.statusText}`);
      return;
   }

   const xml     = await resp.text();
   const vevents = extractVevents(xml);
   console.log(`  ${vevents.length} VEVENT(s) found`);

   if (dryrun) { console.log('  (dryrun, not writing)'); return; }

   const ics = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//infoserver//caldav_fetch//EN',
      'CALSCALE:GREGORIAN',
      ...vevents,
      'END:VCALENDAR',
      '',
   ].join('\r\n');

   const outPath = join(calDir, `${name}.ics`);
   writeFileSync(outPath, ics, 'utf8');
   console.log(`  Written: ${outPath}`);
}

// ── Main ──────────────────────────────────────────────────────────────────────
if (!dryrun) mkdirSync(calDir, { recursive: true });

const calendars = Object.entries(ini)
   .filter(([key]) => key.startsWith('Calendar.'))
   .map(([, conf]) => conf);

if (!calendars.length) {
   console.log('No [Calendar.*] sections found in caldav_fetch.ini');
   process.exit(0);
}

for (const cal of calendars) {
   if (cal.enabled === '0') { console.log(`Skip (disabled): ${cal.name}`); continue; }
   await fetchCalendar(cal);
}
console.log('Done.');
