jest.mock('../configs/db', () => ({ pool: { connect: jest.fn() } }));
jest.mock('../services/experiment.service');
jest.mock('../services/cache.service');
const db = require('../configs/db');
const experiments = require('../services/experiment.service');
const service = require('../services/internal.service');
let client;
beforeEach(() => {
 jest.clearAllMocks();
 experiments.findById.mockResolvedValue({ status: 'running', mode: 'adaptive' });
 client = { release: jest.fn(), query: jest.fn(async sql => {
  if (sql.startsWith('SELECT status')) return { rows: [{ status: 'running', mode: 'adaptive' }] };
  if (sql.startsWith('SELECT id FROM variants WHERE experiment_id')) return { rows: [{ id: 1 }, { id: 2 }] };
  return { rows: [], rowCount: 1 };
 }) };
 db.pool.connect.mockResolvedValue(client);
});
test('rolls back incomplete allocations even when supplied weights sum to 100', async () => {
 await expect(service.updateVariantWeights(1, { 1: 100 })).rejects.toMatchObject({ status: 400 });
 expect(client.query).toHaveBeenCalledWith('ROLLBACK');
 expect(client.query).not.toHaveBeenCalledWith('COMMIT');
 expect(client.release).toHaveBeenCalled();
});
test('commits a complete allocation', async () => {
 await service.updateVariantWeights(1, { 1: 40, 2: 60 });
 expect(client.query).toHaveBeenCalledWith('COMMIT');
});
test.each([{ 1: -1, 2: 101 }, { 1: '50', 2: '50' }, [50, 50]])('rejects malformed weights %p', async weights => {
 await expect(service.updateVariantWeights(1, weights)).rejects.toMatchObject({ status: 400 });
 expect(db.pool.connect).not.toHaveBeenCalled();
});
