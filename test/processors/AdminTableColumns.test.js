// Die Spalten, die die mitgelieferten Seiten anfordern, müssen erlaubt sein
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';

const DOCS = new URL('../../works/content/de/', import.meta.url);
const CALL = /#\[(\w+AdminTable)\b[^\]]*?-columns\s+"([^"]*)"/g;

test('admin pages only request allowed columns', async () => {
   let checked = 0;
   for (const doc of readdirSync(DOCS)) {
      const page = new URL(`${doc}/_wiki.html`, DOCS);
      if (!existsSync(page)) continue;
      for (const [, name, columns] of readFileSync(page, 'utf8').matchAll(CALL)) {
         const proc = (await import(`../../processors/${name}.js`)).default;
         const ctx  = { lang: 'de', params: {}, session: { privileges: ['group_admin'] } };
         const out  = await proc(ctx, `-columns "${columns}"`);
         assert.ok(!out.includes('Spalte nicht erlaubt'), `${doc}: ${out.match(/Spalte nicht erlaubt:[^<]*/)?.[0]}`);
         checked++;
      }
   }
   assert.ok(checked > 0);
});
