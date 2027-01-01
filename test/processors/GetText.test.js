import test from 'node:test';
import assert from 'node:assert/strict';
import GetText from '../../processors/GetText.js';

test('GetText: unbekanntes Symbol liefert den Vorgabetext, HTML maskiert', async () => {
   assert.equal(await GetText({ lang: 'en' }, '-textsym no_such_symbol -default "<b>x</b>"'), '&lt;b&gt;x&lt;/b&gt;');
   assert.equal(await GetText({ lang: 'de' }, '-textsym no_such_symbol'), '[no_such_symbol]');
});
