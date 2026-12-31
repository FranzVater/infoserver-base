/**
 * @desc  Lets the session user edit their own profile data (nickname, address, phone, e-mail).
 * @args  –
 * @example  #[UserSelfEditForm]#
 */
import { parseArgs } from '../lib/parseArgs.js';
import { query, queryOne } from '../lib/db.js';
import { sessionMemorySet } from '../lib/session.js';
import { SEX_OPTIONS } from '../lib/formHelper.js';
import { t } from '../lib/texts.js';

const USER_FIELDS    = ['nickname','salutation'];
const PERSON_FIELDS  = ['name','firstname','title','street','zipcode','city','country','postbox',
                         'birthdate','phone1','phone2','mobile1','mobile2','fax1',
                         'email1','email2','www','sex'];
const DATE_FIELDS    = new Set(['birthdate']);
const toDbVal = (f, v) => DATE_FIELDS.has(f) ? (String(v ?? '').trim() || null) : v;
const LABELS = {
   nickname:'Spitzname', salutation:'Anrede', name:'Name', firstname:'Vorname',
   title:'Titel',
   postbox:'Postfach', birthdate:'Geburtsdatum', phone1:'Telefon 1', phone2:'Telefon 2',
   mobile1:'Mobil 1', mobile2:'Mobil 2', fax1:'Fax', email1:'eMail 1', email2:'eMail 2',
   www:'Homepage', street:'Straße', zipcode:'PLZ', city:'Ort', country:'Land', sex:'Geschlecht',
};
const esc = s => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');

export default async function UserSelfEditForm(ctx, argsStr) {
   const uid    = ctx.session?.userid;
   const lang   = ctx.lang ?? 'de';
   if (!uid) return `<div class="error">${t('msg_please_login', lang, 'Nicht angemeldet.')}</div>`;
   const sid    = ctx.session?.sid;
   const action = ctx.params?.action ?? 'show';

   if (action === 'save') {
      const uCols = USER_FIELDS.filter(f => ctx.params[f] !== undefined);
      const pCols = PERSON_FIELDS.filter(f => ctx.params[f] !== undefined);

      if (uCols.length) {
         const uSets = uCols.map((f, idx) => `${f}=$${idx + 1}`);
         const uVals = uCols.map(f => ctx.params[f]);
         await query(`UPDATE is_users SET ${uSets.join(',')} WHERE pid=$${uCols.length + 1}`, [...uVals, uid]);
      }
      if (pCols.length) {
         const pSets = pCols.map((f, idx) => `${f}=$${idx + 1}`);
         const pVals = pCols.map(f => toDbVal(f, ctx.params[f]));
         await query(`UPDATE is_persons SET ${pSets.join(',')} WHERE pid=$${pCols.length + 1}`, [...pVals, uid]);
      }
      await sessionMemorySet(sid, 'Message', t('selfed_saved', lang, 'Daten gespeichert.'));
      ctx.redirect = `/coop/public/${ctx.lang}/pages/site/mydata.html`;
      return '';
   }

   const uRow = await queryOne(`SELECT ${USER_FIELDS.join(',')} FROM is_users WHERE pid=$1`, [uid]) ?? {};
   const pRow = await queryOne(`SELECT ${PERSON_FIELDS.join(',')} FROM is_persons WHERE pid=$1`, [uid]) ?? {};
   const data = { ...uRow, ...pRow };

   const fields = [...USER_FIELDS, ...PERSON_FIELDS];
   let rows = '';
   for (const f of fields) {
      let input;
      if (f === 'sex') {
         const cur = String(data[f] ?? '').trim();
         input = `<select name="${f}">` + SEX_OPTIONS.map(([val, label]) =>
            `<option value="${esc(val)}"${val === cur ? ' selected' : ''}>${esc(label)}</option>`
         ).join('') + `</select>`;
      } else {
         input = `<input type="text" name="${f}" value="${esc(data[f])}" size="40">`;
      }
      rows += `<tr><td>${LABELS[f] ?? f}</td><td>${input}</td></tr>\n`;
   }

   return `<form method="post" action="${esc(ctx.url)}" accept-charset="UTF-8">
<input type="hidden" name="action" value="save">
<table class="formtable">${rows}
<tr><td></td><td><input type="submit" value="${esc(t('but_save', lang, 'Speichern'))}"></td></tr>
</table>
</form>`;
}
