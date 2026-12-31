/**
 * @desc  Renders a form that sends a personalised welcome or notification e-mail to a selected user.
 * @args  –
 * @example  #[SendMessageToUserForm]#
 */
import { parseArgs }        from '../lib/parseArgs.js';
import { query, queryOne } from '../lib/db.js';
import { esc, makeRow, USER_STATUS_OPTIONS, makeHelpGetter } from '../lib/formHelper.js';
import { sendMail }        from '../lib/mailer.js';
import { config }          from '../lib/config.js';
import { readFileSync }    from 'node:fs';
import path                from 'node:path';
import { t }              from '../lib/texts.js';

const ISSUE_OPTIONS = [
   ['---',              '---'],
   ['welcome',          'Willkommen'],
   ['einfachenachricht','Kein besonderer Anlass'],
];

// Vorlagendateien liegen alle in site.mailtemplates/ (siehe
// PasswordForgotten.js), nicht im Docdir der aufrufenden Seite.
const ISSUE_TEMPLATE_FILE = {
   welcome:           'template_welcome_new_user.txt',
   einfachenachricht: 'template_einfachenachricht.txt',
};

function readTemplate(lang, issue) {
   const fname = ISSUE_TEMPLATE_FILE[issue];
   if (!fname) return '';
   const tplPath = path.join(config.workbase, lang, 'site.mailtemplates', fname);
   try {
      return readFileSync(tplPath, 'utf8');
   } catch { return ''; }
}

