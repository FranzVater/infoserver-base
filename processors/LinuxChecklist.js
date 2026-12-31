/**
 * @desc  Public "Windows to Linux" decision checklist. Renders the form, stores
 *        submissions in is_linux_checklist, sends an e-mail confirmation link,
 *        and confirms the entry when the link is clicked. Rate-limited per IP.
 * @args  –
 * @example  #[LinuxChecklist]#
 */
import { randomBytes }  from 'node:crypto';
import { readFile }     from 'fs/promises';
import path             from 'path';
import { query, queryOne } from '../lib/db.js';
import { sendMail }     from '../lib/mailer.js';
import { config }       from '../lib/config.js';
import { esc }          from '../lib/formHelper.js';

// ── Rate limit (module scope, persists for the life of the node process) ────
const RATE_WINDOW_MS = 60 * 60 * 1000;
const RATE_LIMIT     = 5;
const hits = new Map();

function rateOk(ip) {
   const key = ip || 'unknown';
   const now = Date.now();
   const arr = (hits.get(key) ?? []).filter(t => now - t < RATE_WINDOW_MS);
   arr.push(now);
   hits.set(key, arr);
   return arr.length <= RATE_LIMIT;
}

// ── Feldliste (einfache Checkbox/Text/Select-Felder) ─────────────────────────
// type: 'checkbox' | 'text' | 'select' (select => options: 'A|B|C')
// Exportiert, damit LinuxChecklistForm.js (Admin-Ansicht/-Bearbeitung der
// eingegangenen Anfragen) dieselbe Feldliste/Rendering ohne Duplizierung
// wiederverwenden kann.
export const SECTIONS = [
   { title: 'Persönliche Einschätzung', fields: [
      { key: 'linux_erfahrung',     label: 'Haben Sie bereits Erfahrung mit Linux?', type: 'checkbox' },
      { key: 'offenheit',           label: 'Sind Sie grundsätzlich offen für eine andere Bedienung/Optik als bei Windows?', type: 'checkbox' },
      { key: 'schulung_akzeptabel', label: 'Ist eine gewisse Einarbeitungszeit bzw. Schulung für Sie akzeptabel?', type: 'checkbox' },
   ]},
   { title: 'Was wollen Sie machen', fields: [
      { key: 'buero',               label: 'Einfache Büroarbeiten?',      type: 'checkbox' },
      { key: 'surfen',               label: 'Surfen im Internet?',         type: 'checkbox' },
      { key: 'emails',               label: 'EMails?',                     type: 'checkbox' },
      { key: 'online_banking',       label: 'Online-Banking?',             type: 'checkbox' },
      { key: 'filme',                label: 'Filme ansehen?',              type: 'checkbox' },
      { key: 'fernsehen',            label: 'Fernsehen?',                  type: 'checkbox' },
      { key: 'fotos_verwalten',      label: 'Fotos verwalten?',            type: 'checkbox' },
      { key: 'fotos_bearbeiten',     label: 'Fotos bearbeiten?',           type: 'checkbox' },
      { key: 'foto_raw',             label: 'Foto RAW-Entwicklung?',       type: 'checkbox' },
      { key: 'fotos_scannen',        label: 'Fotos scannen?',              type: 'checkbox' },
      { key: 'video_einfach',        label: 'Videobearbeitung (einfach)?', type: 'checkbox' },
      { key: 'video_professionell',  label: 'Videobearbeitung (professionell)?', type: 'checkbox' },
      { key: 'audio_bearbeiten',     label: 'Audiodateien bearbeiten?',    type: 'checkbox' },
      { key: 'mediacenter',          label: 'Als MediaCenter?',            type: 'checkbox' },
      { key: 'smarthome',            label: 'Für SmartHome-Steuerung?',    type: 'checkbox' },
      { key: 'videokonferenzen',     label: 'Videokonferenzen?',           type: 'checkbox' },
      { key: 'ahnenforschung',       label: 'Ahnenforschung?',             type: 'checkbox' },
      { key: 'ebooks',               label: 'ebooks lesen?',               type: 'checkbox' },
      { key: 'spiele_einfach',       label: 'Einfache Computerspiele?',    type: 'checkbox' },
      { key: 'spiele_aufwaendig',    label: 'Aufwändige Computerspiele?',  type: 'checkbox' },
      { key: 'spiele_welche',        label: 'Welche Spiele / Plattform (z.B. Steam, Epic, Battle.net)', type: 'text' },
      { key: 'pdf_ansehen',          label: 'PDF ansehen?',                type: 'checkbox' },
      { key: 'pdf_bearbeiten',       label: 'PDF bearbeiten?',             type: 'checkbox' },
      { key: 'kalender',             label: 'Kalender führen?',            type: 'checkbox' },
      { key: 'adressbuch',           label: 'Adressbuch führen?',          type: 'checkbox' },
      { key: 'haushaltsbuch',        label: 'Haushaltsbuch?',              type: 'checkbox' },
      { key: 'zeichnen',             label: 'Zeichnen?',                   type: 'checkbox' },
      { key: 'malen',                label: 'Malen?',                      type: 'checkbox' },
      { key: 'mindmaps',             label: 'MindMaps entwerfen?',         type: 'checkbox' },
      { key: 'dvd_wiedergabe',       label: 'DVD-Wiedergabe?',             type: 'checkbox' },
      { key: 'cd_dvd_brennen',       label: 'CD/DVD brennen?',             type: 'checkbox' },
      { key: 'cad_ansehen',          label: '3D CAD Zeichnungen ansehen?', type: 'checkbox' },
      { key: 'cad_bearbeiten',       label: '3D CAD Zeichnungen bearbeiten?', type: 'checkbox' },
      { key: 'gpx',                  label: 'GPX / Tourenplanung?',        type: 'checkbox' },
   ]},
   { title: 'Welche Features brauchen Sie', fields: [
      { key: 'mehrere_monitore', label: 'Mehrere Monitore?', type: 'checkbox' },
   ]},
   { title: 'Welche Software verwenden Sie', fields: [
      { key: 'steuer_software',        label: 'Steuer-Software?',      type: 'checkbox' },
      { key: 'steuer_software_welche', label: 'Welche',                 type: 'text' },
      { key: 'ms_word',                label: 'Microsoft Word?',        type: 'checkbox' },
      { key: 'ms_excel',               label: 'Microsoft Excel?',       type: 'checkbox' },
      { key: 'ms_powerpoint',          label: 'Microsoft PowerPoint?',  type: 'checkbox' },
      { key: 'outlook',                label: 'Outlook?',               type: 'checkbox' },
      { key: 'ms_access',              label: 'Microsoft Access?',      type: 'checkbox' },
      { key: 'libreoffice',            label: 'LibreOffice?',           type: 'checkbox' },
      { key: 'software_fotoverwaltung', label: 'Fotoverwaltung',        type: 'text' },
      { key: 'software_fotobearbeitung', label: 'Fotobearbeitung',      type: 'text' },
      { key: 'software_videoschnitt',  label: 'Videoschnitt',           type: 'text' },
      { key: 'software_zeichnen',      label: 'Zeichnen',               type: 'text' },
      { key: 'software_malen',         label: 'Malen',                  type: 'text' },
      { key: 'software_spezial',       label: 'Spezielle Software (mehrere möglich)', type: 'text' },
   ]},
   { title: 'Welche Dienste nutzen Sie', fields: [
      { key: 'spotify',       label: 'Spotify?',       type: 'checkbox' },
      { key: 'zoom',          label: 'Zoom?',           type: 'checkbox' },
      { key: 'signal',        label: 'Signal?',         type: 'checkbox' },
      { key: 'whatsapp',      label: 'WhatsApp?',       type: 'checkbox' },
      { key: 'itunes',        label: 'iTunes?',         type: 'checkbox' },
      { key: 'ms_teams',      label: 'Microsoft Teams?', type: 'checkbox' },
      { key: 'skype',         label: 'Skype?',          type: 'checkbox' },
      { key: 'bigbluebutton', label: 'BigBlueButton?',  type: 'checkbox' },
      { key: 'google_meet',   label: 'Google Meet?',    type: 'checkbox' },
      { key: 'jitsi',         label: 'Jitsi?',          type: 'checkbox' },
      { key: 'telegram',      label: 'Telegram?',       type: 'checkbox' },
      { key: 'teamviewer',    label: 'TeamViewer?',     type: 'checkbox' },
      { key: 'onedrive',      label: 'OneDrive?',       type: 'checkbox' },
      { key: 'icloud',        label: 'iCloud?',         type: 'checkbox' },
      { key: 'dropbox',       label: 'Dropbox?',        type: 'checkbox' },
      { key: 'firmen_vpn',    label: 'Firmen-VPN für Arbeitszugang?', type: 'checkbox' },
   ]},
   { title: 'Daten des Computers', fields: [
      { key: 'computer_art',        label: 'Art',                                type: 'select', options: 'PC|Laptop|Tablet|Convertible' },
      { key: 'computer_hersteller', label: 'Hersteller',                         type: 'text' },
      { key: 'computer_typ',        label: 'Typ',                                type: 'text' },
      { key: 'computer_baujahr',    label: 'Baujahr',                            type: 'text' },
      { key: 'computer_os',         label: 'Aktuelles Betriebssystem (z.B. Windows 11)', type: 'text' },
      { key: 'computer_ram',        label: 'RAM (z.B. 8 GB)',                    type: 'text' },
      { key: 'computer_festplatte', label: 'Größe der Festplatte (z.B. 512 GB)', type: 'text' },
      { key: 'touchscreen',         label: 'Touchscreen?',                       type: 'checkbox' },
      { key: 'eingabestift',        label: 'Eingabestift?',                      type: 'checkbox' },
      { key: 'fingerabdrucksensor', label: 'Fingerabdrucksensor?',               type: 'checkbox' },
      { key: 'wwan',                label: 'WWAN / Mobilfunk-Modem (4G/5G)?',    type: 'checkbox' },
   ]},
];

