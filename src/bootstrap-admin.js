// Create the owner only in an empty workspace. Never change an existing account.
const { blockedAccount } = require('./configs/environment');
const bcrypt = require('bcrypt');
const { pool } = require('./configs/db');

async function bootstrap() {
    const existing = await pool.query('SELECT 1 FROM users LIMIT 1');
    if (existing.rowCount) return;
    const email = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim();
    const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
    if (blockedAccount(email)) throw new Error('Use a non-demo owner email');
    if (!email || !password || password.length < 16 || Buffer.byteLength(password) > 72) {
        throw new Error('An empty workspace needs BOOTSTRAP_ADMIN_EMAIL and a generated password (16–72 bytes)');
    }
    const hash = await bcrypt.hash(password, 12);
    await pool.query(
        `INSERT INTO users (workspace_id, email, password_hash, role)
         SELECT 1, $1, $2, 'admin' WHERE NOT EXISTS (SELECT 1 FROM users)
         ON CONFLICT (email) DO NOTHING`,
        [email, hash]
    );
}

bootstrap().catch(error => {
    console.error('Workspace initialization failed:', error.message);
    process.exitCode = 1;
}).finally(() => pool.end());
