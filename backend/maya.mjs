import { extendDemo, kinds, stages } from './demo-data.mjs';
import { trainPumpDetector } from './neural.mjs';

const keys = ['vibration', 'temperature', 'pressure', 'load', 'rpm', 'current'];
const normal = { vibration: 2.5, temperature: 68, pressure: 6.2, load: 72, rpm: 1480, current: 31 };
const limits = { vibration: 4.5, temperature: 80, pressure: 5.7, load: 95, rpm: 1550, current: 40 };
const sites = ['Central plant', 'North mine', 'South plant'];
const warehouses = ['Main warehouse', 'North warehouse', 'South warehouse'];
const day = offset => new Date(Date.UTC(2026, 11, 5 + offset)).toISOString().slice(0, 10);
const degraded = [[3.7,74,5.9],[4.5,80,5.6],[5.1,84,5.4]].map(([vibration,temperature,pressure], i) => ({ ...normal, date:day(i-2), vibration,temperature,pressure }));
const initialROI = { failures:10, unplanned:12, converted:4, planned:4, hourly:10000000, procurement:35000000, holding:25000000, platform:200000000 };
const median = list => {
  const ordered = [...list].sort((a,b) => a-b);
  return (ordered[Math.floor(ordered.length/2)] + ordered[Math.floor((ordered.length-1)/2)]) / 2;
};
const validReading = row => keys.every(key => Number.isFinite(row?.[key]) && row[key] > 0);
export function analyze(rows) {
  if (rows.length < 15 || !rows.slice(-33).every(validReading)) return null;
  return Object.fromEntries(keys.map(key => {
    const history = rows.slice(-33,-3).map(row => row[key]);
    const recent = rows.slice(-3).map(row => row[key]);
    const baseline = median(history);
    const scale = Math.max(median(history.map(value => Math.abs(value-baseline))) * 1.4826, baseline * .02);
    const value = recent.at(-1);
    return [key, { value, baseline, score:+(Math.abs(value-baseline)/scale).toFixed(2), persistent:recent.filter(v => Math.abs(v-baseline)/scale >= 3.5).length >= 2, threshold:limits[key], thresholdAlert:key === 'pressure' ? value < limits[key] : value > limits[key] }];
  }));
}
export const available = row => row.physical - row.reserved - row.blocked;
export function roi({ failures,unplanned,converted,planned,hourly,procurement,holding,platform }) {
  const before = failures*unplanned;
  const remaining = (failures-converted)*unplanned;
  const additional = converted*planned;
  const after = remaining+additional;
  const avoided = before-after;
  const gross = avoided*hourly+procurement+holding;
  return {before,remaining,additional,after,avoided,gross,net:gross-platform,roi:platform ? (gross-platform)/platform*100 : null};
}
function fail(status,message) { throw Object.assign(new Error(message),{status}); }
function label(value) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 120) fail(400,'Enter text of 1–120 characters.');
  return value.trim();
}
function number(value,max=1000000000000) {
  if (!Number.isSafeInteger(value) || value<0 || value>max) fail(400,'Enter a nonnegative integer in range.');
  return value;
}
function code(value) {
  const id=label(value).toUpperCase();
  if (!/^[A-Z0-9-]{1,32}$/.test(id)) fail(400,'Use letters, digits or hyphens for the code.');
  return id;
}
export async function createMaya(db) {
  (await db.exec([
    'PRAGMA foreign_keys=ON',
    'CREATE TABLE IF NOT EXISTS maya_equipment(id TEXT PRIMARY KEY,name TEXT,type TEXT,site TEXT,model TEXT,hours INTEGER,synthetic INTEGER)',
    'CREATE TABLE IF NOT EXISTS maya_reading(id INTEGER PRIMARY KEY,equipment TEXT REFERENCES maya_equipment(id),date TEXT,data TEXT,scenario INTEGER)',
    'CREATE INDEX IF NOT EXISTS maya_reading_date ON maya_reading(equipment,date)',
    'CREATE TABLE IF NOT EXISTS maya_part(id TEXT PRIMARY KEY,name TEXT,warehouse TEXT,physical INTEGER,reserved INTEGER,blocked INTEGER,safety INTEGER,incoming INTEGER,price INTEGER,CHECK(physical >= reserved+blocked))',
    'CREATE TABLE IF NOT EXISTS maya_demo(id INTEGER PRIMARY KEY,step INTEGER,revision INTEGER)',
    'CREATE TABLE IF NOT EXISTS maya_alert(equipment TEXT PRIMARY KEY REFERENCES maya_equipment(id),evidence TEXT,reviewed INTEGER)',
    'CREATE TABLE IF NOT EXISTS maya_neural_result(equipment TEXT PRIMARY KEY REFERENCES maya_equipment(id),result TEXT NOT NULL)',
    'CREATE TABLE IF NOT EXISTS maya_neural_review(id INTEGER PRIMARY KEY,equipment TEXT REFERENCES maya_equipment(id),model_version TEXT,decision TEXT,created TEXT DEFAULT CURRENT_TIMESTAMP)',
    'CREATE TABLE IF NOT EXISTS maya_work(equipment TEXT PRIMARY KEY REFERENCES maya_equipment(id),status TEXT,team TEXT,date TEXT,duration INTEGER,cost INTEGER,cause TEXT)',
    'CREATE TABLE IF NOT EXISTS maya_transfer(part TEXT PRIMARY KEY REFERENCES maya_part(id),quantity INTEGER,status TEXT,arrival TEXT)',
    'CREATE TABLE IF NOT EXISTS maya_usage(part TEXT PRIMARY KEY REFERENCES maya_part(id),quantity INTEGER)',
    'CREATE TABLE IF NOT EXISTS maya_mapping(equipment TEXT PRIMARY KEY REFERENCES maya_equipment(id),component TEXT,part TEXT REFERENCES maya_part(id),quantity INTEGER)',
    'CREATE TABLE IF NOT EXISTS maya_activity(id INTEGER PRIMARY KEY,message TEXT,created TEXT DEFAULT CURRENT_TIMESTAMP)',
    'CREATE TABLE IF NOT EXISTS maya_consumption_history(part TEXT REFERENCES maya_part(id),date TEXT,quantity INTEGER,PRIMARY KEY(part,date))',
    'CREATE INDEX IF NOT EXISTS maya_reading_scenario ON maya_reading(equipment,date,scenario)'
  ].join(';')));
  const stmt = sql => db.prepare(sql);
  const getDemo = stmt('SELECT step,revision FROM maya_demo WHERE id=1');
  const getEquipment = stmt('SELECT * FROM maya_equipment WHERE id=?');
  const getPart = stmt('SELECT * FROM maya_part WHERE id=?');
  const addReading = stmt('INSERT INTO maya_reading(equipment,date,data,scenario) VALUES(?,?,?,?)');
  const log = msg => stmt('INSERT INTO maya_activity(message) VALUES(?)').run(msg);
  const transaction = db.transaction ?? (async action => {
    (await db.exec('BEGIN IMMEDIATE'));
    try { const result=await action(); (await db.exec('COMMIT')); return result; }
    catch (error) { (await db.exec('ROLLBACK')); throw error; }
  });
  if (!(await getDemo.get())) (await transaction(async () => {
    const equipment=stmt('INSERT INTO maya_equipment VALUES(?,?,?,?,?,?,1)');
    const part=stmt('INSERT INTO maya_part VALUES(?,?,?,?,?,?,?,?,?)');
    const types=[['PUMP','Pump','CNP 150'],['MTR','Motor','ABB M3'],['CONV','Conveyor','BC-1000'],['CMP','Compressor','GA 90']];
    for (let i=0;i<30;i++) {
      const [prefix,type,model]=types[i<8 ? 0 : i%4];
      const id=prefix+'-'+(101+i);
      (await equipment.run(id,type+' '+(101+i),type,sites[Math.floor(i/10)],model,i===3 ? 4200 : 3100+i*97));
      for (let d=-89;d<=0;d++) {
        const row=Object.fromEntries(keys.map((key,k)=>[key,+(normal[key]*(1+Math.sin(d*.77+i+k)*.06)).toFixed(2)]));
        (await addReading.run(id,day(d),JSON.stringify(i===3 && d===0 ? normal : row),0));
      }
    }
    (await part.run('BRG-A','Drive-end bearing',warehouses[0],2,2,0,1,0,2800000));
    (await part.run('BRG-A-N','Drive-end bearing',warehouses[1],5,1,0,2,0,2800000));
    for (let i=0;i<48;i++) (await part.run('SP-'+(201+i),['Bearing','Seal','Filter','Belt','Valve'][i%5]+' '+(i+1),warehouses[i%3],4+i%16,i%4,i%2,3,i%4,150000+i*35000));
    (await stmt('INSERT INTO maya_mapping VALUES(?,?,?,?)').run('PUMP-104','Drive-end bearing','BRG-A',1));
    (await db.exec('INSERT INTO maya_demo VALUES(1,0,0)'));
    (await log('Synthetic history initialized'));
  }));
  (await extendDemo(db, transaction));
  // Idempotent synthetic seed for volumes created before consumption tracking.
  const historicUse=stmt('INSERT OR IGNORE INTO maya_consumption_history VALUES(?,?,?)');
  if(!(await getPart.get('OIL-DEMO'))) await transaction(async()=>{
    await stmt('INSERT INTO maya_part VALUES(?,?,?,?,?,?,?,?,?)').run('OIL-DEMO','Lubricating oil (demo)','Main warehouse',2,0,0,0,0,50000);
    for(const offset of [-76,-51,-18])await historicUse.run('OIL-DEMO',day(offset),22);
  });
  (await transaction(async () => {
    for (const id of ['BRG-A','BRG-A-N',...Array.from({length:48},(_,i)=>'SP-'+(201+i))]) {
      const index=Number(id.slice(3))||0;
      for (const offset of [-76,-51,-18]) (await historicUse.run(id,day(offset),1+(index+Math.abs(offset))%3));
    }
  }));
  const readings = async (id,limit=90) => (await stmt(`SELECT date,data FROM maya_reading AS reading
    WHERE equipment=? AND (scenario=1 OR NOT EXISTS (
      SELECT 1 FROM maya_reading AS simulated WHERE simulated.equipment=reading.equipment AND simulated.date=reading.date AND simulated.scenario=1
    )) ORDER BY date DESC,id DESC LIMIT ?`).all(id,limit)).reverse().map(row=>({date:row.date,...JSON.parse(row.data)}));
  const run = async (id, rows) => {
    rows ??= await readings(id,33);
    const evidence=analyze(rows);
    if (evidence && (await getEquipment.get(id))?.type!=='Pump') for (const sample of Object.values(evidence)) sample.thresholdAlert=false;
    if (evidence) (await stmt('INSERT INTO maya_alert VALUES(?,?,0) ON CONFLICT(equipment) DO UPDATE SET evidence=excluded.evidence,reviewed=0').run(id,JSON.stringify(evidence)));
    if ((await getEquipment.get(id))?.type==='Pump') {
      const neural=trainPumpDetector(await readings(id,90));
      if (neural) await stmt('INSERT INTO maya_neural_result VALUES(?,?) ON CONFLICT(equipment) DO UPDATE SET result=excluded.result').run(id,JSON.stringify(neural));
    }
    return evidence;
  };
  (await db.exec('CREATE TABLE IF NOT EXISTS maya_seed_tasks (task TEXT PRIMARY KEY)'));
  if (!(await stmt("SELECT 1 FROM maya_seed_tasks WHERE task='mixed-demo-cases-v1'").get())) await transaction(async()=>{
    const assets=await stmt('SELECT id,type FROM maya_equipment WHERE synthetic=1 AND id<>? ORDER BY id').all('PUMP-104');
    const groups=kinds.map(([,type])=>assets.filter(asset=>asset.type===type));
    const mixed=[];
    for(let i=0;mixed.length<assets.length;i++)for(const group of groups)if(group[i])mixed.push(group[i]);
    const cases=await stmt("SELECT c.* FROM maya_case c WHERE c.stage<4 AND (SELECT count(*) FROM maya_case_event e WHERE e.case_id=c.id)=1 ORDER BY c.id").all();
    for(const [index,entry] of cases.entries()){
      const asset=mixed[index];if(!asset)break;
      if(await stmt('SELECT 1 FROM maya_case WHERE equipment=? AND stage<6 AND id<>?').get(asset.id,entry.id))continue;
      const part=(await stmt('SELECT part FROM maya_component WHERE equipment=? ORDER BY id LIMIT 1').get(asset.id))?.part;
      await stmt('UPDATE maya_case SET equipment=?,part=?,issue=? WHERE id=?').run(asset.id,part??entry.part,'Condition review',entry.id);
    }
    await stmt("INSERT INTO maya_seed_tasks VALUES('mixed-demo-cases-v1')").run();
  });
  if (!(await stmt("SELECT 1 FROM maya_seed_tasks WHERE task='critical-analysis'").get())) (await transaction(async ()=>{
    for (const row of (await stmt("SELECT equipment FROM maya_asset_profile WHERE state='Critical'").all())) (await run(row.equipment));
    (await stmt("INSERT INTO maya_seed_tasks VALUES('critical-analysis')").run());
  }));
  const stock=stmt('UPDATE maya_part SET physical=physical+?,reserved=reserved+? WHERE id=?');
  const getCase=stmt('SELECT * FROM maya_case WHERE id=?');
  const caseEvent=stmt('INSERT INTO maya_case_event(case_id,stage,note) VALUES(?,?,?)');
  await db.exec([
    'CREATE TABLE IF NOT EXISTS maya_repair_usage (repair TEXT PRIMARY KEY REFERENCES maya_repair(id),quantity INTEGER NOT NULL CHECK (quantity>0))',
    'CREATE TABLE IF NOT EXISTS maya_assistant_quota (bucket TEXT PRIMARY KEY,requests INTEGER NOT NULL)'
  ].join(';'));
  const repairUsage=stmt('INSERT INTO maya_repair_usage VALUES(?,?)');
  await transaction(async()=>{
    if (await stmt("SELECT 1 FROM maya_seed_tasks WHERE task='maintenance-records'").get()) return;
    await db.exec("INSERT INTO maya_repair_usage SELECT id,1 FROM maya_repair WHERE part IS NOT NULL ON CONFLICT DO NOTHING");
    const candidates=await stmt('SELECT * FROM maya_case WHERE stage IN (1,2) AND held=0 AND part IS NOT NULL ORDER BY id').all();
    let scheduled=0;
    for (const item of candidates) {
      if (scheduled===4) break;
      const conflict=await stmt('SELECT 1 FROM maya_case WHERE team=? AND due=? AND stage IN (4,5)').get(item.team,item.due);
      if (conflict || available(await getPart.get(item.part))<1) continue;
      const stage=scheduled===0?5:4;
      await stock.run(0,1,item.part);
      await stmt('UPDATE maya_case SET stage=?,held=1 WHERE id=?').run(stage,item.id);
      for (let next=item.stage+1;next<=stage;next++) await caseEvent.run(item.id,next,stages[next]);
      scheduled++;
    }
    await stmt("INSERT INTO maya_seed_tasks VALUES('maintenance-records')").run();
  });

  async function maintenanceRecords() {
    const schedule=await stmt('SELECT id,equipment,team,due AS date,part,stage FROM maya_case WHERE stage IN (4,5) ORDER BY due,id').all();
    const scheduled=schedule.map(item=>({...item,status:stages[item.stage],duration:null,cost:null,cause:null}));
    const demo=await stmt('SELECT * FROM maya_work').get();
    const walkthrough=demo?{id:'CASE-001',...demo,part:'BRG-A'}:null;
    const consumption=await stmt(`SELECT repair.id,repair.equipment,repair.part,repair.date,usage.quantity
      FROM maya_repair_usage usage JOIN maya_repair repair ON repair.id=usage.repair
      ORDER BY repair.date DESC,repair.id DESC LIMIT 8`).all();
    if (walkthrough?.status==='Scheduled') scheduled.push(walkthrough);
    if (walkthrough?.status==='Completed') {
      const usage=await stmt("SELECT quantity FROM maya_usage WHERE part='BRG-A'").get();
      if (usage) consumption.unshift({id:'CASE-001',equipment:walkthrough.equipment,part:walkthrough.part,date:walkthrough.date,quantity:usage.quantity});
    }
    scheduled.sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
    return {orders:walkthrough?.status==='Completed'?[walkthrough,...scheduled]:scheduled,schedule:scheduled,consumption};
  }

  async function reserveAssistantRequest() {
    const now=new Date().toISOString();
    const day=now.slice(0,10);
    const minute=now.slice(0,16);
    await transaction(async()=>{
      await stmt('DELETE FROM maya_assistant_quota WHERE bucket<>? AND bucket<>?').run(day,minute);
      const usage=stmt('SELECT requests FROM maya_assistant_quota WHERE bucket=?');
      if ((await usage.get(day))?.requests>=60 || (await usage.get(minute))?.requests>=6) {
        fail(429,'Namoyish so‘rovlari chegarasiga yetildi. Keyinroq qayta urinib ko‘ring.');
      }
      const add=stmt('INSERT INTO maya_assistant_quota VALUES(?,1) ON CONFLICT(bucket) DO UPDATE SET requests=maya_assistant_quota.requests+1');
      await add.run(day);
      await add.run(minute);
    });
  }
  async function advanceCase(id,body) {
    (await transaction(async ()=>{
      const item=(await getCase.get(id));
      if (!item) fail(404,'Case not found.');
      if (body?.expected!==item.stage || item.stage>=6) fail(409,'The case has changed or is already completed.');
      const next=item.stage+1;
      if (item.stage>=2 && body.confirmed!==true) fail(409,'Engineer confirmation is required.');
      if (next===1 && !(await run(item.equipment))) fail(422,'More historical measurements are required.');
      if (next===3 && !item.part) fail(409,'An approved component-to-part mapping is required.');
      if (next===4) {
        if ((await stmt('SELECT 1 FROM maya_case WHERE team=? AND due=? AND stage IN (4,5) AND id<>?').get(item.team,item.due,id))) fail(409,'This team already has work scheduled for the same date.');
        if (!item.part || available((await getPart.get(item.part)))<1) fail(409,'Insufficient stock. Resolve the shortage before scheduling.');
        (await stock.run(0,1,item.part));
        (await stmt('UPDATE maya_case SET held=1 WHERE id=?').run(id));
      }
      if (next===6) {
        if (!item.held) fail(409,'Reserve the required part first.');
        const component=(await stmt('SELECT id FROM maya_component WHERE equipment=? AND part=?').get(item.equipment,item.part));
        const hours=number(body.hours,240);
        const cost=number(body.cost);
        const cause=label(body.cause);
        (await stock.run(-1,-1,item.part));
        (await stmt('UPDATE maya_case SET held=0 WHERE id=?').run(id));
        (await stmt('INSERT INTO maya_repair VALUES(?,?,?,?,?,?,?,?,?)').run('WO-'+id,item.equipment,component?.id??null,day(0),'Corrective',cause,hours,cost,item.part));
        await repairUsage.run('WO-'+id,1);
      }
      (await stmt('UPDATE maya_case SET stage=? WHERE id=?').run(next,id));
      (await caseEvent.run(id,next,stages[next]));
      (await log(item.equipment+' · '+stages[next]));
    }));
  }
  async function addEquipment(body) {
    const id=code(body?.id);
    if ((await getEquipment.get(id))) fail(409,'Equipment code already exists.');
    (await stmt('INSERT INTO maya_equipment VALUES(?,?,?,?,?,?,0)').run(id,label(body.name),label(body.type),label(body.site),label(body.model),number(body.hours)));
    (await log('Equipment added · '+id));
  }
  async function addPart(body) {
    const id=code(body?.id);
    if ((await getPart.get(id))) fail(409,'Part code already exists.');
    (await stmt('INSERT INTO maya_part VALUES(?,?,?,?,0,0,?,0,?)').run(id,label(body.name),label(body.warehouse),number(body.physical),number(body.safety),number(body.price)));
    (await log('Part added · '+id));
  }
  async function demoStep(body) {
    return (await transaction(async () => {
      const current=(await getDemo.get());
      const target=number(body?.step,7);
      if (body.revision!==current.revision) fail(409,'Scenario changed. Reload and retry.');
      if (target===current.step) return;
      if (target!==0 && Math.abs(target-current.step)!==1) fail(409,'Proceed one step at a time.');
      if (target>current.step && [3,5,6].includes(target) && body.confirmed!==true) fail(409,'Engineer confirmation is required.');
      if ((await stmt("SELECT 1 FROM maya_transfer WHERE status='Completed'").get())) (await stock.run(1,0,'BRG-A-N'));
      (await db.exec("DELETE FROM maya_usage; DELETE FROM maya_transfer; DELETE FROM maya_work WHERE equipment='PUMP-104'; DELETE FROM maya_alert WHERE equipment='PUMP-104'; DELETE FROM maya_reading WHERE equipment='PUMP-104' AND scenario=1"));
      (await stmt('UPDATE maya_equipment SET hours=? WHERE id=?').run(target>=1 ? 4250 : 4200,'PUMP-104'));
      if (target>=1) {
        for (const row of degraded) (await addReading.run('PUMP-104',row.date,JSON.stringify(row),1));
      }
      if (target>=2) {
        const history=(await stmt("SELECT data FROM maya_reading WHERE equipment='PUMP-104' AND scenario=0 AND date < ? ORDER BY date,id").all(day(-2))).map(row=>JSON.parse(row.data));
        (await run('PUMP-104',[...history,...degraded]));
      }
      if (target>=3) (await stmt('UPDATE maya_alert SET reviewed=1 WHERE equipment=?').run('PUMP-104'));
      if (target>=4) (await stmt('INSERT INTO maya_transfer VALUES(?,?,?,?)').run('BRG-A',1,target>=6 ? 'Completed' : 'Recommended',day(3)));
      if (target>=5) {
        const done=target>=6;
        (await stmt('INSERT INTO maya_work VALUES(?,?,?,?,?,?,?)').run('PUMP-104',done?'Completed':'Scheduled','Mechanical Team A',day(4),done?4:null,done?4900000:null,done?'Drive-end bearing wear':null));
        if (done) {
          if (available((await getPart.get('BRG-A-N')))<1) fail(409,'Transfer stock unavailable.');
          (await stock.run(-1,0,'BRG-A-N'));
          (await stock.run(1,1,'BRG-A'));
          (await stock.run(-1,-1,'BRG-A'));
          (await stmt('INSERT INTO maya_usage VALUES(?,?)').run('BRG-A',1));
        }
      }
      (await stmt('UPDATE maya_demo SET step=?,revision=revision+1 WHERE id=1').run(target));
      (await log(['PUMP-104 demo reset','PUMP-104 · vibration increased','PUMP-104 · statistical anomaly detected','PUMP-104 · bearing replacement confirmed','BRG-A · internal transfer recommended','PUMP-104 · shutdown scheduled','PUMP-104 · repair completed and bearing consumed','PUMP-104 · financial impact calculated'][target]));
    }));
  }
  async function dashboard() {
    const demo=(await getDemo.get());
    const alerts=(await stmt('SELECT * FROM maya_alert').all()).map(row=>{
      const evidence=JSON.parse(row.evidence);
      const flagged=Object.values(evidence).filter(value=>value.persistent||value.thresholdAlert);
      return {...row,evidence,flagged:flagged.length,score:Math.max(0,...flagged.map(value=>value.score))};
    }).filter(alert=>alert.flagged);
    const fleet=(await stmt(`SELECT asset.*,profile.line,profile.manufacturer,profile.state,
      (SELECT data FROM maya_reading WHERE equipment=asset.id ORDER BY date DESC,id DESC LIMIT 1) AS latest_data
      FROM maya_equipment asset LEFT JOIN maya_asset_profile profile ON profile.equipment=asset.id ORDER BY asset.id`).all()).map(row=>{
      const pump=row.id==='PUMP-104';
      const active=alerts.find(alert=>alert.equipment===row.id && !(pump && demo.step>=6));
      const latest=row.latest_data?JSON.parse(row.latest_data):null;
      const vibration=kinds.find(kind=>kind[1]===row.type)?.[4];
      const deviation=latest && vibration ? latest.vibration-vibration : 0;
      const health=pump&&demo.step>=6?'Healthy':row.state==='Offline'||row.state==='Maintenance'?row.state:deviation>=1.2?'Critical':deviation>=.5?'Warning':'Healthy';
      const status=pump && demo.step===5 ? 'Maintenance' : active ? 'Critical' : pump && demo.step===1 ? 'Warning' : row.synthetic ? health : 'Learning baseline';
      const {latest_data,...asset}=row;
      return {...asset,status,latest,anomaly:active?.score??null};
    });
    const pipeline=(await stmt('SELECT * FROM maya_case ORDER BY id').all());
    const pumpStage=[null,0,2,3,3,4,6,6][demo.step];
    if (pumpStage!==null) pipeline.unshift({id:'CASE-001',equipment:'PUMP-104',part:'BRG-A',issue:'Drive-end bearing vibration',severity:'Critical',stage:pumpStage,team:'Mechanical Team A',due:day(4),held:0});
    const allHistory=(await stmt('SELECT part,date,quantity FROM maya_consumption_history ORDER BY date').all());
    const inventory=(await stmt('SELECT * FROM maya_part ORDER BY id').all()).map(row=>{
      const demand=pipeline.filter(item=>item.part===row.id && item.stage===3&&!item.held).length
        +(row.id==='BRG-A' && demo.step===5 ? 1 : 0);
      const free=available(row);
      const history=allHistory.filter(entry=>entry.part===row.id);
      const recentHistory=history.filter(event=>event.date>=day(-89)&&event.date<=day(0));
      const monthly=recentHistory.reduce((sum,event)=>sum+event.quantity,0)/3;
      // Historical demand scenarios are reported separately from committed work.
      const forecast={ low:Math.max(demand,Math.floor(monthly*.5)), base:Math.max(demand,Math.ceil(monthly)), high:Math.max(demand,Math.ceil(monthly*1.5)) };
      return {...row,unit:row.id==='OIL-DEMO'?'l':'pcs',forecastShortage:Math.max(0,forecast.base-free),forecastReplenish:Math.max(0,forecast.base+row.safety-free),available:free,demand,projected:free-demand,shortage:Math.max(0,demand-free),replenish:Math.max(0,row.safety-free+demand),history,forecast};
    });
    const counts=Object.fromEntries(await Promise.all(['maya_site','maya_line','maya_component','maya_warehouse','maya_reading','maya_repair','maya_failure','maya_supplier','maya_purchase'].map(async table=>[table,(await stmt('SELECT count(*) AS total FROM '+table).get()).total])));
    const downtime=(await stmt(`SELECT substr(date,1,7) AS month,
      sum(CASE WHEN kind='Emergency' THEN hours ELSE 0 END) AS Unplanned,
      sum(CASE WHEN kind<>'Emergency' THEN hours ELSE 0 END) AS Planned
      FROM maya_repair GROUP BY month ORDER BY month DESC LIMIT 6`).all()).reverse();
    const comparison=(await stmt("SELECT equipment,data FROM maya_reading JOIN maya_equipment ON maya_equipment.id=equipment WHERE type='Pump' AND model='CNP 150' AND equipment<>'PUMP-104' AND date=? AND scenario IN (0,2) AND synthetic=1 ORDER BY equipment LIMIT 5").all(day(0))).map(row=>JSON.parse(row.data));
    const peers=Object.fromEntries(keys.map(key=>[key,comparison.length?comparison.reduce((sum,row)=>sum+row[key],0)/comparison.length:null]));
    return { demo,fleet,inventory,alerts,neuralResults:(await stmt('SELECT equipment,result FROM maya_neural_result').all()).map(row=>({equipment:row.equipment,...JSON.parse(row.result)})),pipeline,stages,counts,downtime,peers,baseline:normal,work:(await stmt('SELECT * FROM maya_work').all()),transfer:(await stmt('SELECT * FROM maya_transfer').all()),consumption:(await stmt('SELECT * FROM maya_usage').all()),
      mapping:(await stmt('SELECT * FROM maya_mapping').get()),activity:(await stmt('SELECT * FROM maya_activity ORDER BY id DESC LIMIT 30').all()),telemetry:await readings('PUMP-104',30),sites,warehouses,thresholds:limits,date:day(0),
      roi:roi(initialROI),roiInputs:initialROI,provider:Boolean(process.env.OPENROUTER_API_KEY),
      similarCase:{equipment:'PUMP-102',date:'2026-10-18',finding:'Drive-end bearing wear',action:'Bearing replaced after inspection'},
      supply:{transferDays:3,orderDays:10,windowDays:4,transferCost:350000,purchaseCost:2800000} };
  }
  return async (method,path,body) => {
    if (method==='GET' && path==='/dashboard') return dashboard();
    if (method==='GET' && path==='/maintenance') return maintenanceRecords();
    if (method==='GET' && path==='/procurement') return (await stmt('SELECT p.*,s.name AS supplier_name,s.lead FROM maya_purchase p JOIN maya_supplier s ON s.id=p.supplier ORDER BY p.date DESC,p.id').all());
    if (method==='GET' && path==='/history') return (await stmt('SELECT r.*,c.name AS component_name FROM maya_repair r LEFT JOIN maya_component c ON c.id=r.component ORDER BY r.date DESC,r.id').all());
    const caseMatch=/^\/pipeline\/(CASE-[0-9]+)$/.exec(path);
    if (caseMatch) {
      if (method==='POST') { (await advanceCase(caseMatch[1],body)); return dashboard(); }
      if (method==='GET') return (await stmt('SELECT stage,note,created FROM maya_case_event WHERE case_id=? ORDER BY id').all(caseMatch[1]));
    }
    if (method==='POST' && path==='/pipeline') {
      const id=code(body?.equipment);
      (await transaction(async ()=>{
        if (id==='PUMP-104') fail(409,'Use the linked PUMP-104 demo scenario.');
        if (!(await stmt('SELECT 1 FROM maya_alert WHERE equipment=?').get(id))) fail(422,'Run an equipment analysis first.');
        if ((await stmt('SELECT 1 FROM maya_case WHERE equipment=? AND stage<6').get(id))) fail(409,'An unresolved case already exists for this asset.');
        const next=(await stmt('SELECT max(CAST(substr(id,6) AS INTEGER)) AS last FROM maya_case').get()).last+1;
        const caseId='CASE-'+String(next).padStart(3,'0');
        const part=(await stmt('SELECT part FROM maya_component WHERE equipment=? ORDER BY id LIMIT 1').get(id))?.part??null;
        (await stmt('INSERT INTO maya_case VALUES(?,?,?,?,?,?,?,?,0)').run(caseId,id,part,'Condition review','High',0,'Mechanical Team 1',day(4)));
        (await caseEvent.run(caseId,0,'Case opened'));
        (await log(id+' · maintenance case opened'));
      }));
      return dashboard();
    }
    if (method==='POST' && path==='/demo') { (await demoStep(body)); return dashboard(); }
    if (method==='POST' && path==='/roi') {
      const values=Object.fromEntries(Object.keys(initialROI).map(key=>[key,number(body?.[key],10000000000)]));
      if (values.converted>values.failures || values.failures>10000 || values.unplanned>8760 || values.planned>8760) fail(400,'Check failure counts and downtime hours.');
      return roi(values);
    }
    if (method==='POST' && path==='/equipment') {
      (await transaction(async ()=>(await addEquipment(body))));
      return dashboard();
    }
    if (method==='POST' && path==='/parts') {
      (await transaction(async ()=>(await addPart(body))));
      return dashboard();
    }
    if (method==='POST' && ['/import/equipment','/import/parts'].includes(path)) {
      if (!Array.isArray(body?.rows) || !body.rows.length || body.rows.length>20) fail(400,'Import 1–20 rows at a time.');
      const add=path.endsWith('/parts') ? addPart : addEquipment;
      (await transaction(async ()=>{ for (const [index,row] of body.rows.entries()) {
        try { (await add(row)); }
        catch (error) {
          if (error.status) fail(error.status,'CSV row '+(index+2)+': '+error.message);
          throw error;
        }
      } }));
      return dashboard();
    }
    const partMatch=/^\/parts\/([A-Z0-9-]+)$/.exec(path);
    if (method==='PATCH' && partMatch) {
      const id=partMatch[1];
      const part=(await getPart.get(id));
      if (!part) fail(404,'Part not found.');
      const physical=number(body?.physical);
      if (id.startsWith('BRG-A') && physical!==part.physical) fail(409,'Scenario stock is managed through the demo.');
      if (physical<part.reserved+part.blocked) fail(409,'Physical stock cannot be less than reserved and blocked stock.');
      (await stmt('UPDATE maya_part SET name=?,warehouse=?,physical=?,safety=?,price=? WHERE id=?').run(label(body?.name),label(body?.warehouse),physical,number(body?.safety),number(body?.price),id));
      (await log('Part updated · '+id)); return dashboard();
    }
    const match=/^\/equipment\/([A-Z0-9-]+)(?:\/(readings|analyze|review))?$/.exec(path);
    if (match) {
      const [,id,action]=match;
      const item=(await getEquipment.get(id));
      if (!item) fail(404,'Equipment not found.');
      if (method==='GET' && !action) {
        const similar=(await stmt('SELECT * FROM maya_equipment WHERE type=? AND model=? AND id<>? ORDER BY abs(hours-?) LIMIT 5').all(item.type,item.model,id,item.hours));
        return {equipment:item,readings:(await readings(id)),similar:await Promise.all(similar.map(async row=>({...row,latest:(await readings(row.id,1))[0]??null}))),
          components:(await stmt('SELECT * FROM maya_component WHERE equipment=? ORDER BY id').all(id)),
          history:(await stmt('SELECT r.*,c.name AS component_name FROM maya_repair r LEFT JOIN maya_component c ON c.id=r.component WHERE r.equipment=? ORDER BY r.date DESC').all(id))};
      }
      if (method==='PATCH' && !action) {
        (await stmt('UPDATE maya_equipment SET name=?,type=?,site=?,model=?,hours=? WHERE id=?').run(label(body?.name),label(body?.type),label(body?.site),label(body?.model),number(body?.hours),id));
        (await log('Equipment updated · '+id)); return dashboard();
      }
      if (method==='POST' && action==='readings') {
        if (!validReading(body)) fail(400,'Enter a positive value for all six sensors.');
        if (typeof body.date!=='string' || !/^\d{4}-\d\d-\d\d$/.test(body.date) || !Number.isFinite(Date.parse(body.date)) || new Date(body.date).toISOString().slice(0,10)!==body.date) fail(400,'Enter a valid date.');
        (await addReading.run(id,body.date,JSON.stringify(Object.fromEntries(keys.map(key=>[key,body[key]]))),-1));
        (await log('Reading added · '+id)); return dashboard();
      }
      if (method==='POST' && action==='analyze') {
        if (!(await run(id))) fail(422,'Learning baseline: at least 15 complete readings are required.');
        (await log('Statistical analysis · '+id)); return dashboard();
      }
      if (method==='POST' && action==='review') {
        if (!['confirmed','rejected'].includes(body?.decision)) fail(400,'Choose confirmed or rejected.');
        const result=await stmt('SELECT result FROM maya_neural_result WHERE equipment=?').get(id);
        if (!result) fail(422,'Run the neural analysis first.');
        await stmt('INSERT INTO maya_neural_review(equipment,model_version,decision) VALUES(?,?,?)').run(id,JSON.parse(result.result).version,body.decision);
        await log('Neural review · '+id+' · '+body.decision);
        return dashboard();
      }
    }
    if (method==='POST' && path==='/chat') {
      if (!process.env.OPENROUTER_API_KEY) fail(503,'Configure OPENROUTER_API_KEY to enable OpenRouter.');
      const question=label(body?.question);
      const language=['en','ru','uz'].includes(body.language)?body.language:'en';
      const mentioned=question.toUpperCase().match(/\b(?:PUMP|CMP|MTR|CONV|CRUSH|MILL|FAN|GBX|HYD|TRK)-\d+\b/)?.[0];
      const requested=mentioned||(typeof body.context==='string'&&/^[A-Z0-9-]{1,32}$/.test(body.context)?body.context:'PUMP-104');
      const seeded=(await getEquipment.get(requested))?.synthetic===1;
      const demo=(await getDemo.get());
      const history=seeded?(await readings(requested,6)):[];
      const repairs=seeded?(await stmt("SELECT date,kind,hours,cost FROM maya_repair WHERE equipment=? AND id NOT LIKE 'WO-CASE-%' ORDER BY date DESC LIMIT 4").all(requested)):[];
      const alert=seeded?(await stmt('SELECT evidence,reviewed FROM maya_alert WHERE equipment=?').get(requested)):null;
      const neural=seeded?(await stmt('SELECT result FROM maya_neural_result WHERE equipment=?').get(requested)):null;
      const context={equipment:seeded?requested:null,history,repairs,analysis:alert?{evidence:JSON.parse(alert.evidence),reviewed:Boolean(alert.reviewed)}:null,neural:neural?JSON.parse(neural.result):null,pumpDemo:requested==='PUMP-104'?{normal,limits,readings:demo.step>=1?degraded:[],step:demo.step}:null};
      await reserveAssistantRequest();
      const response=await fetch('https://openrouter.ai/api/v1/chat/completions',{
        method:'POST',signal:AbortSignal.timeout(20000),
        headers:{Authorization:'Bearer '+process.env.OPENROUTER_API_KEY,'Content-Type':'application/json'},
        body:JSON.stringify({model:process.env.OPENROUTER_MODEL||'openrouter/auto',max_tokens:500,messages:[
          {role:'system',content:'You are MAYA. Respond in '+language+'. Use only the synthetic context. Do not invent data, treat anomaly scores as probabilities, decide operational safety or authorize actions. Context: '+JSON.stringify(context)},
          {role:'user',content:question},
        ]}),
      }).catch(()=>fail(503,'OpenRouter is temporarily unavailable.'));
      if (!response.ok) fail(503,'OpenRouter is temporarily unavailable.');
      const answer=(await response.json()).choices?.[0]?.message?.content;
      if (!answer) fail(503,'OpenRouter returned no answer.');
      return {answer};
    }
    fail(404,'Route not found.');
  };
}
