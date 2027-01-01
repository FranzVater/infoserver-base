/**
 * @desc  Renders a mailto: link or span that collects e-mail addresses for all members of a group.
 * @args  -groups <int>  Group ID.  [-nickname <string>  Override display name.]  [-subject <string>  Pre-filled subject.]  [-format <string>  Output format.]  [-span 1  Wrap in span.]
 * @example  #[MailToGroupLink -groups $(groups) -subject Rundschreiben]#
 */
import { parseArgs }  from '../lib/parseArgs.js';
import { namedQuery } from '../lib/namedQuery.js';
import { esc }        from '../lib/formHelper.js';
import { t, tf }               from '../lib/texts.js';

export default async function MailToGroupLink(ctx, argsStr) {
   const urlP = ctx.params ?? {};
   const lang = ctx.lang ?? 'de';
   const opts = {
      groups:  '',
      nickname: '',
      class:   '',
      style:   '',
      subject: '',
      span:    '0',
      format:  '',
      query:   'ArbeitsgruppenMitglieder',
   };
   Object.assign(opts, parseArgs(argsStr, urlP));
   for (const k of Object.keys(opts)) {
      if (urlP[k] != null) opts[k] = urlP[k];
   }

   const groups = opts.groups || urlP.groups || '';
   if (!groups) return `<div class="error">${t('grpmembers_no_group', lang)}</div>`;

   // Get group name for subject line
   const { query } = await import('../lib/db.js');
   const pgRows = await query(
      'SELECT gid, name, descr FROM is_grouplist WHERE gid = $1', [groups]);
   const groupDescr = pgRows[0]?.descr ?? pgRows[0]?.name ?? '';

   if (!opts.subject) {
      opts.subject = groupDescr
         ? tf('mailgroup_subject', lang, { group: groupDescr })
         : t('mailgroup_subject_nogroup', lang);
   }

   // Collect member emails via named query
   const members = await namedQuery(opts.query, { groups, sort: 'name' });
   const emails  = [...new Set(
      members.map(r => r.email1 ?? r.email).filter(e => e && e.includes('@'))
   )];

   if (!emails.length) return '';

   const to      = emails.join(',');
   const subject = esc(opts.subject);
   const href    = `mailto:${esc(to)}?subject=${encodeURIComponent(opts.subject)}`;

   const styleAttr = opts.style ? ` style="${esc(opts.style)}"` : '';
   const classAttr = opts.class ? ` class="${esc(opts.class)}"` : '';

   if (opts.format) {
      const tag = esc(opts.format);
      return `<${tag}${classAttr}${styleAttr}><a href="${href}">${subject}</a></${tag}>`;
   }
   if (opts.span === '1') {
      return `<span${classAttr}${styleAttr}><a href="${href}">${subject}</a></span>`;
   }
   return `<div${classAttr}${styleAttr}><a href="${href}">${subject}</a></div>`;
}
