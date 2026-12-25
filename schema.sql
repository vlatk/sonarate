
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
);
CREATE TABLE IF NOT EXISTS notices (
 id TEXT PRIMARY KEY, reply TEXT NOT NULL, message TEXT NOT NULL, created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS posts (
 id TEXT PRIMARY KEY, owner TEXT REFERENCES users(id) ON DELETE CASCADE NOT NULL,
 kind TEXT NOT NULL, ref TEXT NOT NULL, body TEXT NOT NULL, ts INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_posts_sort ON posts(ts DESC);
CREATE INDEX IF NOT EXISTS idx_posts_owner ON posts(owner,kind);
CREATE INDEX IF NOT EXISTS idx_posts_ref ON posts(ref);
CREATE TRIGGER IF NOT EXISTS clean_posts AFTER DELETE ON posts BEGIN
 DELETE FROM posts WHERE ref=OLD.id AND kind IN ('comment','like','entry');
END;
CREATE TRIGGER IF NOT EXISTS clean_users BEFORE DELETE ON users BEGIN
 DELETE FROM posts WHERE kind='follow' AND ref=OLD.username;
END;
CREATE TABLE IF NOT EXISTS community_drafts (
 owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 track TEXT NOT NULL, data TEXT NOT NULL, updated INTEGER NOT NULL,
 PRIMARY KEY(owner,track)
);
CREATE TABLE IF NOT EXISTS community_reports (
 id TEXT PRIMARY KEY, post_id TEXT NOT NULL, reporter TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 reason TEXT NOT NULL, created INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'open',
 UNIQUE(post_id,reporter)
);
CREATE INDEX IF NOT EXISTS idx_community_reports_created ON community_reports(created DESC);
CREATE TABLE IF NOT EXISTS community_blocks (
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 reason TEXT NOT NULL, created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS community_limits (
 key TEXT PRIMARY KEY, hits INTEGER NOT NULL, reset INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_community_limits_reset ON community_limits(reset);
