/**
 * @desc  Lists HTML files in a doc's subdirectory as navigation links, filtered by optional pattern args.
 * @args  [-subdir <string>  Subdirectory within the doc folder.]  [-pattern <regex>  Filename include pattern.]  [-notpattern <regex>  Filename exclude pattern.]  [-guipage <string>  Processing segment (default: wikipage).]
 * @example  #[WikiFolderIndex -pattern ^[^_] -guipage wikipage]#
 */
import { readdir } from 'fs/promises';
import path from 'path';
import { parseArgs } from '../lib/parseArgs.js';
import { config } from '../lib/config.js';

export default async function WikiFolderIndex(ctx, argsStr) {
   const opts = parseArgs(argsStr, ctx.params);
   const subdir    = opts.subdir    ?? '';
   const pattern   = new RegExp(opts.pattern    ?? '.*');
   const notpat    = opts.notpattern ? new RegExp(opts.notpattern) : null;
   const guipage   = opts.guipage   ?? 'wikipage';
   const { lang, docdir } = ctx;

   const baseDir = path.join(config.workbase, lang, docdir, subdir);
   let files;
   try {
      files = await readdir(baseDir);
   } catch {
      return '';
   }

   files = files
      .filter(f => !f.startsWith('_') && !f.startsWith('.'))
      .filter(f => pattern.test(f))
      .filter(f => !notpat || !notpat.test(f))
      .sort();

   const urlBase = `/coop/works/${lang}/${guipage}/${docdir}${subdir ? '/' + subdir : ''}`;
   let out = '<table>\n';
   for (const f of files) {
      const href = `${urlBase}/${f}`;
      out += `<tr><td><a href="${href}">${f}</a></td></tr>\n`;
   }
   out += '</table>\n';
   return out;
}
