const db = require('../configs/db');

async function create(experimentId, name, weight, isControl = false, { description = '', implementation_key = '' } = {}) {
    const result = await db.query(
        `INSERT INTO variants (experiment_id, name, weight, is_control, description, implementation_key)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING *`,
        [experimentId, name, weight, isControl, description, implementation_key]
    );
    return result.rows[0];
}

async function findByExperimentId(experimentId) {
    const result = await db.query(
        'SELECT * FROM variants WHERE experiment_id = $1 ORDER BY created_at, id',
        [experimentId]
    );
    return result.rows;
}

async function findById(id) {
    const result = await db.query('SELECT * FROM variants WHERE id = $1', [id]);
    return result.rows[0];
}

async function update(id, { name, weight, isControl, description, implementation_key }) {
    const setClauses = [];
    const params = [];

    if (name !== undefined) {
        params.push(name);
        setClauses.push(`name = $${params.length}`);
    }
    if (weight !== undefined) {
        params.push(weight);
        setClauses.push(`weight = $${params.length}`);
    }
    if (isControl !== undefined) {
        params.push(isControl);
        setClauses.push(`is_control = $${params.length}`);
    }

    for (const [key,value] of Object.entries({ description, implementation_key })) {
        if (value !== undefined) { params.push(value); setClauses.push(`${key} = $${params.length}`); }
    }

    if (setClauses.length === 0) {
        return await findById(id);
    }

    setClauses.push('updated_at = NOW()');
    params.push(id);

    const result = await db.query(
        `UPDATE variants SET ${setClauses.join(', ')} WHERE id = $${params.length} RETURNING *`,
        params
    );
    return result.rows[0];
}

async function remove(id) {
    const result = await db.query(
        `DELETE FROM variants WHERE id = $1 AND NOT EXISTS (SELECT 1 FROM events WHERE variant_id=$1) RETURNING *`,
        [id]
    );
    if (!result.rows.length) { const error = new Error('This variant has recorded events and cannot be removed. Create a new experiment for a different setup.'); error.status = 400; throw error; }
    return result.rows[0];
}

// Get total weight of all OTHER variants for an experiment (excluding one variant)
async function getSumOfWeights(experimentId, excludeVariantId = null) {
    let query = 'SELECT COALESCE(SUM(weight), 0) as total_weight FROM variants WHERE experiment_id = $1';
    const params = [experimentId];

    if (excludeVariantId) {
        params.push(excludeVariantId);
        query += ` AND id != $${params.length}`;
    }

    const result = await db.query(query, params);
    return parseInt(result.rows[0].total_weight);
}

module.exports = {
    create,
    findByExperimentId,
    findById,
    update,
    remove,
    getSumOfWeights
};
