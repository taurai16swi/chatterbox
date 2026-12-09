import assert from 'node:assert/strict';
import test from 'node:test';
import { readJsonBody } from '../lib/supabase/request.ts';
import { isSignalPayload } from '../lib/supabase/call-signal.ts';

test('signal body permits a large offer but ordinary requests remain limited', async () => {
  const body = JSON.stringify({signalType:'offer', payload:{type:'offer',sdp:'x'.repeat(70_000)}});
  const request = () => new Request('http://localhost', {method:'POST', body});
  assert.equal(await readJsonBody(request()), null);
  const parsed = await readJsonBody(request(), 96_000);
  assert.equal(isSignalPayload(parsed.payload, parsed.signalType), true);
});
test('streaming bodies and declared lengths are bounded', async () => {
  const body = JSON.stringify({x:'a'.repeat(96_001)});
  assert.equal(await readJsonBody(new Request('http://localhost', {method:'POST',body}), 96_000), null);
  assert.equal(await readJsonBody(new Request('http://localhost', {method:'POST',body:'{}',headers:{'content-length':'96001'}}), 96_000), null);
});
test('SDP is capped in bytes and signal shapes cannot carry extra fields', () => {
  assert.equal(isSignalPayload({type:'offer',sdp:'x'.repeat(80_000)}, 'offer'), true);
  assert.equal(isSignalPayload({type:'offer',sdp:'é'.repeat(40_001)}, 'offer'), false);
  assert.equal(isSignalPayload({type:'answer',sdp:'ok',extra:'bad'}, 'answer'), false);
  assert.equal(isSignalPayload({candidate:'candidate',sdpMid:null,sdpMLineIndex:0}, 'candidate'), true);
  assert.equal(isSignalPayload({candidate:'candidate',sdpMid:null,sdpMLineIndex:-1}, 'candidate'), false);
});
