jest.mock('../repositories/variant.repository');
jest.mock('../services/experiment.service');
jest.mock('../services/cache.service');
const variants = require('../services/variant.service');
const repository = require('../repositories/variant.repository');
const experiments = require('../services/experiment.service');
beforeEach(() => {
 jest.clearAllMocks();
 experiments.findById.mockResolvedValue({ status: 'draft' });
 repository.findById.mockResolvedValue({ id: 1, experiment_id: 1 });
 repository.getSumOfWeights.mockResolvedValue(50);
});
test.each([-1, 101, 1.5, '50', null, NaN])('rejects invalid edit weight %p', async weight => {
 await expect(variants.update(1, { weight })).rejects.toMatchObject({ status: 400 });
 expect(repository.update).not.toHaveBeenCalled();
});
test('rejects blank names', async () => {
 await expect(variants.create(1, '  ', 50, false)).rejects.toMatchObject({ status: 400 });
});
test('rejects total allocation above 100', async () => {
 await expect(variants.update(1, { weight: 51 })).rejects.toMatchObject({ status: 400 });
});
test('accepts a valid draft correction', async () => {
 await variants.update(1, { name: 'Treatment', weight: 50 });
 expect(repository.update).toHaveBeenCalledWith(1, { name: 'Treatment', weight: 50 });
});