// ── Geräteblöcke (Hersteller/Typ je Gerät, manche mit Checkbox oder Anschluss) ─
export const DEVICES = [
   { key: 'monitor',           label: 'Monitor',                              anschluss: 'VGA|HDMI|USBC|Thunderbolt' },
   { key: 'drucker',           label: 'Drucker' },
   { key: 'scanner',           label: 'Scanner' },
   { key: 'multifunktion',     label: 'Multifunktionsgerät' },
   { key: 'fotonegativ',       label: 'Fotonegativ-Scanner' },
   { key: 'spezielle_maus',    label: 'Spezielle Maus?',                      checkbox: true },
   { key: 'digitizer',         label: 'Digitizer (Grafiktablett)' },
   { key: 'pen_stylus',        label: 'Pen/Stylus' },
   { key: 'webcam',            label: 'Webcam' },
   { key: 'audio_aufnahme',    label: 'Audio-Aufnahmegerät' },
   { key: 'video_aufnahme',    label: 'Video-Aufnahmegerät' },
   { key: 'bt_lautsprecher',   label: 'Bluetooth-Lautsprecher' },
   { key: 'bt_kopfhoerer',     label: 'Bluetooth-Kopfhörer' },
   { key: 'bt_spezial',        label: 'Spezielle Bluetooth Geräte (mehrere möglich)', checkbox: true },
   { key: 'usb_soundkarte',    label: 'USB-Soundkarte / USB-Soundsystem' },
   { key: 'usb_webcam',        label: 'USB-Webcam' },
   { key: 'usb_dvd',           label: 'USB-DVD-Laufwerk' },
   { key: 'usb_smarthome',     label: 'USB-SmartHome-Funkadapter (Zigbee, Z-Wave)' },
   { key: 'usb_tv',            label: 'USB-TV-Adapter (DVB-T2/DVB-S2)' },
];