export default async function SendMessageToUserForm(ctx, argsStr) {
   // Zweite Sicherung neben is_processors.needpriv: ändert Benutzer, Gruppen bzw. Seiten
   if (!ctx.session?.privileges?.includes('group_admin')) return '';
   const urlP   = ctx.params ?? {};
   const id     = parseInt(urlP.id ?? '0', 10);
   const action = String(urlP.action ?? '');
   const doNow  = String(urlP.do_now ?? '');

   const lang = ctx.lang ?? 'de';
   if (!id || id <= 0) return `<div class="error">${t('msg_no_userid', lang, 'Keine Benutzer-ID angegeben')}</div>\n`;

   // Load user + person data
   const dbRow = await queryOne(
      `SELECT u.pid, p.firstname, p.name, p.displayname, p.email1,
              u.nickname, u.login, u.status, u.salutation, u.note
         FROM is_users u
         JOIN is_persons p ON p.pid = u.pid
        WHERE u.pid = $1`,
      [id]
   );

   const formdata = {
      pid:        String(id),
      nickname:   dbRow?.nickname    ?? '',
      login:      dbRow?.login       ?? '',
      status:     String(dbRow?.status ?? ''),
      salutation: dbRow?.salutation  ?? '',
      note:       dbRow?.note        ?? '',
      email1:     dbRow?.email1      ?? '',
      msgissue:   urlP.msgissue      ?? '',
      msgsubject: urlP.msgsubject    ?? '',
      msgtext:    urlP.msgtext       ?? '',
   };

   const filled = action === 'update';
   const miss   = {};

   // "changetemplate": reload page with template text
   if (filled && doNow === 'changetemplate') {
      const tpl = readTemplate(lang, formdata.msgissue);
      let subject = '';
      let body = tpl;
      // Extract Subject: line from template
      const subjectMatch = tpl.match(/^Subject:(.+)$/m);
      if (subjectMatch) {
         subject = subjectMatch[1].trim();
         body = tpl.replace(/^Subject:.+$/m, '').trim();
      }
      // $formdata(key) direkt ersetzen, damit die Admin-Person den fertigen
      // Text vor dem Versenden noch persönlich anpassen kann, statt die
      // rohe Platzhalter-Syntax im Textfeld zu sehen.
      const mailFd = { salutation: formdata.salutation ?? '' };
      body = body.replace(/\$formdata\((\w+)\)/g, (_, key) => mailFd[key] ?? '');
      formdata.msgsubject = subject || formdata.msgsubject;
      formdata.msgtext    = body;
   }

   // Validate mandatory fields (only when form was submitted)
   let somethingmissing = false;
   if (filled && doNow !== 'changetemplate') {
      for (const f of ['msgissue', 'msgsubject', 'msgtext']) {
         if (!String(formdata[f] ?? '').trim() || formdata[f] === '---') {
            miss[f] = true; somethingmissing = true;
         }
      }
   }

   // "send": send mail and record in DB
   if (filled && doNow === 'send' && !somethingmissing) {
      try {
         await sendMail({
            to:      formdata.email1,
            subject: formdata.msgsubject,
            text:    formdata.msgtext,
         });
      } catch (e) {
         return `<div class="error">${t('msg_send_error', lang, 'Fehler beim Senden')}: ${esc(e.message)}</div>\n`;
      }

      const now = new Date().toISOString().replace('T', ' ').slice(0, 19);
      // Versand ist schon erfolgt; ein Fehler beim Protokollieren soll ihn nicht als gescheitert melden
      await query(
         `INSERT INTO is_adminmsg (sender, receiver, what, template, sent) VALUES ($1, $2, $3, $4, $5)`,
         [ctx.session?.userid ?? 0, id, formdata.msgissue, formdata.msgissue, now]
      ).catch(e => process.stderr.write(`SendMessageToUserForm: is_adminmsg nicht geschrieben: ${e.message}\n`));

      return `<h3>${t('msg_sent_success', lang, 'Die Nachricht wurde versandt')}</h3>\n`;
   }

   // Check for previous sends
   let alreadySent = '';
   if (formdata.msgissue && formdata.msgissue !== '---') {
      const prevRows = await query(
         `SELECT sent FROM is_adminmsg WHERE receiver = $1 AND what = $2 ORDER BY sent DESC`,
         [id, formdata.msgissue]
      );
      if (prevRows.length > 0) {
         alreadySent = `<div class="sidenote_right"><h4>Diese Nachricht wurde schon gesendet:</h4><ul>\n`;
         for (const r of prevRows) alreadySent += `<li>${esc(String(r.sent))}</li>\n`;
         alreadySent += `</ul></div>\n`;
      }
   }

   let out = '';
   if (alreadySent) out += alreadySent;
   out += `<div>${t('msg_send_label', lang, 'Nachricht senden:')}</div>\n`;
   if (filled && somethingmissing) {
      out += `<div class="form_label_undef">${t('form_pleasecomplete', lang, 'Bitte vervollständige oder korrigiere die Angaben.')}</div>\n`;
   }

   out += `<form action="message.html?id=${esc(String(id))}&amp;action=update" method="post" accept-charset="UTF-8">\n`
        + `<div style="margin-left:10px">\n`
        + `<table border="0" cellspacing="0" cellpadding="0">\n`
        + `<tr><td colspan="2">* = ${t('form_mustfill', lang, 'Pflichtfelder')}</td></tr>\n`;

   const helpUser = makeHelpGetter('user', lang);
   const help     = makeHelpGetter('sendmessage', lang);
   out += makeRow({ datasym: 'pid',        label: 'ID',        mandatory: false, editable: false, type: 'text',          value: formdata.pid, helptext: helpUser('pid') });
   out += makeRow({ datasym: 'nickname',   label: 'Spitzname', mandatory: false, editable: false, type: 'text',          value: formdata.nickname, helptext: helpUser('nickname') });
   out += makeRow({ datasym: 'login',      label: 'LoginName', mandatory: false, editable: false, type: 'text',          value: formdata.login, helptext: helpUser('login') });
   out += makeRow({ datasym: 'status',     label: 'Status',    mandatory: false, editable: false, type: 'select_single', value: formdata.status,     options: USER_STATUS_OPTIONS, helptext: helpUser('status') });
   out += makeRow({ datasym: 'salutation', label: 'Anrede',    mandatory: false, editable: false, type: 'text',          value: formdata.salutation, helptext: helpUser('salutation') });
   out += makeRow({ datasym: 'note',       label: 'Notiz',     mandatory: false, editable: false, type: 'textarea',      value: formdata.note, helptext: helpUser('note') });
   out += makeRow({ datasym: 'msgissue',   label: 'Anlass',    mandatory: true,  editable: true,  type: 'select_single', value: formdata.msgissue,   options: ISSUE_OPTIONS, missing: miss.msgissue, helptext: help('msgissue') });
   out += makeRow({ datasym: 'msgsubject', label: 'Betreff',   mandatory: true,  editable: true,  type: 'text',          value: formdata.msgsubject, missing: miss.msgsubject, helptext: help('msgsubject') });
   out += makeRow({ datasym: 'msgtext',    label: 'Nachricht', mandatory: true,  editable: true,  type: 'textarea',      value: formdata.msgtext,    missing: miss.msgtext, helptext: help('msgtext') });

   out += `<tr><td colspan="2"></td></tr>\n`
        + `<tr><td></td><td><div class="form_in">\n`
        + `<input id="send_button" class="btn btn-primary" type="submit" value="${esc(t('but_send', lang, 'Senden'))}">\n`
        + `<input type="reset" class="btn" value="${esc(t('but_reset', lang, 'Zurücksetzen'))}">\n`
        + `</div></td></tr>\n</table>\n</div>\n`
        + `<input id="do_now" name="do_now" type="hidden" value="nothing">\n`
        + `</form>\n`;

   // JS: trigger changetemplate on issue change, confirm before send
   out += `<script type="text/javascript">\n`
        + `var sel = document.getElementById('form_msgissue_0');\n`
        + `if (sel) sel.onchange = function() {\n`
        + `  document.getElementById('do_now').value = 'changetemplate';\n`
        + `  this.form.submit();\n`
        + `};\n`
        + `var btn = document.getElementById('send_button');\n`
        + `if (btn) btn.onclick = function(e) {\n`
        + `  e.preventDefault();\n`
        + `  if (confirm(${JSON.stringify(t('msg_send_confirm', lang, 'Nachricht jetzt senden?'))})) {\n`
        + `    document.getElementById('do_now').value = 'send';\n`
        + `    this.form.submit();\n`
        + `  }\n`
        + `};\n`
        + `</script>\n`;

   return out;
}
