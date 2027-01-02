import test from 'node:test';
import assert from 'node:assert/strict';
import PageFunctions from '../../processors/PageFunctions.js';

const render = permissions => PageFunctions({ lang: 'de', url: '/x/view.html?id=1', suffix: '', permissions, session: { privileges: [] } });

test('PageFunctions offers the editors only with write permission', async () => {
   assert.equal(await render(1), '');
   assert.match(await render(2), /editor=ace/);
   assert.match(await render(4), /editor=tinymce/);
});

test('PageFunctions: public pages set canEdit; properties need a doc entry', async () => {
   const page = extra => PageFunctions({ lang: 'de', url: '/x/index.html', suffix: '', session: { privileges: ['content_admin'] }, ...extra });
   assert.match(await page({ canEdit: true }), /editor=ace/);
   assert.doesNotMatch(await page({ canEdit: false }), /editor=ace/);
   assert.doesNotMatch(await page({ canEdit: true }), /properties\.html/);
   assert.match(await page({ canEdit: true, docInfo: { uuid: 'abc' } }), /properties\.html\?[^"]*uuid=abc/);
});
