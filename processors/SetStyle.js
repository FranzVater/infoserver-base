/**
 * @desc  Injects a CSS style block with the content supplied via the -style argument.
 * @args  -style <string>  CSS rules to inject.
 * @example  #[SetStyle -style body{background:#fff}]#
 */
import { parseArgs } from '../lib/parseArgs.js';

export default async function SetStyle(ctx, argsStr) {
   const opts = parseArgs(argsStr, ctx.params);
   const style = opts.style ?? '';
   return `<style>${style}</style>`;
}
