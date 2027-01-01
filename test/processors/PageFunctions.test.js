import test from 'node:test';
import assert from 'node:assert/strict';
import PageFunctions from '../../processors/PageFunctions.js';

const render = permissions => PageFunctions({ lang: 'de', url: '/x/view.html?id=1', suffix: '', permissions, session: { privileges: [] } });

test('PageFunctions offers the editors only with write permission', async () => {
   assert.equal(await render(1), '');
   assert.match(await render(2), /editor=ace/);
   assert.match(await render(4), /editor=tinymce/);
});
