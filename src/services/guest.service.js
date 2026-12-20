const { randomUUID } = require('node:crypto');
const { pool } = require('../configs/db');

async function transaction(fn) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const result = await fn(client);
        await client.query('COMMIT');
        return result;
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally { client.release(); }
}

async function create() {
    return transaction(async client => {
        const { rows: [user] } = await client.query(`
            WITH guest AS (
                INSERT INTO workspaces (expires_at) VALUES (NOW()+interval '30 minutes') RETURNING id
            )
            INSERT INTO users (workspace_id,email,password_hash,role)
            SELECT id,$1,'!','admin' FROM guest RETURNING id,workspace_id`,
            [randomUUID() + '@demo.invalid']);
        const { rows: [experiment] } = await client.query(`
            INSERT INTO experiments (workspace_id,created_by,name,hypothesis,goal,conversion_definition,status,mode,demo_template)
            VALUES ($1,$2,'Shorter checkout','Removing the email field will help more shoppers complete payment.',
                'Payment completed','The payment provider confirms a successful charge.','running','adaptive','checkout')
            RETURNING id`, [user.workspace_id,user.id]);
        // Synthetic outcomes stay in the demo dataset. No product traffic is fabricated.
        await client.query(`
            WITH versions AS (
                INSERT INTO variants (experiment_id,name,weight,is_control,description,implementation_key) VALUES
                    ($1,'Email and phone',50,true,'Request both contact fields before payment.','full_checkout'),
                    ($1,'Phone only',50,false,'Remove the email field and keep the same payment step.','short_checkout')
                RETURNING id,experiment_id,is_control
            )
            INSERT INTO events (experiment_id,variant_id,user_id,type,source)
            SELECT experiment_id,id,'sample_' || id || '_' || n,action,'demo'
            FROM versions CROSS JOIN generate_series(1,200) AS n
            CROSS JOIN (VALUES ('exposure'),('conversion')) AS actions(action)
            WHERE action='exposure' OR n <= CASE WHEN is_control THEN 88 ELSE 103 END`, [experiment.id]);
        return { userId:user.id, experimentId:experiment.id };
    });
}

// Session checks enforce the deadline even when a sleeping host delays cleanup.
// Events predate workspace cascades and must be removed before experiments.
async function cleanup() {
    return transaction(async client => {
        const { rows } = await client.query(`
            SELECT id FROM workspaces WHERE expires_at <= NOW()
            ORDER BY expires_at LIMIT 50 FOR UPDATE SKIP LOCKED`);
        if (!rows.length) return 0;
        const ids = rows.map(row => row.id);
        await client.query(`DELETE FROM events ev USING experiments e
            WHERE ev.experiment_id=e.id AND e.workspace_id=ANY($1::int[])`, [ids]);
        await client.query('DELETE FROM workspaces WHERE id=ANY($1::int[]) AND expires_at <= NOW()', [ids]);
        return ids.length;
    });
}
module.exports = { create, cleanup };
