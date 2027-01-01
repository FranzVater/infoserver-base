import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import os   from 'node:os';
import path from 'node:path';
import { config } from '../../lib/config.js';
import LangSwitch from '../../processors/LangSwitch.js';

let dir, saved;
before(() => {
   dir = mkdtempSync(path.join(os.tmpdir(), 'langswitch-'));
   for (const f of ['de/site/index.html', 'en/site/index.html', 'de/only/_wiki.html']) {
      mkdirSync(path.join(dir, path.dirname(f)), { recursive: true });
      writeFileSync(path.join(dir, f), '');
   }
   saved = config.workbase;
   config.workbase = dir;
});
after(() => { config.workbase = saved; rmSync(dir, { recursive: true, force: true }); });

const ctx = (url, docdir, docfile) => ({ url, docdir, docfile });

test('links to the same page in the other language', () => {
   const html = LangSwitch(ctx('/coop/public/de/pages/site/index.html', 'site', 'index.html'));
   assert.match(html, /<span aria-current="true">DE<\/span>/);
   assert.match(html, /href="\/coop\/public\/en\/pages\/site\/index\.html"/);
});

test('keeps the query and changes its lang parameter, escaped', () => {
   const html = LangSwitch(ctx('/coop/public/en/pages/site/index.html?a="<&lang=en', 'site', 'index.html'));
   assert.match(html, /\/de\/pages\/site\/index\.html\?a=&quot;&lt;&amp;lang=de"/);
});

test('empty without a second language or outside page URLs', () => {
   assert.equal(LangSwitch(ctx('/coop/works/de/wikipage/only/_wiki.html', 'only', '_wiki.html')), '');
   assert.equal(LangSwitch(ctx('/node/login', 'site', 'index.html')), '');
});
