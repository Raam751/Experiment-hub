const runs = require('../repositories/optimizer.repository');
const { triggerOptimization } = require('./optimize.service');
const logger = require('../configs/logger');

async function runDue(stopped = () => false) {
    const pending = await runs.due();
    for (const { id } of pending) {
        if (stopped()) return;
        try {
            await triggerOptimization(id, 'live', true);
        } catch (error) {
            logger.warn({ experimentId: id, status: error.status }, 'Scheduled optimization skipped or failed');
        }
    }
}

function start() {
    let busy = false, stopped = false;
    async function poll() {
        if (busy || stopped) return;
        busy = true;
        try { await runDue(() => stopped); }
        catch { logger.warn('Optimizer scheduler will retry on the next poll'); }
        finally { busy = false; }
    }
    const timer = setInterval(poll, 60000);
    timer.unref();
    poll();
    return () => { stopped = true; clearInterval(timer); };
}

module.exports = { start, runDue };
