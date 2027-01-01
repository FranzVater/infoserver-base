/**
 * @desc  Returns a localised text (is_texts) by symbol, HTML-escaped.
 * @args  -textsym <string>  Text symbol to look up.  [-default <string>  Fallback text.]  [-lang <string>  Language code override.]
 * @example  #[GetText -textsym ui_back]#
 */
import { parseArgs } from '../lib/parseArgs.js';
import { t }         from '../lib/texts.js';
import { esc }       from '../lib/formHelper.js';

export default async function GetText(ctx, argsStr) {
   const opts = parseArgs(argsStr, ctx.params);
   if (!opts.textsym) return esc(opts.default ?? '');
   return esc(t(opts.textsym, opts.lang ?? ctx.lang ?? 'de', opts.default));
}
