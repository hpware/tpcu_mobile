import assert from 'node:assert/strict';
import test from 'node:test';

import { initialForm, loginForm, shouldSignIn } from './login-form';

const start = initialForm('10001');
const saved = { type: 'autofill', username: '10001', password: 'demo' } as const;
const filled = loginForm(start, saved);

test('taking over before or after autofill stops automatic sign-in without erasing a filled password', () => {
  const focused = loginForm(start, { type: 'cancel' });
  assert.equal(loginForm(focused, saved).password, '');
  const visible = loginForm(filled, { type: 'cancel' });
  assert.equal(visible.password, saved.password);
  assert.equal(shouldSignIn(visible, null, false), false);
  assert.equal(shouldSignIn(loginForm(visible, { type: 'queue' }), null, false), true);
});

test('editing an ID before or after autofill leaves no saved password', () => {
  const change = { type: 'username', value: '10002' } as const;
  for (const result of [loginForm(loginForm(start, change), saved), loginForm(filled, change)]) {
    assert.equal(result.username, '10002');
    assert.equal(result.password, '');
    assert.equal(shouldSignIn(result, null, false), false);
  }
  assert.equal(loginForm(initialForm('10002'), saved).password, '');
});

test('delayed autofill cannot overwrite typed text or remount a field being edited', () => {
  for (const form of [start, filled]) {
    const typed = loginForm(form, { type: 'password', value: 'new' });
    assert.equal(loginForm(typed, saved).password, 'new');
    assert.equal(typed.fill === 'none', form.fill === 'none');
    assert.equal(shouldSignIn(typed, null, false), false);
  }
});

test('changing the ID discards a partially edited saved password', () => {
  const edited = loginForm(filled, { type: 'password', value: 'demo2' });
  assert.equal(edited.fill, 'modified');
  assert.equal(loginForm(edited, { type: 'username', value: '10002' }).password, '');
});

test('automatic sign-in requires an untouched saved form without a logout notice or manual code', () => {
  assert.equal(shouldSignIn(filled, null, false), true);
  assert.equal(shouldSignIn(filled, '已登出', false), false);
  assert.equal(shouldSignIn(filled, null, true), false);
  assert.equal(shouldSignIn(loginForm(filled, { type: 'cancel' }), null, false), false);
});

test('an early Go is consumed once and does not survive a change or manual fallback', () => {
  const queued = loginForm(filled, { type: 'queue' });
  assert.equal(shouldSignIn(queued, '已登出', false), true);
  assert.equal(shouldSignIn(queued, null, true), false);
  for (const action of [
    { type: 'cancel' }, { type: 'manual' }, { type: 'username', value: '10002' }, { type: 'password', value: 'new' },
  ] as const) {
    assert.equal(shouldSignIn(loginForm(queued, action), null, false), false);
  }
});
