/**
 * @desc  Sets a named page-scope variable to the given value for later retrieval by Variable.
 * @args  -id <string>  Variable name.  [-value <string>  Value to store.]
 * @example  #[VariableSet -id currentYear -value 2024]#
 */
import { parseArgs } from '../lib/parseArgs.js';

export default async function VariableSet(ctx, argsStr) {
   const opts = { id: '', value: '' };
   Object.assign(opts, parseArgs(argsStr, ctx.params ?? {}));

   if (opts.id) {
      if (!ctx.variables) ctx.variables = {};
      ctx.variables[opts.id] = opts.value;
   }
   return '';
}
