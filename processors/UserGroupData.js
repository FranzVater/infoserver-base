/**
 * @desc  Returns a single field value from a usergroup record (name, descr, nickname, admin, isteam).
 * @args  -which <string>  Field name to retrieve.  [-ugid <int>  Usergroup ID (falls back to ?groups= URL param).]
 * @example  #[UserGroupData -which nickname -ugid $(groups)]#
 */
import { parseArgs } from '../lib/parseArgs.js';
import { queryOne } from '../lib/db.js';
import { esc } from '../lib/formHelper.js';

const ALLOWED = new Set(['name', 'descr', 'nickname', 'admin', 'isteam']);

export default async function UserGroupData(ctx, argsStr) {
   const opts = { which: '', ugid: '' };
   Object.assign(opts, parseArgs(argsStr, ctx.params ?? {}));

   const ugid = opts.ugid || ctx.params?.groups || '';
   if (!ugid || !ALLOWED.has(opts.which)) return '';

   const col = opts.which;
   const row = await queryOne(
      `SELECT ${col} FROM is_usergroups WHERE ugid = $1`, [ugid]);

   const val = row?.[col];
   if (val == null) return '';
   return esc(String(val));
}
