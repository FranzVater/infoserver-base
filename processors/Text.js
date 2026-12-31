/**
 * @desc  Outputs the -value or -text argument HTML-escaped as plain text.
 * @args  -value <string>  Text to output (alias: -text).
 * @example  #[Text -value Hallo Welt]#
 */
import { parseArgs } from '../lib/parseArgs.js';
export default async function Text(ctx, argsStr) {
   const opts = parseArgs(argsStr, ctx.params);
   const val  = opts.value ?? opts.text ?? '';
   return val.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}
