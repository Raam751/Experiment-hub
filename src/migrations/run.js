const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const { pool } = require('../configs/db');

async function ensureMigrationsTable(client) {
    await client.query(`
        CREATE TABLE IF NOT EXISTS schema_migrations (
            filename VARCHAR(255) PRIMARY KEY,
            applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
    `);
}

async function getAppliedMigrations(client) {
    const result = await client.query('SELECT filename FROM schema_migrations ORDER BY filename');
    return new Set(result.rows.map(r => r.filename));
}

async function connectWithRetry(maxRetries = 5) {
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
        try {
            const client = await pool.connect();
            return client;
        } catch (err) {
            console.error(`Connection attempt ${attempt}/${maxRetries} failed: ${err.message}`);
            if (attempt === maxRetries) throw err;
            const delay = attempt * 3000;
            console.log(`Retrying in ${delay / 1000}s...`);
            await new Promise(r => setTimeout(r, delay));
        }
    }
}

async function runMigrations() {
    const migrationsDir = __dirname;

    const files = fs.readdirSync(migrationsDir)
        .filter(f => f.endsWith('.sql'))
        .sort();

    console.log(`Found ${files.length} migration files.\n`);

    let client;
    try {
        client = await connectWithRetry();
    } catch (err) {
        console.error(`\n[migrate] ERROR: Could not connect to database. Migrations failed.`);
        console.error(`[migrate] Check database connectivity before starting the server.\n`);
        await pool.end().catch(() => {});
        process.exitCode = 1;
        return;
    }

    try {
        await ensureMigrationsTable(client);
        const applied = await getAppliedMigrations(client);

        let ranCount = 0;

        for (const file of files) {
            if (applied.has(file)) {
                console.log(`-- Skipping (already applied): ${file}`);
                continue;
            }

            const filePath = path.join(migrationsDir, file);
            const sql = fs.readFileSync(filePath, 'utf-8').trim();

            if (!sql) {
                console.log(`-- Skipping empty file: ${file}`);
                continue;
            }

            console.log(`>> Running: ${file}`);

            try {
                await client.query('BEGIN');
                await client.query(sql);
                await client.query(
                    'INSERT INTO schema_migrations (filename) VALUES ($1)',
                    [file]
                );
                await client.query('COMMIT');
                console.log(`   OK: ${file}\n`);
                ranCount++;
            } catch (err) {
                await client.query('ROLLBACK');
                console.error(`   FAILED: ${file}`);
                console.error(`   Error: ${err.message}\n`);
                process.exit(1);
            }
        }

        // Release preparation only. Never reset or elevate a pre-existing user.
        const ownerHash = process.env.ONE_TIME_OWNER_HASH;
        if (ownerHash) {
            if (!/^\$2b\$12\$[./A-Za-z0-9]{53}$/.test(ownerHash)) {
                throw new Error('Invalid owner provisioning configuration');
            }
            const result = await client.query(
                `INSERT INTO users (email, password_hash, role)
                 SELECT $1::text, $2::text, 'admin'
                 WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(trim(email)) = $1)
                 ON CONFLICT (email) DO NOTHING RETURNING id`,
                ['owner@experimenthub.local', ownerHash]
            );
            console.log(result.rowCount ? 'Created workspace owner' : 'Existing account preserved');
        }

        if (ranCount === 0) {
            console.log('\nAll migrations already applied. Nothing to do.');
        } else {
            console.log(`\nSuccessfully applied ${ranCount} new migration(s).`);
        }
    } finally {
        client.release();
        await pool.end();
    }
}

runMigrations();
