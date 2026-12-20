const db = require('../configs/db');

// Registration is a single statement so an email conflict leaves no orphan workspace.
async function createUser(email, passwordHash, role) {
    try {
        const result = await db.query(`
            WITH workspace AS (INSERT INTO workspaces DEFAULT VALUES RETURNING id)
            INSERT INTO users (email,password_hash,role,workspace_id)
            SELECT $1,$2,$3,id FROM workspace RETURNING id,email,role,workspace_id,created_at`,
            [email, passwordHash, role]);
        return result.rows[0];
    } catch (error) {
        if (error.code === '23505') throw Object.assign(new Error('Email already exists'), {status:409});
        throw error;
    }
}

async function findByEmail(email) {
    const result = await db.query('SELECT * FROM users WHERE email = $1', [email]);
    return result.rows[0];
}

async function updateRole(id, role, workspaceId) {
    const result = await db.query(
        'UPDATE users SET role=$1, updated_at=NOW() WHERE id=$2 AND workspace_id=$3 RETURNING id,email,role,created_at',
        [role, id, workspaceId]
    );
    return result.rows[0];
}

module.exports = { createUser, findByEmail, updateRole };
