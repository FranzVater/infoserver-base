import test from 'node:test';
import assert from 'node:assert/strict';
import DocFiles from '../../processors/DocFiles.js';

const render = permissions => DocFiles({ lang: 'de', docdir: 'test.nofiles', url: '/x', permissions }, '');

test('DocFiles offers upload only with the upload right', async () => {
   assert.doesNotMatch(await render(1), /\/node\/files\/upload/);
   assert.match(await render(1 | 8), /\/node\/files\/upload/);
});
