// Call inside a transaction holding a share lock on the running experiment.
// If another request races the first visit, INSERT waits for its decision.
// A separate SELECT then reads the winner using a fresh READ COMMITTED snapshot.
async function pin(client, experimentId, source, userId, variantId, preview = false) {
    const key = [experimentId, source, userId];
    if (!preview) {
        const inserted = await client.query(`
            INSERT INTO visitor_assignments (experiment_id,source,user_id,variant_id)
            VALUES ($1,$2::text,$3::varchar,COALESCE((
                -- A draining instance of the previous release may have accepted
                -- an exposure after the migration took its snapshot.
                SELECT variant_id FROM events
                WHERE experiment_id=$1 AND source=$2::text AND user_id=$3::varchar AND type='exposure'
                ORDER BY created_at,id LIMIT 1
            ),$4)) ON CONFLICT DO NOTHING RETURNING variant_id`, [...key, variantId]);
        if (inserted.rowCount) return inserted.rows[0].variant_id;
    }
    const result = await client.query(`SELECT variant_id FROM visitor_assignments
        WHERE experiment_id=$1 AND source=$2 AND user_id=$3`, key);
    return result.rows[0]?.variant_id ?? variantId;
}

module.exports = { pin };
