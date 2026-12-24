const enc = new TextEncoder();
const ITERATIONS = 100000;
const LIFETIME = 7 * 86400;
const COOKIE = 'sonarate_session';
const paths = new Set(['/api/login','/api/register','/api/logout','/api/recover','/api/password','/api/delete-account','/api/me']);

export const authSchema = `
CREATE TABLE IF NOT EXISTS users (
 id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE, created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS auth_credentials (
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 password_hash TEXT NOT NULL, recovery_hash TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS auth_sessions (
 token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS auth_sessions_user ON auth_sessions(user_id);
CREATE TABLE IF NOT EXISTS auth_limits (
 key TEXT PRIMARY KEY, hits INTEGER NOT NULL, reset INTEGER NOT NULL
);`;

function random(n = 32) {
  return Array.from(crypto.getRandomValues(new Uint8Array(n)), b => b.toString(16).padStart(2,'0')).join('');
}
function hex(bytes) { return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2,'0')).join(''); }
async function digest(s) { return hex(await crypto.subtle.digest('SHA-256', enc.encode(s))); }
async function derive(password, salt) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({name:'PBKDF2', hash:'SHA-256', salt:enc.encode(salt), iterations:ITERATIONS}, key, 256));
}
async function hashPassword(password) {
  const salt = random(16);
  return 'pbkdf2-sha256$' + salt + '$' + await derive(password, salt);
}
function equal(a,b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i=0;i<a.length;i++) diff |= a.charCodeAt(i)^b.charCodeAt(i);
  return diff === 0;
}
async function verify(password, stored) {
  if (typeof password !== 'string' || password.length > 256) return false;
  const parts = typeof stored === 'string' ? stored.split('$') : [];
  const valid = parts.length === 3 && parts[0] === 'pbkdf2-sha256' && /^[a-f0-9]{32}$/.test(parts[1]) && /^[a-f0-9]{64}$/.test(parts[2]);
  const result = await derive(password, valid ? parts[1] : '00000000000000000000000000000000');
  return valid && equal(result, parts[2]);
}
function query(db, sql, ...args) { return db.prepare(sql).bind(...args); }
function response(data, status=200, cookie) {
  const headers = new Headers({'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
  if (cookie) headers.append('Set-Cookie',cookie);
  return new Response(JSON.stringify(data), {status,headers});
}
function cookieValue(req) {
  const matches = (req.headers.get('Cookie') || '').split(';').map(x=>x.trim()).filter(x=>x.startsWith(COOKIE+'='));
  if (matches.length !== 1) return null;
  const token = matches[0].slice(COOKIE.length+1);
  return /^[a-f0-9]{64}$/.test(token) ? token : null;
}
function cookie(req, token, age) {
  const secure = new URL(req.url).protocol === 'https:';
  return COOKIE+'='+token+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+age+(secure?'; Secure':'');
}
export async function current(req, db) {
  const token = cookieValue(req);
  if (!token) return null;
  const row = await query(db, 'SELECT u.id,u.username FROM auth_sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires>?', await digest(token), Date.now()).first();
  return row ? {id:row.id,username:row.username} : null;
}
async function session(req, db, id, expectedHash) {
  const token = random();
  const inserted = await query(db,'INSERT INTO auth_sessions(token_hash,user_id,expires) SELECT ?,user_id,? FROM auth_credentials WHERE user_id=? AND password_hash=? RETURNING token_hash',await digest(token),Date.now()+LIFETIME*1000,id,expectedHash).first();
  return inserted ? cookie(req,token,LIFETIME) : null;
}
async function limited(db, key, max) {
  const now = Date.now(), hashed = await digest(key);
  const row = await query(db,`INSERT INTO auth_limits(key,hits,reset) VALUES(?,1,?)
    ON CONFLICT(key) DO UPDATE SET hits=CASE WHEN reset<=? THEN 1 ELSE hits+1 END,
    reset=CASE WHEN reset<=? THEN excluded.reset ELSE reset END RETURNING hits`,hashed,now+900000,now,now).first();
  return row.hits > max;
}
function usernameOf(value) {
  if (typeof value !== 'string') return null;
  const name = value.trim().toLowerCase();
  return /^[a-z0-9_]{3,32}$/.test(name) ? name : null;
}
function goodPassword(p) { return typeof p === 'string' && p.length >= 12 && p.length <= 256; }
function makeRecovery() { return random(20).match(/.{1,8}/g).join('-'); }
export async function auth(req, db, path, body={}) {
  if (!paths.has(path)) return null;
  if (path === '/api/me') {
    if (req.method !== 'GET') return response({error:'Method not allowed'},405);
    return response({user:await current(req,db)});
  }
  if (req.method !== 'POST') return response({error:'Method not allowed'},405);
  body = body && typeof body === 'object' ? body : {};
  if (path === '/api/logout') {
    const token = cookieValue(req);
    if (token) await query(db,'DELETE FROM auth_sessions WHERE token_hash=?',await digest(token)).run();
    return response({user:null},200,cookie(req,'',0));
  }
  if(Math.random()<0.05){
    await db.prepare('DELETE FROM auth_limits WHERE reset<=?').bind(Date.now()).run()
    await db.prepare('DELETE FROM auth_sessions WHERE expires<=?').bind(Date.now()).run()
  }
  const username = usernameOf(body.username);
  // Cloudflare supplies CF-Connecting-IP at the trusted edge. Without it, use a shared fallback.
  const ip = req.headers.get('CF-Connecting-IP') || 'local';
  const accountKey = ['/api/password','/api/delete-account'].includes(path) ? (await current(req,db))?.id : username;
  if (await limited(db,'ip:'+ip,100) || await limited(db,'account:'+(accountKey || 'unknown'),15))
    return response({error:'Too many attempts. Try again later.'},429);
  if (path === '/api/register') {
    if (!username || !goodPassword(body.password)) return response({error:'Use a 3–32 character username and a 12–256 character password.'},400);
    const id = random(16), recovery = makeRecovery();
    const ph = await hashPassword(body.password), rh = await digest(recovery);
    const inserted = await query(db,'INSERT INTO users(id,username,created) VALUES(?,?,?) ON CONFLICT(username) DO NOTHING RETURNING id',id,username,Date.now()).first();
    if (!inserted) return response({error:'Username unavailable'},409);
    await query(db,'INSERT INTO auth_credentials(user_id,password_hash,recovery_hash) VALUES(?,?,?)',id,ph,rh).run();
    return response({user:{id,username},recovery},201,await session(req,db,id,ph));
  }
  if (path === '/api/login' || path === '/api/recover') {
    const row = username ? await query(db,`SELECT u.id,u.username,c.password_hash,c.recovery_hash FROM users u JOIN auth_credentials c ON c.user_id=u.id WHERE u.username=?`,username).first() : null;
    if (path === '/api/login') {
      if (!await verify(body.password,row?.password_hash)) return response({error:'Invalid credentials'},401);
      const issued = await session(req,db,row.id,row.password_hash);
      if (!issued) return response({error:'Invalid credentials'},401);
      return response({user:{id:row.id,username:row.username}},200,issued);
    }
    if (!goodPassword(body.password)) return response({error:'Use a 12–256 character password.'},400);
    if (!row || typeof body.recovery !== 'string' || body.recovery.length !== 44 || !equal(await digest(body.recovery),row.recovery_hash))
      return response({error:'Invalid recovery credentials'},401);
    const recovery = makeRecovery(), ph = await hashPassword(body.password);
    const changed = await query(db,'UPDATE auth_credentials SET password_hash=?,recovery_hash=? WHERE user_id=? AND recovery_hash=? RETURNING user_id',ph,await digest(recovery),row.id,row.recovery_hash).first();
    if (!changed) return response({error:'Invalid recovery credentials'},401);
    await query(db,'DELETE FROM auth_sessions WHERE user_id=?',row.id).run();
    return response({user:{id:row.id,username:row.username},recovery},200,await session(req,db,row.id,ph));
  }
  const user = await current(req,db);
  if (!user) return response({error:'Authentication required'},401);
  const cred = await query(db,'SELECT password_hash FROM auth_credentials WHERE user_id=?',user.id).first();
  if (!await verify(body.oldPassword,cred?.password_hash)) return response({error:'Invalid password'},401);
  if (path === '/api/delete-account') {
    await query(db,'DELETE FROM users WHERE id=?',user.id).run();
    return response({user:null},200,cookie(req,'',0));
  }
  if (!goodPassword(body.password)) return response({error:'Use a 12–256 character password.'},400);
  const recovery = makeRecovery();
  const ph = await hashPassword(body.password);
  const changed = await query(db,'UPDATE auth_credentials SET password_hash=?,recovery_hash=? WHERE user_id=? AND password_hash=? RETURNING user_id',ph,await digest(recovery),user.id,cred.password_hash).first();
  if (!changed) return response({error:'Invalid password'},401);
  await query(db,'DELETE FROM auth_sessions WHERE user_id=?',user.id).run();
  return response({user,recovery},200,await session(req,db,user.id,ph));
}
