import test from 'node:test';
import assert from 'node:assert/strict';
import { expandCommands } from '../../lib/expand.js';

test('$(text:symbol) in Prozessor-Argumenten wird durch den Textbaustein ersetzt', async () => {
   assert.equal(await expandCommands('#[Text -value "$(text:no_such_symbol)"]#', { lang: 'en' }), '[no_such_symbol]');
});
