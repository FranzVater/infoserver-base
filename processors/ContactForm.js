/**
 * @desc  Renders a public contact form and sends the submission by e-mail. Validates mandatory fields before sending.
 * @args  [-to <email>  Recipient address (falls back to MailServer.from from server.ini if omitted).]
 * @example  #[ContactForm -to info@example.com]#
 */
import { parseArgs } from '../lib/parseArgs.js';
import { sendMail }  from '../lib/mailer.js';
import { esc }       from '../lib/formHelper.js';
import { t }               from '../lib/texts.js';

const FIELDS = ['s_name','s_surname','s_email','s_phone','s_mobile','s_subject','s_message','s_contact'];

export default async function ContactForm(ctx, argsStr) {
   const urlP = ctx.params ?? {};
   const lang = ctx.lang ?? 'de';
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
         await sendMail({ to: opts.to, subject: `${t('label_contactrequest', lang)} ${ts}`, text });
         return `<h4 style="text-align:center;margin-top:100px;">${t('contact_thanks', lang)}</h4>`;
      }
   }

   const lbl = (key, label) =>
      `<td align="right"><div class="form_label${miss[key] ? '_undef' : ''}">${label}</div></td>`;
   const inp = (key, size = 40) =>
      `<td><div class="form_in"><input type="text" name="${key}" value="${esc(fd[key])}" size="${size}"></div></td>`;
   // Werte bleiben fest (stehen so in der Mail), die Beschriftung kommt aus is_texts
   const radio = (val, label) =>
      `<input type="radio" name="s_contact" value="${esc(val)}"${fd.s_contact === val ? ' checked' : ''}>`
      + `<span class="form_label">${esc(label)}</span> `;

   let out = `<div class="plain">\n<h3 style="margin-bottom:40px;">${t('contact_title', lang)}</h3>\n`;
   if (action === 'send') {
      out += `<div class="form_label_undef">${t('contact_incomplete', lang)}</div>\n`;
   } else {
      out += `<div>${t('contact_intro', lang)}</div>\n`;
   }

   out += `<form action="${esc(ctx.url ?? '')}" method="post" accept-charset="UTF-8">
<input type="hidden" name="action" value="send">
<div style="margin-left:10px"><table border="0" cellspacing="0" cellpadding="0">
<tr>${lbl('s_name',    t('label_s_firstname', lang))}${inp('s_name')}</tr>
<tr>${lbl('s_surname', t('label_s_name', lang))}${inp('s_surname')}</tr>
<tr>${lbl('s_email',   t('ps_col_email1', lang))}${inp('s_email')}</tr>
<tr>${lbl('s_phone',   t('label_s_phone', lang))}${inp('s_phone')}</tr>
<tr>${lbl('s_mobile',  t('contact_mobile', lang))}${inp('s_mobile')}</tr>
<tr><td align="right"><div class="form_label">${t('label_s_subject', lang)}</div></td>${inp('s_subject')}</tr>
<tr><td align="right" valign="top"><div class="form_label">${t('label_s_message', lang)}</div></td>
    <td><textarea name="s_message" rows="6" cols="37">${esc(fd.s_message)}</textarea></td></tr>
<tr><td align="right" valign="top">
    <div class="form_label${miss.s_contact ? '_undef' : ''}">${t('contact_preferred', lang)}</div></td>
    <td><div class="form_in">${radio('eMail', t('contact_opt_email', lang))}${radio('Telefon', t('label_s_phone', lang))}${radio('Mobiltelefon', t('contact_mobile', lang))}</div></td></tr>
<tr><td></td><td><div class="form_in">
    <input type="reset"  value="${esc(t('but_reset', lang))}">
    <input type="submit" value="${esc(t('but_submit', lang))}">
</div></td></tr>
</table></div></form></div>`;
   return out;
}
