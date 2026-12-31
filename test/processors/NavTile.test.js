import { test } from 'node:test';
import assert    from 'node:assert/strict';
import { makeCtx } from '../helpers/ctx.js';
import NavTile     from '../../processors/NavTile.js';

const ctx = makeCtx();

test('NavTile: rendert Link mit href', async () => {
   const html = await NavTile(ctx, '-href /coop/works/de/wikipage/foo/_wiki.html -text Start -color blue');
   assert.ok(html.includes('href="/coop/works/de/wikipage/foo/_wiki.html"'));
   assert.ok(html.includes('Start'));
   assert.ok(html.includes('navtile_blue'));
});

test('NavTile: rendert ohne href (kein Link)', async () => {
   const html = await NavTile(ctx, '-text "Nur Text" -color green');
   assert.ok(!html.includes('<a '));
   assert.ok(html.includes('navtile_green'));
   assert.ok(html.includes('Nur Text'));
});

test('NavTile: \\n in text wird zu <br>', async () => {
   const html = await NavTile(ctx, '-text "Zeile1\\nZeile2"');
   assert.ok(html.includes('Zeile1<br>Zeile2'));
});

test('NavTile: auf _book-Seite leer', async () => {
   const bookCtx = makeCtx({ docfile: '_book.html' });
   const html = await NavTile(bookCtx, '-href /foo -text Test');
   assert.equal(html, '');
});

test('NavTile: ohne Argumente rendert leere Tile', async () => {
   const html = await NavTile(ctx, '');
   assert.ok(html.includes('navtile'));
   assert.ok(!html.includes('<a '));
});
