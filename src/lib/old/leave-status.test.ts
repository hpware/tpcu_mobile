/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { leaveGroup, reviewTone } from '@/lib/old/leave-status';
import type { LeaveEntry } from '@/lib/old/parsers';

const leave = (teacherStatus: string, officerStatus = '', actionStatus = ''): LeaveEntry => ({
  barcode: 'B1',
  reason: '事假',
  applyDate: '1151201',
  startDate: '1151201',
  endDate: '1151201',
  periods: '2',
  teacherStatus,
  teacherNote: '',
  officerStatus,
  officerNote: '',
  actionStatus,
  deleteArgs: null,
});

test('leaveGroup reads the latest reviewer', () => {
  assert.equal(leaveGroup(leave('待核准')), 'pending');
  assert.equal(leaveGroup(leave('')), 'pending'); // siw "/" before anyone reviews
  assert.equal(leaveGroup(leave('已核准')), 'approved');
  assert.equal(leaveGroup(leave('不核准')), 'rejected');
  assert.equal(leaveGroup(leave('已核准', '待核准')), 'pending');
  assert.equal(leaveGroup(leave('已核准', '不核准')), 'rejected');
  assert.equal(leaveGroup(leave('已核准', '', '作廢')), 'void');
});

test('reviewTone agrees with leaveGroup (不核准 is not green)', () => {
  assert.equal(reviewTone('不核准'), 'destructive');
  assert.equal(reviewTone('已核准'), 'success');
  assert.equal(reviewTone('待核准'), 'secondary');
  assert.equal(reviewTone(''), 'secondary');
});

test('退回 reads as rejected, 未核准 as not yet reviewed', () => {
  assert.equal(leaveGroup(leave('退回')), 'rejected');
  assert.equal(reviewTone('退回'), 'destructive');
  assert.equal(leaveGroup(leave('尚未核准')), 'pending');
});
