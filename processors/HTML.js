/**
 * @desc  Outputs raw HTML passed via the -text argument without any escaping.
 * @args  -text <string>  HTML snippet to emit verbatim.
 * @example  #[HTML -text <hr>]#
 */
import { parseArgs } from '../lib/parseArgs.js';

export default async function HTML(ctx, argsStr) {
   const opts = parseArgs(argsStr, ctx.params);
   return opts.text ?? '';
}