// ── Rendering ────────────────────────────────────────────────────────────────
export function renderField(f, values) {
   const v = values[f.key] ?? '';
   if (f.type === 'checkbox') {
      // values kommt entweder aus rohen POST-Parametern (String "true") oder
      // direkt aus der jsonb-Spalte answers (echter Boolean) — beides zulassen.
      const checked = (v === 'true' || v === true) ? ' checked' : '';
      return `<tr><td colspan="2"><label><input type="checkbox" name="${esc(f.key)}" value="true"${checked}> ${esc(f.label)}</label></td></tr>`;
   }
   if (f.type === 'select') {
      const opts = f.options.split('|');
      let sel = `<select name="${esc(f.key)}"><option value=""></option>`;
      for (const o of opts) sel += `<option value="${esc(o)}"${v === o ? ' selected' : ''}>${esc(o)}</option>`;
      sel += '</select>';
      return `<tr><td>${esc(f.label)}</td><td>${sel}</td></tr>`;
   }
   return `<tr><td>${esc(f.label)}</td><td><input type="text" name="${esc(f.key)}" value="${esc(v)}" size="40"></td></tr>`;
}

export function renderDevice(d, values) {
   let head = esc(d.label);
   if (d.checkbox) {
      const dv = values[d.key] ?? '';
      const checked = (dv === 'true' || dv === true) ? ' checked' : '';
      head = `<label><input type="checkbox" name="${esc(d.key)}" value="true"${checked}> ${esc(d.label)}</label>`;
   }
   let row = `<tr><td colspan="2" style="padding-top:10px"><strong>${head}</strong></td></tr>`;
   row += `<tr><td style="padding-left:20px">Hersteller</td><td><input type="text" name="${esc(d.key)}_hersteller" value="${esc(values[d.key + '_hersteller'] ?? '')}" size="30"></td></tr>`;
   row += `<tr><td style="padding-left:20px">Typ</td><td><input type="text" name="${esc(d.key)}_typ" value="${esc(values[d.key + '_typ'] ?? '')}" size="30"></td></tr>`;
   if (d.anschluss) {
      const opts = d.anschluss.split('|');
      const v = values[d.key + '_anschluss'] ?? '';
      let sel = `<select name="${esc(d.key)}_anschluss"><option value=""></option>`;
      for (const o of opts) sel += `<option value="${esc(o)}"${v === o ? ' selected' : ''}>${esc(o)}</option>`;
      sel += '</select>';
      row += `<tr><td style="padding-left:20px">Anschluss</td><td>${sel}</td></tr>`;
   }
   return row;
}

