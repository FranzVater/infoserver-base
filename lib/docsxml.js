import { readFileSync } from 'node:fs';
import path from 'node:path';
import { config } from './config.js';

const DOCS_XML = path.join(config.instanceDir, 'siteadmin', 'config', 'docs.xml');

// Parse <doc suffix="..." processor="..." skin="..." pagetemplate="..."> entries in order.
// pagetemplate values are stored without .html suffix (consistent with DB).
function parseDocs(xmlPath) {
   let xml;
   try { xml = readFileSync(xmlPath, 'utf8'); }
   catch { return []; }

   const entries = [];
   const docRe = /<doc\s([^>]*)>/g;
   let m;
   while ((m = docRe.exec(xml)) !== null) {
      const attrs = m[1];
      const attr  = name => { const a = attrs.match(new RegExp(`${name}="([^"]*)"`)); return a ? a[1] : ''; };
      const suffix = attr('suffix');
      if (!suffix) continue;
      let pt = attr('pagetemplate');
      if (pt.endsWith('.html')) pt = pt.slice(0, -5);
      entries.push({
         regex:        new RegExp(suffix),
         processor:    attr('processor'),
         skin:         attr('skin'),
         pagetemplate: pt,
      });
   }
   return entries;
}

const entries = parseDocs(DOCS_XML);

// Match a URL path (e.g. "coop/works/de/wikipage/portal.todos/_wiki.html") against the entries.
// Returns { processor, skin, pagetemplate } of the first match, or null.
export function lookupDocsXml(urlPath) {
   const p = urlPath.startsWith('/') ? urlPath.slice(1) : urlPath;
   for (const e of entries) {
      if (e.regex.test(p)) return e;
   }
   return null;
}
