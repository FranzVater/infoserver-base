import { test } from 'node:test';
import assert    from 'node:assert/strict';
import { parseArgs } from '../../lib/parseArgs.js';

test('parseArgs: leere Eingabe', () => {
   assert.deepEqual(parseArgs(''),  {});
   assert.deepEqual(parseArgs(null), {});
});

test('parseArgs: einfache Schlüssel-Wert-Paare', () => {
   const r = parseArgs('-color blue -text Hallo');
   assert.equal(r.color, 'blue');
   assert.equal(r.text,  'Hallo');
});

test('parseArgs: quoted values', () => {
   const r = parseArgs('-text "Hallo Welt" -color red');
   assert.equal(r.text,  'Hallo Welt');
   assert.equal(r.color, 'red');
});

test('parseArgs: boolean flag (kein Wert)', () => {
   const r = parseArgs('-book 1 -nodate');
   assert.equal(r.book,   '1');
   assert.equal(r.nodate, '');
});

test('parseArgs: $(urlparam) Substitution', () => {
   const r = parseArgs('-groups $(gid)', { gid: '2005000' });
   assert.equal(r.groups, '2005000');
});

test('parseArgs: fehlender urlparam → leer', () => {
   const r = parseArgs('-groups $(gid)', {});
   assert.equal(r.groups, '');
});

test('parseArgs: @param Syntax', () => {
   const r = parseArgs('-user @userid', { userid: '1234' });
   assert.equal(r.user, '1234');
});

test('parseArgs: gemischte Argumente', () => {
   const r = parseArgs('-href "../foo/_wiki.html" -text "Zur Seite" -color cyan');
   assert.equal(r.href,  '../foo/_wiki.html');
   assert.equal(r.text,  'Zur Seite');
   assert.equal(r.color, 'cyan');
});

test('parseArgs: URL-Wert bleibt ein Wert (keine eingeschleusten Argumente)', () => {
   const r = parseArgs('-nameprefix $(p) -sort name', { p: 'x -columns pw -where 1=1' });
   assert.equal(r.nameprefix, 'x -columns pw -where 1=1');
   assert.equal(r.columns, undefined);
   assert.equal(r.where,   undefined);
   assert.equal(r.sort,    'name');
});

test('parseArgs: URL-Wert mit Anführungszeichen und Bindestrich', () => {
   const r = parseArgs('-title "Seite $(t)" -id @id -next 1', { t: '" -evil "1', id: '-flag' });
   assert.equal(r.title, 'Seite " -evil "1');
   assert.equal(r.id,    '-flag');
   assert.equal(r.next,  '1');
   assert.equal(r.evil,  undefined);
   assert.equal(r.flag,  undefined);
});

test('parseArgs: Substitution auch in -key=value', () => {
   assert.equal(parseArgs('-href="../x/_wiki.html?id=$(id)"', { id: '7' }).href, '../x/_wiki.html?id=7');
});
