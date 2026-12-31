import { test, beforeEach } from 'node:test';
import assert               from 'node:assert/strict';
import { makeCtx, makeAnonCtx } from '../helpers/ctx.js';
import { setRow, resetMocks }   from '../helpers/db-mock.js';
import DocLink                  from '../../processors/DocLink.js';

beforeEach(() => resetMocks());

test('DocLink: rendert Link wenn Zugriff erlaubt', async () => {
   // checkAccess liest is_docs per queryOne — Zeile zurückgeben = Zugriff ok
   setRow({ audience: 2005000, contribute: 0, owner: 2005000, publisher: 2005000, observer: 0 });
   const ctx  = makeCtx();
   const html = await DocLink(ctx, '-href /coop/works/de/wikipage/portal.admin.index/_wiki.html -title Administration -class doclink');
   assert.ok(html.includes('Administration'));
   assert.ok(html.includes('doclink'));
});

test('DocLink: leer wenn is_docs-Eintrag fehlt (kein Zugriff)', async () => {
   setRow(null);  // queryOne gibt null → nopermission
   const ctx  = makeCtx();
   const html = await DocLink(ctx, '-href /coop/works/de/wikipage/geheim/_wiki.html -title Geheim');
   assert.equal(html, '');
});

test('DocLink: leer bei anonyem User (kein is_docs-Eintrag)', async () => {
   setRow(null);
   const ctx  = makeAnonCtx();
   const html = await DocLink(ctx, '-href /coop/works/de/wikipage/foo/_wiki.html -title Foo');
   assert.equal(html, '');
});

test('DocLink: -groups Filter — leer wenn User nicht Mitglied', async () => {
   const ctx  = makeCtx({ session: { userid: 1234, groups: ['1234'], privileges: [] } });
   const html = await DocLink(ctx, '-href /foo -title Foo -groups 9999999');
   assert.equal(html, '');
});

test('DocLink: -groups Filter — zeigt Link wenn Gruppe passt', async () => {
   setRow({ audience: 2005000, contribute: 0, owner: 2005000, publisher: 2005000, observer: 0 });
   const ctx  = makeCtx({ session: { userid: 1234, groups: ['2005000'], privileges: [] } });
   const html = await DocLink(ctx, '-href /coop/works/de/wikipage/x/_wiki.html -title X -groups 2005000');
   assert.ok(html.includes('X'));
});

test('DocLink: externe URL ohne Zugriffscheck', async () => {
   const ctx  = makeCtx();
   const html = await DocLink(ctx, '-href https://example.com -title Extern');
   assert.ok(html.includes('https://example.com'));
   assert.ok(html.includes('Extern'));
});

test('DocLink: auf _book-Seite leer', async () => {
   const ctx  = makeCtx({ docfile: '_book.html' });
   const html = await DocLink(ctx, '-href /foo -title Foo');
   assert.equal(html, '');
});
