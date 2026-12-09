import assert from 'node:assert/strict';
import test from 'node:test';
import { isStaleCallSession, isStartingOutgoingCall } from '../lib/supabase/call-session.ts';

test('a delayed ringing snapshot cannot roll an accepted call backward', () => {
  assert.equal(isStaleCallSession({id:'a',status:'accepted'}, {id:'a',status:'ringing'}), true);
  assert.equal(isStaleCallSession({id:'a',status:'accepted'}, {id:'a',status:'ended'}), false);
  assert.equal(isStaleCallSession({id:'a',status:'accepted'}, {id:'b',status:'ringing'}), false);
  assert.equal(isStaleCallSession(null, {id:'a',status:'ringing'}), false);
});
test('fast acceptance does not treat the outgoing call as orphaned', () => {
  const call = {caller_id:'alice',conversation_id:'chat',status:'accepted'};
  assert.equal(isStartingOutgoingCall(null, 'chat', call, 'alice'), true);
  assert.equal(isStartingOutgoingCall(null, 'chat', {...call,status:'ringing'}, 'alice'), true);
  assert.equal(isStartingOutgoingCall(null, 'chat', {...call,status:'ended'}, 'alice'), false);
  assert.equal(isStartingOutgoingCall(null, 'other', call, 'alice'), false);
  assert.equal(isStartingOutgoingCall(null, 'chat', call, 'bob'), false);
  assert.equal(isStartingOutgoingCall('a', 'chat', call, 'alice'), false);
});
