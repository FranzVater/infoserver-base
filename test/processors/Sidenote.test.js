import test from 'node:test';
import assert from 'node:assert/strict';
import Sidenote from '../../processors/Sidenote.js';

test('Sidenote keeps the whole text, including HTML and quotes', async () => {
   assert.equal(await Sidenote({}, 'Eine <span class="code">Notiz</span> mit "Zitat" -so'),
      '<div class="sidenote">Eine <span class="code">Notiz</span> mit "Zitat" -so</div>\n');
   assert.equal(await Sidenote({}, ''), '');
});
