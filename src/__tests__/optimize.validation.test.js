jest.mock('../services/metrics.service');
jest.mock('../services/experiment.service');
require('../services/experiment.service').findById.mockResolvedValue({ status: 'running', mode: 'adaptive', min_weight: 5, min_exposures: 100 });
const metrics = require('../services/metrics.service');
const { triggerOptimization } = require('../services/optimize.service');
test.each([11, -1, 'invalid', 1.5, null, true])('rejects invalid conversion count %p before calling Python', async conversions => {
 metrics.computeAndGetMetrics.mockResolvedValue([
  { variant_id: 1, exposures: '10', conversions },
  { variant_id: 2, exposures: '10', conversions: '2' }
 ]);
 await expect(triggerOptimization(1)).rejects.toThrow('Invalid conversion data');
});