function renderForm(ctx, values, message = '') {
   let out = '<div class="plain">\n<h3>Windows &rarr; Linux Entscheidungs-Checkliste</h3>\n';
   out += '<p>Bitte füllen Sie aus, was auf Sie zutrifft. Nach dem Absenden erhalten Sie eine E-Mail mit einem Bestätigungslink.</p>\n';
   if (message) out += message;

   out += `<form method="post" action="${esc(ctx.url.split('?')[0])}" accept-charset="UTF-8">\n`;
   out += '<input type="hidden" name="action" value="submit">\n';
   out += '<table border="0" cellspacing="0" cellpadding="4">\n';
   out += `<tr><td>Ihre E-Mail-Adresse *</td><td><input type="text" name="email" value="${esc(values.email ?? '')}" size="40"></td></tr>\n`;

   for (const section of SECTIONS) {
      out += `<tr><td colspan="2" style="padding-top:20px"><h4>${esc(section.title)}</h4></td></tr>\n`;
      for (const f of section.fields) out += renderField(f, values) + '\n';
      if (section.title === 'Was wollen Sie machen') {
         out += `<tr><td colspan="2" style="padding-top:20px"><h4>Welche Geräte benutzen Sie</h4></td></tr>\n`;
         for (const d of DEVICES) out += renderDevice(d, values) + '\n';
      }
   }

   out += '<tr><td></td><td style="padding-top:20px"><input type="submit" value="Absenden"></td></tr>\n';
   out += '</table>\n</form>\n</div>';
   return out;
}

