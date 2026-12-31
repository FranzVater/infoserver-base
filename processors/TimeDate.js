/**
 * @desc  Outputs the current or specified date/time formatted in German locale (dd.mm.yyyy / hh:mm:ss).
 * @args  [-date 0  Suppress date.]  [-time 1  Include time.]  [-ts <unix_timestamp>  Use specific timestamp instead of now.]
 * @example  #[TimeDate -date 1 -time 1]#
 */
import { parseArgs } from '../lib/parseArgs.js';

export default async function TimeDate(ctx, argsStr) {
   const opts = parseArgs(argsStr, ctx.params);
   const showDate = (opts.date ?? '1') !== '0';
   const showTime = (opts.time ?? '0') !== '0';
   const ts = opts.ts && opts.ts !== 'now'
      ? new Date(Number(opts.ts) * 1000)
      : new Date();

   const pad = n => String(n).padStart(2, '0');
   const parts = [];
   if (showDate) parts.push(`${pad(ts.getDate())}.${pad(ts.getMonth()+1)}.${ts.getFullYear()}`);
   if (showTime) parts.push(`${pad(ts.getHours())}:${pad(ts.getMinutes())}:${pad(ts.getSeconds())}`);
   return parts.join(' - ');
}
