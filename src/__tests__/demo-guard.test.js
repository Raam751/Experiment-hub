const { spawnSync } = require('node:child_process');
const path = require('node:path');

jest.mock('../repositories/user.repository');

const original = process.env;
afterEach(() => { process.env = original; jest.resetModules(); });

test.each(['production', 'staging', undefined])('demo identity is disabled in %s', async mode => {
    process.env = { ...original, NODE_ENV: mode };
    const users = require('../repositories/user.repository');
    const service = require('../services/auth.service');
    await expect(service.login('ADMIN@experiment.io', 'Admin123')).rejects.toMatchObject({status:401});
    await expect(service.register('admin@experiment.io', 'Example1234')).rejects.toMatchObject({status:400});
    expect(users.findByEmail).not.toHaveBeenCalled();
});

test.each(['RENDER', 'DYNO'])('%s overrides a mistaken development setting', variable => {
    process.env = { ...original, NODE_ENV: 'development', [variable]: 'true' };
    expect(require('../configs/environment').local).toBe(false);
});

test('production seed exits before opening a database connection', () => {
    const result = spawnSync(process.execPath, [path.join(__dirname, '../seed.js')], {
        env: { ...original, NODE_ENV: 'production', DATABASE_URL: 'postgres://localhost:1/unused' },
        encoding: 'utf8'
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Demo seed is disabled');
});
