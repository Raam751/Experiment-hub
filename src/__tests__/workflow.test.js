jest.mock('../repositories/experiment.repository');
jest.mock('../repositories/variant.repository');
jest.mock('../services/cache.service');
const repo = require('../repositories/experiment.repository');
const variants = require('../repositories/variant.repository');
const service = require('../services/experiment.service');
beforeEach(() => jest.clearAllMocks());
test('guided setup defaults to fixed allocation and a balanced pair', async () => {
 await service.create('Checkout', 'Clearer text helps', 1);
 expect(repo.create).toHaveBeenCalledWith('Checkout','Clearer text helps',1,expect.objectContaining({
  mode: 'fixed', goal:'Goal completed', demo_template:'generic', variants: [
   { name:'Control', description:'', implementation_key:'', weight:50, is_control:true },
   { name:'Treatment', description:'', implementation_key:'', weight:50, is_control:false }
  ]
 }));
});
test.each([
 { hypothesis:' ' }, { goal:' ' }, { mode:'unknown' },
 { variants:[{name:'Same'},{name:'Same'}] }, { variants:[{name:'Only one'}] },
 { variants:[null,{name:'B'}] }
])('invalid setup %p never reaches persistence', async options => {
 await expect(service.create('Test', 'Question', 1, options)).rejects.toMatchObject({status:400});
 expect(repo.create).not.toHaveBeenCalled();
});
test('caller cannot bypass balanced initial weights', async () => {
 await service.create('Test','Question',1,{variants:[{name:'A',weight:100,is_control:false},{name:'B',weight:0,is_control:true}]});
 expect(repo.create.mock.calls[0][3].variants).toEqual([{name:'A',description:'',implementation_key:'',weight:50,is_control:true},{name:'B',description:'',implementation_key:'',weight:50,is_control:false}]);
});
test('launch requires one control', async () => {
 repo.findById.mockResolvedValue({status:'draft'});
 variants.findByExperimentId.mockResolvedValue([{description:'',implementation_key:'',weight:50,is_control:false},{description:'',implementation_key:'',weight:50,is_control:false}]);
 await expect(service.updateStatus(1,'running')).rejects.toMatchObject({status:400});
 expect(repo.updateStatus).not.toHaveBeenCalled();
});

test('experience and conversion definitions reach atomic creation', async () => {
 await service.create('Payment flow','Fewer steps improve completion',1,{goal:'Payment completed', conversion_definition:'Provider confirms success', variants:[{name:'Existing',description:'Three steps',implementation_key:'payment_old'},{name:'Candidate',description:'One step',implementation_key:'payment_new'}]});
 const options=repo.create.mock.calls[0][3];
 expect(options.conversion_definition).toBe('Provider confirms success');
 expect(options.variants[1]).toMatchObject({description:'One step',implementation_key:'payment_new'});
});
test.each([{conversion_definition:42},{variants:[{name:'A',implementation_key:'bad key'},{name:'B'}]},{variants:[{name:'A',implementation_key:'same'},{name:'B',implementation_key:'same'}]}])('reject invalid definitions or mappings: %j', async options => {
 await expect(service.create('Test','Question',1,options)).rejects.toMatchObject({status:400});
 expect(repo.create).not.toHaveBeenCalled();
});

test('adaptive settings default to hourly in permanent workspaces and manual in demos', async () => {
 await service.create('Test','Question',1,{mode:'adaptive'});
 expect(repo.create.mock.calls[0][3]).toMatchObject({min_weight:5,min_exposures:100,optimizer_interval_minutes:60});
 await service.create('Test','Question',1,{mode:'adaptive'},true);
 expect(repo.create.mock.calls[1][3].optimizer_interval_minutes).toBe(0);
 await expect(service.create('Test','Question',1,{mode:'adaptive',optimizer_interval_minutes:15},true)).rejects.toThrow('manual');
});
test.each([{min_weight:0},{min_weight:1.2},{min_weight:50},{min_exposures:19},{min_exposures:'30'},{optimizer_interval_minutes:1}])(
 'invalid optimizer policy is rejected %j', async options => {
 await expect(service.create('Test','Question',1,{ mode:'adaptive', ...options })).rejects.toMatchObject({status:400});
 expect(repo.create).not.toHaveBeenCalled();
});
test('adaptive drafts cannot launch with starved variants',async()=>{
 repo.findById.mockResolvedValue({status:'draft',mode:'adaptive',min_weight:10});
 variants.findByExperimentId.mockResolvedValue([{is_control:true,weight:95},{is_control:false,weight:5}]);
 await expect(service.updateStatus(1,'running')).rejects.toThrow('at least 10%');
 expect(repo.updateStatus).not.toHaveBeenCalled();
});
