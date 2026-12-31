/**
 * @desc  Returns the value of a named URL parameter, falling back to a default.
 * @args  -which <string>  Parameter name to read (alias: -id).  [-default <string>  Fallback value.]
 * @example  #[URLParameter -which id -default 0]#
 */
import { parseArgs } from '../lib/parseArgs.js';
import { esc }       from '../lib/formHelper.js';

// The value comes from the URL: escaped, so a link cannot put HTML or script into the page.

export default async function URLParameter(ctx, argsStr) {
   const opts = parseArgs(argsStr, ctx.params);
   const key  = opts.which ?? opts.id ?? '';
   const def  = opts.default ?? '';
   return esc(String(ctx.params?.[key] ?? def));
}
