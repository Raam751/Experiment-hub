jest.mock('../configs/db', () => ({ pool: { connect: jest.fn() } }));
const db = require('../configs/db');
const repo = require('../repositories/experiment.repository');
test('variant insertion failure rolls back the entire experiment setup', async () => {
 const client = { release:jest.fn(), query:jest.fn(async sql => {
  if (sql.includes('INSERT INTO experiments')) return {rows:[{id:8}]};
  if (sql.includes('INSERT INTO variants')) throw new Error('insert failed');
  return {rows:[]};
 }) };
 db.pool.connect.mockResolvedValue(client);
 await expect(repo.create('Name','Description',1,{hypothesis:'Question',goal:'Purchase',mode:'fixed',variants:[{name:'A',weight:50,is_control:true}]})).rejects.toThrow('insert failed');
 expect(client.query).toHaveBeenCalledWith('ROLLBACK');
 expect(client.query).not.toHaveBeenCalledWith('COMMIT');
 expect(client.release).toHaveBeenCalled();
});
