/**
 * @desc  Returns the HTML-escaped value of a named URL parameter, falling back to a default.
 * @args  -which <string>  Parameter name to read.  [-default <string>  Fallback value.]
 * @example  #[URLParameterText -which backto -default _wiki.html]#
 */
import { parseArgs } from '../lib/parseArgs.js';
import { esc }       from '../lib/formHelper.js';

// The value comes from the URL: escaped, so a link cannot put HTML or script into the page.

export default async function URLParameterText(ctx, argsStr) {
   const urlParams = ctx.params ?? {};
   const opts = parseArgs(argsStr, urlParams);
   const key = opts.which ?? '';
   if (key && urlParams[key] != null) {
      return esc(String(urlParams[key]));
   }
   return esc(opts.default ?? '');
}
