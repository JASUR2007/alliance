import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { analyze, available, createMaya, roi } from './maya.mjs';

test('availability and illustrative ROI use the stated formulas', () => {
  assert.equal(available({ physical: 2, reserved: 2, blocked: 0 }), 0);
  assert.equal(available({ physical: 5, reserved: 1, blocked: 2 }), 2);
  const result = roi({ failures:10, unplanned:12, converted:4, planned:4, hourly:10000000, procurement:35000000, holding:25000000, platform:200000000 });
  assert.equal(result.avoided, 32);
  assert.equal(result.gross, 380000000);
  assert.equal(result.net, 180000000);
  assert.equal(result.roi, 90);
});

test('insufficient data does not produce an anomaly score', () => {
  assert.equal(analyze([{ vibration: 2.5 }]), null);
  assert.equal(analyze(Array.from({ length: 15 }, () => ({ vibration: 2.5 }))), null);
});

test('PUMP-104 scenario persists, requires confirmations and reverses inventory on rewind', async t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const api = await createMaya(db);
  const load = () => api('GET', '/dashboard');
  let data = await load();
  const step = async (index, confirmed = false) => {
    data = await api('POST', '/demo', { step:index, revision:data.demo.revision, confirmed });
  };
  assert.ok(data.fleet.length >= 30);
  assert.ok(data.inventory.length >= 50);
  assert.equal(data.telemetry.at(-1).vibration, 2.5);
  const baselineMaintenance = await api('GET','/maintenance');
  assert.ok(baselineMaintenance.orders.some(row=>row.status==='In Progress'));
  assert.ok(baselineMaintenance.schedule.some(row=>row.status==='Scheduled'));
  assert.ok(baselineMaintenance.consumption.every(row=>row.quantity>0&&row.part&&row.equipment));
  await step(1);
  assert.equal(data.telemetry.at(-1).vibration, 5.1);
  await step(2);
  assert.ok(data.alerts.find(row=>row.equipment==='PUMP-104').evidence.vibration.persistent);
  await assert.rejects(step(3), { status:409 });
  await step(3, true);
  assert.equal(data.inventory.find(row => row.id === 'BRG-A').shortage, 1);
  await step(4);
  assert.equal(data.transfer[0].status, 'Recommended');
  await assert.rejects(step(5), { status:409 });
  await step(5, true);
  assert.equal(data.work[0].status, 'Scheduled');
  await step(6, true);
  assert.equal(data.work[0].status, 'Completed');
  assert.equal(data.consumption[0].quantity, 1);
  assert.equal((await api('GET','/maintenance')).consumption[0].id,'CASE-001');
  assert.equal(data.inventory.find(row => row.id === 'BRG-A-N').physical, 4);
  await assert.rejects(api('POST', '/demo', { step:6, revision:0 }), { status:409 });
  await step(7);
  assert.equal(data.inventory.find(row => row.id === 'BRG-A-N').physical, 4);
  assert.deepEqual((await (await createMaya(db))('GET', '/dashboard')).demo, data.demo);
  await step(0);
  assert.equal(data.inventory.find(row => row.id === 'BRG-A-N').physical, 5);
  assert.equal(data.telemetry.at(-1).vibration, 2.5);
  assert.deepEqual(data.work, []);
  assert.deepEqual(await api('GET','/maintenance'),baselineMaintenance);
});

test('CSV imports roll back on invalid rows and new equipment starts with no forecast', async t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const api = await createMaya(db);
  const item = { id:'PUMP-200', name:'Test pump', type:'Pump', site:'Central plant', model:'CNP 150', hours:0 };
  await assert.rejects(api('POST', '/import/equipment', { rows:[item,item] }), { status:409 });
  await assert.rejects(api('GET','/equipment/PUMP-200'), { status:404 });
  const imported = await api('POST','/import/equipment',{ rows:[item] });
  assert.equal(imported.fleet.find(row=>row.id===item.id).status,'Learning baseline');
  await assert.rejects(api('POST','/equipment/PUMP-200/analyze',{}), { status:422 });
  const detail = await api('GET','/equipment/PUMP-200');
  assert.deepEqual(detail.readings,[]);
  assert.ok(detail.similar.length);
});

test('assistant reports missing configuration without calling the provider', async t => {
  t.mock.method(globalThis,'fetch',()=>{ throw new Error('Unexpected network request'); });
  const previous = process.env.OPENROUTER_API_KEY;
  delete process.env.OPENROUTER_API_KEY;
  const db = new DatabaseSync(':memory:');
  t.after(()=>{
    db.close();
    if (previous !== undefined) process.env.OPENROUTER_API_KEY=previous;
  });
  await assert.rejects((await createMaya(db))('POST','/chat',{ question:'Explain PUMP-104' }), { status:503 });
});

test('pipeline enforces stages, reserves and consumes stock once, and records the repair', async t => {
  const db = new DatabaseSync(':memory:');
  t.after(()=>db.close());
  const api=await createMaya(db);
  const initial=await api('GET','/dashboard');
  const blocked=initial.pipeline.find(row=>row.stage===3&&initial.inventory.find(part=>part.id===row.part).available===0);
  if (blocked) await assert.rejects(api('POST','/pipeline/'+blocked.id,{expected:3,confirmed:true}),{status:409});
  const item=initial.pipeline.find(row=>row.stage===3&&initial.inventory.find(part=>part.id===row.part).available>0);
  const original=initial.inventory.find(part=>part.id===item.part);
  const path='/pipeline/'+item.id;
  await assert.rejects(api('POST',path,{expected:3}),{status:409});
  let result=await api('POST',path,{expected:3,confirmed:true});
  assert.equal(result.inventory.find(part=>part.id===item.part).reserved,original.reserved+1);
  await assert.rejects(api('POST',path,{expected:3,confirmed:true}),{status:409});
  await api('POST',path,{expected:4,confirmed:true});
  result=await api('POST',path,{expected:5,confirmed:true,hours:3,cost:1000000,cause:'Synthetic wear'});
  const updated=result.inventory.find(part=>part.id===item.part);
  assert.equal(updated.physical,original.physical-1);
  assert.equal(updated.reserved,original.reserved);
  assert.equal(result.pipeline.find(row=>row.id===item.id).stage,6);
  assert.equal((await api('GET',path)).at(-1).stage,6);
  assert.equal((await api('GET','/equipment/'+item.equipment)).history.find(row=>row.id==='WO-'+item.id).hours,3);
});
