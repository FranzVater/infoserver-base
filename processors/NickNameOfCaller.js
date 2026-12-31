/**
 * @desc  Returns the nickname for a given user, group, or peergroup ID, auto-detecting the type by ID range.
 * @args  -id <int>  Entity ID (user 1000–1999999, usergroup 2005000–2999999, peergroup 3000000–3999999).
 * @example  #[NickNameOfCaller -id $(groups)]#
 */
import { parseArgs } from '../lib/parseArgs.js';
import { queryOne }  from '../lib/db.js';

// ID ranges: User 1000–1999999 | Usergroup 2005000–2999999 | Peergroup 3000000–3999999
async function nickForId(id) {
   const n = BigInt(id);
   if (n >= 1000n && n <= 1999999n) {
      const r = await queryOne('SELECT nickname FROM is_users WHERE pid = $1', [id]);
      return r?.nickname ?? String(id);
   }
   if (n >= 2005000n && n <= 2999999n) {
      const r = await queryOne('SELECT nickname FROM is_usergroups WHERE ugid = $1', [id]);
      return r?.nickname ?? String(id);
   }
   if (n >= 3000000n && n <= 3999999n) {
      const r = await queryOne('SELECT nickname FROM is_peergroups WHERE pgid = $1', [id]);
      return r?.nickname ?? String(id);
   }
   return String(id);
}

export default async function NickNameOfCaller(ctx, argsStr) {
   const opts   = parseArgs(argsStr, ctx.params);
   const cls    = opts.class  ?? '';
   const style  = opts.style  ?? '';
   const user   = (opts.user   ?? '').trim();
   const groups = (opts.groups ?? '').trim();

   const ids = [user, ...groups.split(',').map(s => s.trim())]
      .filter(s => /^\d+$/.test(s));

   if (!ids.length) return '';

   const names = await Promise.all(ids.map(nickForId));
   const text  = names.join(', ');

   if (!cls && !style) return text;
   const attrs = [cls ? `class="${cls}"` : '', style ? `style="${style}"` : ''].filter(Boolean).join(' ');
   return `<span ${attrs}>${text}</span>`;
}
