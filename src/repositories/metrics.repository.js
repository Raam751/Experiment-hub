const db = require('../configs/db');

// Binary conversion metric: one exposed visitor per variant, and at most one
// conversion per visitor. Unmatched conversions never inflate the numerator.
async function computeMetrics(experimentId, source = 'live') {
    const result = await db.query(`
        WITH outcomes AS (
            SELECT variant_id, user_id,
                BOOL_OR(type = 'exposure') AS exposed,
                BOOL_OR(type = 'conversion') AS converted
            FROM events WHERE experiment_id = $1 AND source = $2
            GROUP BY variant_id, user_id
        )
        INSERT INTO metrics (experiment_id, variant_id, source, exposures, conversions, conversion_rate, last_computed_at)
        SELECT v.experiment_id, v.id, $2,
            COUNT(o.user_id), COUNT(o.user_id) FILTER (WHERE o.converted),
            CASE WHEN COUNT(o.user_id) = 0 THEN 0
                ELSE (COUNT(o.user_id) FILTER (WHERE o.converted))::decimal / COUNT(o.user_id) END,
            NOW()
        FROM variants v LEFT JOIN outcomes o ON o.variant_id = v.id AND o.exposed
        WHERE v.experiment_id = $1 GROUP BY v.experiment_id, v.id
        ON CONFLICT (experiment_id, variant_id, source) DO UPDATE SET
            exposures = EXCLUDED.exposures, conversions = EXCLUDED.conversions,
            conversion_rate = EXCLUDED.conversion_rate, last_computed_at = EXCLUDED.last_computed_at
        RETURNING *`, [experimentId, source]);
    return result.rows;
}

async function getMetrics(experimentId, source = 'live') {
    const result = await db.query(`
        SELECT v.id AS variant_id, v.name AS variant_name, v.is_control,
            COALESCE(m.exposures, 0) AS exposures, COALESCE(m.conversions, 0) AS conversions,
            COALESCE(m.conversion_rate, 0) AS conversion_rate, m.last_computed_at
        FROM variants v LEFT JOIN metrics m ON m.variant_id = v.id AND m.source = $2
        WHERE v.experiment_id = $1 ORDER BY v.created_at, v.id`, [experimentId, source]);
    return result.rows;
}
module.exports = { computeMetrics, getMetrics };
