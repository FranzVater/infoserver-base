/**
 * @desc  Builds a URL query string from selected current URL parameters.
 * @args  -which <string>  Comma- or space-separated list of parameter names to include.
 * @example  #[AddURLParameters -which id,group]#
 */
import { parseArgs } from '../lib/parseArgs.js';

export default async function AddURLParameters(ctx, argsStr) {
   const opts  = parseArgs(argsStr, ctx.params);
   const which = (opts.which ?? '').split(/[\s,]+/).filter(Boolean);
   const parts = [];
   for (const key of which) {
      const val = ctx.params?.[key];
      if (val !== undefined) parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(val)}`);
   }
   return parts.join('&');
}
