/**
 * @desc  Outputs meta tags with the current processor, page template, and skin names.
 * @args  [-format meta  Output format (default: meta).]
 * @example  #[GetProcessingInfo -format meta]#
 */
export default async function GetProcessingInfo(ctx, argsStr) {
   const format = argsStr?.match(/-format\s+(\S+)/)?.[1] ?? 'meta';
   if (format !== 'meta') return '';
   let ret = '';
   ret += `      <meta name="viProcessor" content="${ctx.viProcessor ?? 'NOTSET'}">\n`;
   ret += `      <meta name="viPageTemplate" content="${ctx.pagetemplate ?? 'NOTSET'}">\n`;
   ret += `      <meta name="viSkin" content="${ctx.skin ?? 'NOTSET'}">\n`;
   return ret;
}
