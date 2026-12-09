// Disposable, local-only API smoke test. Never run against a hosted Supabase.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createServerClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import nextEnv from '@next/env';

nextEnv.loadEnvConfig(process.cwd());
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const adminUrl = process.env.SUPABASE_URL;
const pub = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
function local(value) {
  try { return ['localhost','127.0.0.1','::1','[::1]'].includes(new URL(value).hostname); } catch { return false; }
}
if (!local(url) || !local(adminUrl) || new URL(url).origin !== new URL(adminUrl).origin || !pub || !secret) {
  throw new Error('Smoke test requires matching loopback Supabase URLs and local keys. Refusing to run.');
}
const admin = createClient(adminUrl, secret, {auth:{persistSession:false,autoRefreshToken:false}});
const created = [];
let conversationId;
let server;
const channels = [];
const port = 32000 + Math.floor(Math.random() * 20000);
const base = `http://127.0.0.1:${port}`;
async function makeUser(i) {
  const tag = randomBytes(8).toString('hex');
  const email = `smoke-${tag}@example.test`;
  const password = randomBytes(24).toString('hex');
  const {data,error} = await admin.auth.admin.createUser({email,password,email_confirm:true,user_metadata:{display_name:`Smoke ${i} ${tag}`}});
  if (error || !data.user) throw new Error(`Could not create disposable user ${i}: ${error?.message}`);
  created.push(data.user.id);
  const cookies = new Map();
  const client = createServerClient(url, pub, {cookies:{getAll:()=>[...cookies].map(([name,value])=>({name,value})),setAll:(items)=>items.forEach(({name,value})=>cookies.set(name,value))}});
  const signed = await client.auth.signInWithPassword({email,password});
  if (signed.error) throw new Error(`Disposable user sign-in failed: ${signed.error.message}`);
  await client.realtime.setAuth(signed.data.session?.access_token);
  return {id:data.user.id, client, cookie:[...cookies].map(([name,value])=>`${name}=${value}`).join('; ')};
}
async function watchCalls(user) {
  const events = [];
  const channel = user.client.channel(`smoke-${randomBytes(8).toString('hex')}`)
    .on('postgres_changes', {event:'*',schema:'public',table:'call_sessions'}, (payload) => events.push(payload.new));
  channels.push({client:user.client,channel});
  await new Promise((resolve,reject) => {
    const timer=setTimeout(()=>reject(new Error('Realtime subscription timed out')),12_000);
    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') { clearTimeout(timer); resolve(); }
      else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') { clearTimeout(timer); reject(new Error(`Realtime ${status}`)); }
    });
  });
  return async (id,status) => {
    for (let i=0;i<40;i++) {
      if (events.some(event => event.id === id && event.status === status)) return;
      await new Promise(resolve=>setTimeout(resolve,250));
    }
    throw new Error(`Realtime did not deliver ${status} call event`);
  };
}
async function request(path, user, method='GET', body) {
  const r = await fetch(base+path,{method,headers:{...(user?{cookie:user.cookie}:{}),...(body?{'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
  const data = await r.json().catch(()=>({}));
  return {status:r.status,data};
}
try {
  // Production build must exist; server is started only on a random local port.
  server = spawn(process.execPath, ['node_modules/next/dist/bin/next','start','-p',String(port)], {stdio:['ignore','pipe','pipe'],windowsHide:true});
  let started = false;
  for (let i=0;i<80;i++) {
    if (server.exitCode !== null) throw new Error('The local test server failed to start.');
    try { const r=await fetch(base+'/'); if (r.ok) { started=true; break; } } catch {}
    await new Promise(resolve=>setTimeout(resolve,250));
  }
  if (!started) throw new Error('The local test server did not become ready.');
  const a = await makeUser(1), b = await makeUser(2), c = await makeUser(3);
  const [user_a_id,user_b_id] = [a.id,b.id].sort();
  const contact = await admin.from('contacts').insert({user_a_id,user_b_id});
  if (contact.error) throw new Error(`Could not create disposable contact: ${contact.error.message}`);
  let result = await request('/api/v1/calls/ice',null);
  assert.equal(result.status,401,'ICE requires authentication');
  result = await request('/api/v1/calls/ice',a);
  assert.equal(result.status,200,'signed-in ICE works');
  assert.ok(result.data.iceServers.length >= 1);
  result = await request('/api/v1/conversations',a,'POST',{otherUserId:b.id});
  assert.equal(result.status,200,'direct conversation created');
  conversationId = result.data.conversationId;
  result = await request(`/api/v1/conversations/${conversationId}/messages`,c);
  assert.equal(result.status,404,'outsider cannot read messages');
  const observeCaller = await watchCalls(a);
  const observeCallee = await watchCalls(b);
  result = await request('/api/v1/calls',a,'POST',{conversationId,mediaKind:'audio'});
  assert.equal(result.status,201,'caller starts audio call');
  const callId = result.data.call.id;
  await observeCallee(callId,'ringing');
  result = await request(`/api/v1/calls/${callId}/signals`,a,'POST',{signalType:'offer',payload:{type:'offer',sdp:'v=0\r\n'+'a'.repeat(20_000)}});
  assert.equal(result.status,201,'large offer passes');
  result = await request(`/api/v1/calls/${callId}/signals`,c);
  assert.equal(result.status,200);
  assert.equal(result.data.signals.length,0,'outsider cannot read signaling');
  result = await request(`/api/v1/calls/${callId}/signals`,c,'POST',{signalType:'candidate',payload:{candidate:'fake',sdpMid:null,sdpMLineIndex:0}});
  assert.equal(result.status,404,'outsider cannot send signaling');
  result = await request(`/api/v1/calls/${callId}`,b,'PATCH',{action:'accept'});
  assert.equal(result.status,200,'callee accepts');
  await observeCaller(callId,'accepted');
  result = await request(`/api/v1/calls/${callId}/signals`,b);
  assert.equal(result.data.signals.length,1,'callee reads offer');
  result = await request(`/api/v1/calls/${callId}/signals`,b,'POST',{signalType:'answer',payload:{type:'answer',sdp:'v=0\r\n'}});
  assert.equal(result.status,201,'callee sends answer');
  result = await request(`/api/v1/calls/${callId}`,a,'PATCH',{action:'end'});
  assert.equal(result.status,200,'caller ends call');
  console.log('Local authenticated API smoke passed: ringing and acceptance events, offer/answer, large SDP, outsider denial and hangup. Media was not tested.');
} finally {
  if (server) server.kill();
  for (const {client,channel} of channels) await client.removeChannel(channel);
  let cleanupFailed = false;
  if (conversationId) { const {error} = await admin.from('conversations').delete().eq('id',conversationId); if (error) {console.error('Could not delete disposable conversation:',error.message); cleanupFailed=true;} }
  for (const id of created) { const {error} = await admin.auth.admin.deleteUser(id); if (error) {console.error('Could not delete disposable test user:',error.message); cleanupFailed=true;} }
  if (cleanupFailed) { console.error('Some test data may remain; inspect disposable smoke accounts.'); process.exitCode=1; }
  else if (created.length) console.log('Disposable test data removed.');
}
