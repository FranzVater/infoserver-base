import test from 'node:test';
import assert from 'node:assert/strict';
import { rightsForNewPage, allowedGroups } from '../../lib/docRights.js';

const user = { userid: '1002', groups: ['1002', '1', '2', '3', '2005010'] };

test('the creator of a page can change its properties', () => {
   assert.equal(rightsForNewPage({ owner: '1002', audience: '1002' }, user).owner, '1002');
   assert.equal(rightsForNewPage({ owner: '2005010' }, user).owner, '2005010');   // member of the owner group
   const r = rightsForNewPage({ owner: '2005020', contribute: '2005010', audience: '2' }, user);
   assert.deepEqual([r.owner, r.contribute, r.audience, r.observer, r.publisher],
      ['1002', '2005010', '2', '2005020', '2005020']);                               // old owner keeps access
   assert.equal(rightsForNewPage({ owner: '2005020' }, user).contribute, '2005020');
});

test('owners only pick their own groups, and nobody anonymous may write', () => {
   assert.ok(!allowedGroups('audience', user, null).includes('1'));
   assert.ok(allowedGroups('audience', { ...user, privileges: ['may_openfor_public'] }, null).includes('1'));
   assert.ok(allowedGroups('audience', user, '1').includes('1'));                   // already public stays
   assert.ok(!allowedGroups('contribute', user, null).includes('1'));
   assert.ok(!allowedGroups('upload', user, null).includes('3'));
   assert.ok(!allowedGroups('contribute', user, null).includes('2005000'));
   assert.ok(allowedGroups('contribute', user, '2005000').includes('2005000'));     // current value stays
});
