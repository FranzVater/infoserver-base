// [MailServer] in server.ini lesen und schreiben (Mailer und Seite portal.admin.mail).
import { readFileSync, writeFileSync, renameSync, statSync, chmodSync } from 'fs';

const KEYS = ['servers', 'ports', 'username', 'password', 'from'];

export function readMailConfig(file) {
   const out = {};
   let section = '';
   for (const line of readFileSync(file, 'utf8').split('\n')) {
      const s = line.trim();
      const sec = s.match(/^\[(.+)\]$/);
      if (sec) { section = sec[1]; continue; }
      const kv = s.match(/^([^=]+)=(.*)$/);
      if (kv && section === 'MailServer') out[kv[1].trim()] = kv[2].trim();
   }
   return out;
}

// Neuer Inhalt von server.ini: nur die bekannten Schlüssel in [MailServer] ändern sich,
// andere Zeilen, Kommentare und Abschnitte bleiben.
export function replaceMailSection(text, values) {
   const lines = text.split('\n');
   let start = lines.findIndex(l => l.trim() === '[MailServer]');
   if (start < 0) {
      while (lines.length && !lines.at(-1).trim()) lines.pop();
      if (lines.length) lines.push('');
      start = lines.push('[MailServer]') - 1;
      lines.push('');
   }
   let end = lines.findIndex((l, i) => i > start && /^\[.+\]$/.test(l.trim()));
   if (end < 0) end = lines.length;
   const body = lines.slice(start + 1, end)
      .filter(l => !KEYS.includes(l.split('=')[0].trim()));
   while (body.length && !body.at(-1).trim()) body.pop();
   const block = KEYS.map(k => `${k}=${values[k] ?? ''}`);
   lines.splice(start + 1, end - start - 1, ...block, ...body, '');
   return lines.join('\n');
}

export function writeMailConfig(file, values) {
   const text = replaceMailSection(readFileSync(file, 'utf8'), values);
   const mode = statSync(file).mode & 0o777;
   const tmp  = `${file}.tmp`;
   writeFileSync(tmp, text, { mode: 0o600 });
   chmodSync(tmp, mode);
   renameSync(tmp, file);
}

// Prüft die Formularwerte; ergibt das Textsymbol des ersten Fehlers oder ''.
// Ein gespeichertes Passwort geht nur an denselben Server und Benutzer: sonst könnte man es
// an einen fremden Server schicken lassen und so auslesen.
export function checkMailValues(values, stored) {
   if (Object.values(values).some(v => /[\u0000-\u001f\u007f]/.test(v))) return 'mail_err_chars';
   if (values.password !== values.password.trim()) return 'mail_err_chars';
   if (values.servers && !/^[A-Za-z0-9.-]+$/.test(values.servers)) return 'mail_err_server';
   if (!/^[0-9]{1,5}$/.test(values.ports) || +values.ports < 1 || +values.ports > 65535) return 'mail_err_port';
   if (values.from && !/^[^@\s]+@[^@\s]+$/.test(values.from)) return 'mail_err_from';
   return '';
}

export function mergePassword(values, stored) {
   if (values.password || !values.username) return { values };
   const same = ['servers', 'ports', 'username'].every(k => values[k] === (stored[k] ?? ''));
   if (!same || !stored.password) return { values, error: 'mail_err_password' };
   return { values: { ...values, password: stored.password } };
}
