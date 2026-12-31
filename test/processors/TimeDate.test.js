import { test } from 'node:test';
import assert    from 'node:assert/strict';
import { makeCtx } from '../helpers/ctx.js';
import TimeDate    from '../../processors/TimeDate.js';

const ctx = makeCtx();

test('TimeDate: gibt String zurück', async () => {
   const html = await TimeDate(ctx, '-date 1 -time 0 -ts now');
   assert.equal(typeof html, 'string');
   assert.ok(html.length > 0);
});

test('TimeDate: Format enthält Jahreszahl', async () => {
   const html = await TimeDate(ctx, '-date 1 -time 0 -ts now');
   assert.ok(/202\d/.test(html), `Erwartet Jahr 202x in: ${html}`);
});

test('TimeDate: konkreter Unix-Timestamp formatiert korrekt', async () => {
   // 1717243200 = 2024-06-01 12:00:00 UTC
   const html = await TimeDate(ctx, '-ts 1717243200 -date 1 -time 0');
   assert.ok(html.includes('2024'), `Ausgabe: ${html}`);
   assert.ok(/\d{2}\.\d{2}\.2024/.test(html), `Erwartet dd.mm.2024 in: ${html}`);
});
