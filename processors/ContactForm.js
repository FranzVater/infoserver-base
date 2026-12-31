/**
 * @desc  Renders a public contact form and sends the submission by e-mail. Validates mandatory fields before sending.
 * @args  [-to <email>  Recipient address (falls back to MailServer.from from server.ini if omitted).]
 * @example  #[ContactForm -to info@example.com]#
 */
import { parseArgs } from '../lib/parseArgs.js';
import { sendMail }  from '../lib/mailer.js';
import { esc }       from '../lib/formHelper.js';

const FIELDS = ['s_name','s_surname','s_email','s_phone','s_mobile','s_subject','s_message','s_contact'];

export default async function ContactForm(ctx, argsStr) {
   const urlP = ctx.params ?? {};
   const opts = { to: '' };
   Object.assign(opts, parseArgs(argsStr, urlP));

   const action = urlP.action ?? '';
   const fd     = {};
   for (const k of FIELDS) fd[k] = (urlP[k] ?? '').trim();

   const miss = {};
   let somethingMissing = false;

   if (action === 'send') {
      if (!fd.s_name)    { miss.s_name = true;    somethingMissing = true; }
      if (!fd.s_surname) { miss.s_surname = true;  somethingMissing = true; }
      if (fd.s_contact === 'Telefon'      && !fd.s_phone)  { miss.s_phone  = true; somethingMissing = true; }
      if (fd.s_contact === 'Mobiltelefon' && !fd.s_mobile) { miss.s_mobile = true; somethingMissing = true; }
      if (!fd.s_contact && !fd.s_email && !fd.s_phone && !fd.s_mobile) {
         miss.s_contact = true; somethingMissing = true;
      }

      if (!somethingMissing) {
         const text = FIELDS.map(k => `${k.replace('s_','')}: ${fd[k]}`).join('\n');
         const ts   = new Date().toISOString().slice(0,19).replace('T',' ');
         await sendMail({ to: opts.to, subject: `Kontaktanfrage ${ts}`, text });
         return `<h4 style="text-align:center;margin-top:100px;">Vielen Dank für Ihre Anfrage</h4>`;
      }
   }

   const lbl = (key, label) =>
      `<td align="right"><div class="form_label${miss[key] ? '_undef' : ''}">${label}</div></td>`;
   const inp = (key, size = 40) =>
      `<td><div class="form_in"><input type="text" name="${key}" value="${esc(fd[key])}" size="${size}"></div></td>`;
   const radio = val =>
      `<input type="radio" name="s_contact" value="${esc(val)}"${fd.s_contact === val ? ' checked' : ''}>`
      + `<span class="form_label">${esc(val)}</span> `;

   let out = '<div class="plain">\n<h3 style="margin-bottom:40px;">Kontakt</h3>\n';
   if (action === 'send') {
      out += '<div class="form_label_undef">Bitte vervollständigen oder korrigieren Sie Ihre Angaben.</div>\n';
   } else {
      out += '<div>Bitte teilen Sie uns Ihr Anliegen mit. Wir melden uns umgehend per Mail oder Telefon (bitte angeben).</div>\n';
   }

   out += `<form action="${esc(ctx.url ?? '')}" method="post" accept-charset="UTF-8">
<input type="hidden" name="action" value="send">
<div style="margin-left:10px"><table border="0" cellspacing="0" cellpadding="0">
<tr>${lbl('s_name',    'Vorname')}${inp('s_name')}</tr>
<tr>${lbl('s_surname', 'Name')}${inp('s_surname')}</tr>
<tr>${lbl('s_email',   'E-Mail')}${inp('s_email')}</tr>
<tr>${lbl('s_phone',   'Telefon')}${inp('s_phone')}</tr>
<tr>${lbl('s_mobile',  'Mobiltelefon')}${inp('s_mobile')}</tr>
<tr><td align="right"><div class="form_label">Betreff</div></td>${inp('s_subject')}</tr>
<tr><td align="right" valign="top"><div class="form_label">Nachricht</div></td>
    <td><textarea name="s_message" rows="6" cols="37">${esc(fd.s_message)}</textarea></td></tr>
<tr><td align="right" valign="top">
    <div class="form_label${miss.s_contact ? '_undef' : ''}">Bevorzugte Kontaktaufnahme</div></td>
    <td><div class="form_in">${radio('eMail')}${radio('Telefon')}${radio('Mobiltelefon')}</div></td></tr>
<tr><td></td><td><div class="form_in">
    <input type="reset"  value="Zurücksetzen">
    <input type="submit" value="Abschicken">
</div></td></tr>
</table></div></form></div>`;
   return out;
}
