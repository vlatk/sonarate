import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { auth, current, authSchema } from '../server/auth.mjs';

function database() {
  const sql = new DatabaseSync(':memory:');
  sql.exec('PRAGMA foreign_keys=ON;'+authSchema);
  return {prepare(statement) {
    return {bind(...args) {
      return {
        async first() { return sql.prepare(statement).get(...args) ?? null; },
        async run() { return sql.prepare(statement).run(...args); }
      };
    }};
  }};
}
function request(path, cookie, method='POST') {
  return new Request('http://localhost'+path,{method,headers:cookie?{Cookie:cookie}:{}});
}
test('registration, session, password change, recovery and deletion', async () => {
  const db=database();
  const call=(path,body,cookie)=>auth(request(path,cookie),db,path,body);
  const registered=await call('/api/register',{username:'Alice',password:'a long test password'});
  assert.equal(registered.status,201);
  const {user,recovery}=await registered.json();
  const cookie=registered.headers.get('set-cookie').split(';')[0];
  assert.match(registered.headers.get('set-cookie'),/HttpOnly/);
  assert.deepEqual(await current(request('/api/me',cookie,'GET'),db),user);
  assert.equal((await call('/api/login',{username:'alice',password:'incorrect'})).status,401);
  const changed=await call('/api/password',{oldPassword:'a long test password',password:'another long password'},cookie);
  assert.equal(changed.status,200);
  assert.equal(await current(request('/api/me',cookie,'GET'),db),null);
  assert.equal((await call('/api/recover',{username:'alice',recovery,password:'yet another password'})).status,401);
  const next=await changed.json();
  const recovered=await call('/api/recover',{username:'alice',recovery:next.recovery,password:'yet another password'});
  assert.equal(recovered.status,200);
  assert.equal((await call('/api/recover',{username:'alice',recovery:next.recovery,password:'yet another password'})).status,401);
  const fresh=recovered.headers.get('set-cookie').split(';')[0];
  assert.equal((await call('/api/delete-account',{oldPassword:'yet another password'},fresh)).status,200);
  assert.equal(await current(request('/api/me',fresh,'GET'),db),null);
});
