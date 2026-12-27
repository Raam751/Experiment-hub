jest.mock('../repositories/optimizer.repository', () => ({ due: jest.fn() }));
jest.mock('../services/optimize.service', () => ({ triggerOptimization: jest.fn() }));
jest.mock('../configs/logger', () => ({ warn: jest.fn() }));
const { due } = require('../repositories/optimizer.repository');
const { triggerOptimization } = require('../services/optimize.service');
const scheduler = require('../services/optimizerScheduler');

beforeEach(() => { jest.resetAllMocks(); jest.useFakeTimers(); });
afterEach(() => { jest.useRealTimers(); });

test('startup handles overdue work and isolates a failed experiment', async () => {
    due.mockResolvedValue([{ id: 4 }, { id: 8 }]);
    triggerOptimization.mockRejectedValueOnce(new Error('unavailable'));
    const stop = scheduler.start();
    await jest.advanceTimersByTimeAsync(1);
    expect(triggerOptimization.mock.calls).toEqual([[4,'live',true],[8,'live',true]]);
    stop();
    await jest.advanceTimersByTimeAsync(120000);
    expect(due).toHaveBeenCalledTimes(1);
});

test('a slow optimizer cannot overlap the next poll in this process', async () => {
    let release;
    due.mockResolvedValue([{id:7}]);
    triggerOptimization.mockImplementationOnce(() => new Promise(resolve => { release = resolve; }));
    const stop = scheduler.start();
    await jest.advanceTimersByTimeAsync(60001);
    expect(due).toHaveBeenCalledTimes(1);
    release();
    await jest.advanceTimersByTimeAsync(60000);
    expect(due).toHaveBeenCalledTimes(2);
    stop();
});

test('database failure does not stop future checks', async () => {
    due.mockRejectedValueOnce(new Error('database offline')).mockResolvedValueOnce([{id:2}]);
    const stop = scheduler.start();
    await jest.advanceTimersByTimeAsync(60001);
    expect(triggerOptimization).toHaveBeenCalledWith(2,'live',true);
    stop();
});
