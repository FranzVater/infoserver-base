/**
 * @desc  Returns a localised text string by symbol, falling back to the -default value.
 * @args  -textsym <string>  Text symbol to look up.  [-default <string>  Fallback text.]  [-lang <string>  Language code override.]
 * @example  #[GetText -textsym ui_save -default Speichern]#
 */
import { parseArgs } from '../lib/parseArgs.js';

// Phase-1 stub: no strings table in DB yet.
// Returns opts.default. A real implementation would look up opts.textsym
// in a localised strings table using opts.lang (falling back to ctx.lang).
export default async function GetText(ctx, argsStr) {
   const opts = parseArgs(argsStr, ctx.params);
   return opts.default ?? '';
}
