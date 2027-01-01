import test from 'node:test';
import assert from 'node:assert/strict';
import { replaceMailSection, mergePassword, checkMailValues } from '../../lib/mailConfig.js';

const values = { servers: 'smtp.example.org', ports: '587', username: 'u', password: 'p=w $&', from: 'a@example.org' };

test('replaceMailSection changes only [MailServer]', () => {
   const ini = '[PortalDatabase]\npassword=db\n\n[MailServer]\n# note\nservers=old\npassword=x\n\n[Auth]\nkey=1\n';
   const out = replaceMailSection(ini, values);
   assert.ok(out.startsWith('[PortalDatabase]\npassword=db\n\n[MailServer]\nservers=smtp.example.org\n'));
   assert.ok(out.includes('password=p=w $&\n'));
   assert.ok(out.includes('# note\n\n[Auth]\nkey=1\n'));
   assert.equal(out.match(/^servers=/mg).length, 1);
});

test('replaceMailSection adds a missing section', () => {
   assert.ok(replaceMailSection('[Auth]\nkey=1\n', values).includes('key=1\n\n[MailServer]\nservers=smtp.example.org'));
});

test('a stored password is only reused for the same server and user', () => {
   const stored = { ...values };
   const empty  = { ...values, password: '' };
   assert.equal(mergePassword(empty, stored).values.password, stored.password);
   assert.equal(mergePassword({ ...empty, servers: 'evil.example.org' }, stored).error, 'mail_err_password');
   assert.equal(mergePassword({ ...empty, username: 'other' }, stored).error, 'mail_err_password');
});

test('line breaks cannot add settings', () => {
   assert.equal(checkMailValues({ ...values, password: 'a\n[Auth]' }), 'mail_err_chars');
   assert.equal(checkMailValues(values), '');
});
