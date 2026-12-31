/**
 * @desc  Returns the value of a named page-scope variable, falling back to the -value default.
 * @args  -id <string>  Variable name.  [-value <string>  Default value if variable is not set.]
 * @example  #[Variable -id currentYear -value 2024]#
 */
import { parseArgs } from '../lib/parseArgs.js';

export default async function Variable(ctx, argsStr) {
   const opts = { id: '', value: '' };
   Object.assign(opts, parseArgs(argsStr, ctx.params ?? {}));

   if (!opts.id) return '';

   const vars = ctx.variables ?? {};
   if (Object.prototype.hasOwnProperty.call(vars, opts.id)) {
      return vars[opts.id];
   }
   return opts.value;
}
