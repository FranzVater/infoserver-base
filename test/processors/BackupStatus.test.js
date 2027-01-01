import test from 'node:test';
import assert from 'node:assert/strict';
import { backupWarnings } from '../../processors/BackupStatus.js';

const now = Date.parse('2027-01-02T12:00:00Z');

test('backupWarnings', () => {
   const fine = { ok: true, remote: 'ok', backups: [{ time: '2027-01-02T02:30:00Z' }] };
   assert.deepEqual(backupWarnings(fine, now), []);
   assert.deepEqual(backupWarnings({ ok: false, remote: 'none', backups: [] }, now),
      ['backup_warn_failed', 'backup_warn_old', 'backup_warn_local']);
   assert.deepEqual(backupWarnings({ ...fine, remote: 'failed' }, now), ['backup_warn_remote']);
});