export function buildAnswers(params) {
   const answers = {};
   for (const s of SECTIONS) {
      for (const f of s.fields) {
         answers[f.key] = f.type === 'checkbox'
            ? (params[f.key] === 'true')
            : String(params[f.key] ?? '').trim();
      }
   }
   for (const d of DEVICES) {
      if (d.checkbox) answers[d.key] = params[d.key] === 'true';
      answers[d.key + '_hersteller'] = String(params[d.key + '_hersteller'] ?? '').trim();
      answers[d.key + '_typ']        = String(params[d.key + '_typ'] ?? '').trim();
      if (d.anschluss) answers[d.key + '_anschluss'] = String(params[d.key + '_anschluss'] ?? '').trim();
   }
   return answers;
}

// ── Bestätigungs-Mail ────────────────────────────────────────────────────────
async function sendConfirmMail(lang, email, confirmUrl) {
   const templatePath = path.join(config.workbase, lang, 'site.mailtemplates', 'template_linuxchecklist_confirm.txt');
   const templateText = await readFile(templatePath, 'utf8');
   const formdata = { confirmurl: confirmUrl };
   let body = templateText.replace(/\$formdata\((\w+)\)/g, (_, key) => formdata[key] ?? '');
   let subject = 'Bitte bestätigen Sie Ihre Angaben';
   body = body.replace(/^Subject:(.+)$/m, (_, s) => { subject = s.trim(); return ''; }).trim();
   await sendMail({ to: email, subject, text: body });
}

// ── Hauptfunktion ────────────────────────────────────────────────────────────
export default async function LinuxChecklist(ctx) {
   const lang  = ctx.lang ?? 'de';
   const token = ctx.params?.token ?? '';

   if (token) {
      const row = await queryOne('SELECT id, confirmed_at FROM is_linux_checklist WHERE confirm_token = $1', [token]);
      if (!row) {
         return '<p>Dieser Bestätigungslink ist ungültig.</p>';
      }
      if (row.confirmed_at) {
         return '<p>Diese Anfrage wurde bereits bestätigt. Vielen Dank!</p>';
      }
      await query('UPDATE is_linux_checklist SET confirmed_at = now() WHERE id = $1', [row.id]);
      return '<p>Vielen Dank, Ihre Angaben wurden bestätigt!</p>';
   }

   if (ctx.params?.submitted === '1') {
      return '<p>Vielen Dank für Ihre Angaben. Bitte bestätigen Sie Ihre E-Mail-Adresse über den Link, den wir Ihnen gerade zugeschickt haben.</p>';
   }

   if (ctx.params?.action === 'submit') {
      if (!rateOk(ctx.ip)) {
         return renderForm(ctx, ctx.params, '<div class="error">Zu viele Anfragen von Ihrer Adresse. Bitte versuchen Sie es später erneut.</div>');
      }

      const email = String(ctx.params?.email ?? '').trim();
      if (!/^[^@]+@[^@]+$/.test(email)) {
         return renderForm(ctx, ctx.params, '<div class="error">Bitte eine gültige E-Mail-Adresse angeben.</div>');
      }

      const answers = buildAnswers(ctx.params);
      const confirmToken = randomBytes(24).toString('hex');

      await query(
         'INSERT INTO is_linux_checklist (email, confirm_token, answers) VALUES ($1, $2, $3)',
         [email, confirmToken, JSON.stringify(answers)]);

      const confirmUrl = `https://${config.thisDomain}${ctx.url.split('?')[0]}?token=${confirmToken}`;
      try {
         await sendConfirmMail(lang, email, confirmUrl);
      } catch (err) {
         return renderForm(ctx, ctx.params, `<div class="error">Ihre Angaben wurden gespeichert, aber die Bestätigungsmail konnte nicht gesendet werden: ${esc(err.message)}</div>`);
      }

      ctx.redirect = `${ctx.url.split('?')[0]}?submitted=1`;
      return '';
   }

   return renderForm(ctx, {});
}
