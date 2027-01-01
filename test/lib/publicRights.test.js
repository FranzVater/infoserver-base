import test from 'node:test';
import assert from 'node:assert/strict';
import { publicDenied, withoutPublic } from '../../lib/docRights.js';

const user  = { privileges: [] };
const admin = { privileges: ['may_openfor_public'] };

test('Öffentlich nur mit may_openfor_public, Vorhandenes bleibt', () => {
   assert.equal(publicDenied({ audience: '1' }, null, user), true);
   assert.equal(publicDenied({ contribute: 1 }, { contribute: '2' }, user), true);
   assert.equal(publicDenied({ audience: '1' }, { audience: '1' }, user), false);
   assert.equal(publicDenied({ audience: '2' }, null, user), false);
   assert.equal(publicDenied({ audience: '1' }, null, { privileges: ['content_admin'] }), true);
   assert.equal(publicDenied({ audience: '1' }, null, admin), false);
   assert.deepEqual(withoutPublic({ audience: '1', publisher: '1002' }, user), { audience: '2', publisher: '1002' });
   assert.deepEqual(withoutPublic({ audience: '1' }, admin), { audience: '1' });
});
