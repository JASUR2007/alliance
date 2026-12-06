export const stages = ['Detected','AI Analysis','Engineer Review','Parts Preparation','Scheduled','In Progress','Completed'];
export const kinds = [
  ['PUMP','Pump','CNP 150',68,2.5],['MTR','Motor','ABB M3BP',75,2.2],['CONV','Conveyor','BC-1000',54,2.9],
  ['CMP','Compressor','GA 90',76,2.7],['CRUSH','Crusher','JC-160',68,3.4],['MILL','Ball mill','BM-240',61,3.7],
  ['FAN','Fan','IF-90',53,2.1],['GBX','Gearbox','GX-240',66,2.6],['HYD','Hydraulic system','HP-160',57,2.1],['TRK','Haul truck','HT-220',79,3.4],
];
const makeDate = days => new Date(Date.UTC(2026,11,5+days)).toISOString().slice(0,10);

export async function extendDemo(db, transaction) {
  (await db.exec([
    'CREATE TABLE IF NOT EXISTS maya_site(id TEXT PRIMARY KEY)',
    'CREATE TABLE IF NOT EXISTS maya_line(id TEXT PRIMARY KEY,site TEXT REFERENCES maya_site(id))',
    'CREATE TABLE IF NOT EXISTS maya_asset_profile(equipment TEXT PRIMARY KEY REFERENCES maya_equipment(id),line TEXT REFERENCES maya_line(id),manufacturer TEXT,state TEXT)',
    'CREATE TABLE IF NOT EXISTS maya_warehouse(id TEXT PRIMARY KEY,site TEXT REFERENCES maya_site(id))',
    'CREATE TABLE IF NOT EXISTS maya_component(id TEXT PRIMARY KEY,equipment TEXT REFERENCES maya_equipment(id),name TEXT,part TEXT REFERENCES maya_part(id))',
    'CREATE TABLE IF NOT EXISTS maya_repair(id TEXT PRIMARY KEY,equipment TEXT REFERENCES maya_equipment(id),component TEXT REFERENCES maya_component(id),date TEXT,kind TEXT,cause TEXT,hours INTEGER,cost INTEGER,part TEXT REFERENCES maya_part(id))',
    'CREATE TABLE IF NOT EXISTS maya_failure(id TEXT PRIMARY KEY,repair TEXT REFERENCES maya_repair(id),date TEXT)',
    'CREATE TABLE IF NOT EXISTS maya_supplier(id TEXT PRIMARY KEY,name TEXT,lead INTEGER)',
    'CREATE TABLE IF NOT EXISTS maya_purchase(id TEXT PRIMARY KEY,part TEXT REFERENCES maya_part(id),supplier TEXT REFERENCES maya_supplier(id),date TEXT,quantity INTEGER,cost INTEGER,status TEXT)',
    'CREATE TABLE IF NOT EXISTS maya_case(id TEXT PRIMARY KEY,equipment TEXT REFERENCES maya_equipment(id),part TEXT REFERENCES maya_part(id),issue TEXT,severity TEXT,stage INTEGER,team TEXT,due TEXT,held INTEGER NOT NULL DEFAULT 0)',
    'CREATE UNIQUE INDEX IF NOT EXISTS maya_case_open ON maya_case(equipment) WHERE stage < 6',
    'CREATE TABLE IF NOT EXISTS maya_case_event(id INTEGER PRIMARY KEY,case_id TEXT REFERENCES maya_case(id),stage INTEGER,note TEXT,created TEXT DEFAULT CURRENT_TIMESTAMP)',
    'CREATE TABLE IF NOT EXISTS maya_expansion(id INTEGER PRIMARY KEY,size TEXT)'
  ].join(';')));
  if ((await db.prepare('SELECT 1 FROM maya_expansion').get())) return;
  const size = process.env.MAYA_SEED_SIZE || 'full';
  const targets = {small:[30,50,90,60,20,10,5,50],medium:[80,150,365,240,80,20,12,200],full:[150,350,731,600,200,35,20,500]};
  const [assetCount,partCount,days,repairs,failures,cases,suppliers,purchases]=targets[size] || targets.full;
  (await transaction(async ()=>{
    const locations=['Central plant','North mine','South plant'];
    const storage=['Main warehouse','North warehouse','South warehouse','Process stores','Central reserve'];
    for (const [i,site] of locations.entries()) {
      (await db.prepare('INSERT INTO maya_site VALUES(?)').run(site));
      for(let j=0;j<4;j++) (await db.prepare('INSERT INTO maya_line VALUES(?,?)').run('LINE-'+(i*4+j+1),site));
    }
    for(let i=0;i<storage.length;i++) (await db.prepare('INSERT INTO maya_warehouse VALUES(?,?)').run(storage[i],locations[i%3]));
    const parts=(await db.prepare('SELECT id FROM maya_part WHERE id IN (\'BRG-A\',\'BRG-A-N\') OR id BETWEEN \'SP-201\' AND \'SP-248\' ORDER BY id').all()).map(row=>row.id);
    const insertPart=db.prepare('INSERT INTO maya_part VALUES(?,?,?,?,?,?,?,?,?)');
    for(let i=parts.length;i<partCount;i++){
      const code='CAT-'+String(i+1).padStart(3,'0');
      (await insertPart.run(code,['Bearing','Seal','Filter','Transmission','Valve'][i%5]+' '+(i+1),storage[i%5],i%11+1,i%3===0?1:0,0,3,i%7===0?2:0,200000+i*11000));
      parts.push(code);
    }
    const assets=(await db.prepare('SELECT id,type,site FROM maya_equipment WHERE synthetic=1 ORDER BY id').all());
    const insertAsset=db.prepare('INSERT INTO maya_equipment VALUES(?,?,?,?,?,?,1)');
    for(let i=assets.length;i<assetCount;i++){
      const [prefix,type,model]=kinds[i%kinds.length];
      const id=prefix+'-'+(300+i);
      const site=locations[i%3];
      (await insertAsset.run(id,type+' '+(i+1),type,site,model,4000+(i*167)%12000));
      assets.push({id,type,site});
    }
    const profile=db.prepare('INSERT INTO maya_asset_profile VALUES(?,?,?,?)');
    const component=db.prepare('INSERT INTO maya_component VALUES(?,?,?,?)');
    const reading=db.prepare('INSERT INTO maya_reading(equipment,date,data,scenario) VALUES(?,?,?,2)');
    for(const [i,asset] of assets.entries()){
      const [,, ,temperature,vibration]=kinds.find(row=>row[1]===asset.type)||kinds[0];
      const index=(i*97)%assetCount;
      const state=asset.id==='PUMP-104'?'Healthy':index>=assetCount*.98?'Offline':index>=assetCount*.95?'Maintenance':index>=assetCount*.88?'Critical':index>=assetCount*.70?'Warning':'Healthy';
      (await profile.run(asset.id,'LINE-'+(locations.indexOf(asset.site)*4+i%4+1),['MAYA Industrial','Central Mechanical','North Engineering'][i%3],state));
      const componentNames=asset.type==='Pump'?['Drive-end bearing','Mechanical seal','Impeller','Coupling','Drive motor']:['Bearing','Drive assembly','Seal','Lubrication system','Control module'];
      for(let j=0;j<5;j++) (await component.run(asset.id+'-'+(j+1),asset.id,componentNames[j],asset.id==='PUMP-104'&&j===0?'BRG-A':parts[(i*5+j+2)%parts.length]));
      const previous=new Set((await db.prepare('SELECT date FROM maya_reading WHERE equipment=? AND scenario=0').all(asset.id)).map(row=>row.date));
      const batch=[];
      for(let d=1-days;d<=0;d++){
        const date=makeDate(d);
        if(previous.has(date) && (asset.id==='PUMP-104'||d< -21)) continue;
        if(state==='Offline' && d> -7) continue;
        const load=70+5*Math.sin(d*.15+i);
        const wear=((d+731+i*3)%119)/119;
        const season=Math.sin(d*.028)*2;
        const deviation=d>=-12?(d+12)/12*(state==='Critical'?1.8:state==='Warning'?.65:0):0;
        if(previous.has(date)){
          (await db.prepare('DELETE FROM maya_reading WHERE equipment=? AND date=? AND scenario=0').run(asset.id,date));
        }
        batch.push([asset.id,date,JSON.stringify({
          vibration:+(vibration+.2*wear+.07*Math.sin(d*.8+i)+deviation).toFixed(2),
          temperature:+(temperature+season+(load-70)*.3+2*wear+5*deviation).toFixed(2),
          pressure:+(6.3+.15*Math.sin(d*.23+i)-.3*deviation).toFixed(2),
          load:+load.toFixed(1),rpm:Math.round(1460+load*.3),current:+(22+load*.16+deviation).toFixed(1)
        })]);
      }
      if (reading.many) await reading.many(batch);
      else for (const row of batch) await reading.run(...row);
    }
    const repair=db.prepare('INSERT INTO maya_repair VALUES(?,?,?,?,?,?,?,?,?)');
    const failure=db.prepare('INSERT INTO maya_failure VALUES(?,?,?)');
    const componentPart=db.prepare('SELECT part FROM maya_component WHERE id=?');
    for(let i=0;i<repairs;i++){
      const asset=assets[i%assets.length];
      const component=asset.id+'-'+(i%5+1);
      const id='WO-'+(1001+i), date=makeDate(-2-(i*17)%(days-2));
      const kind=i<failures?'Emergency':i%2?'Preventive':'Corrective';
      (await repair.run(id,asset.id,component,date,kind,i<failures?'Confirmed component wear':null,i<failures?8+i%14:2+i%6,850000+i%19*370000,(await componentPart.get(component)).part));
      if(i<failures) (await failure.run('FAIL-'+(i+1),id,date));
    }
    for(let i=0;i<suppliers;i++) (await db.prepare('INSERT INTO maya_supplier VALUES(?,?,?)').run('SUP-'+(i+1),['Central','North','South','Valley','Steppe'][i%5]+' Industrial Supply '+(i+1),3+i%18));
    for(let i=0;i<purchases;i++) (await db.prepare('INSERT INTO maya_purchase VALUES(?,?,?,?,?,?,?)').run('PO-'+(1001+i),parts[i%parts.length],'SUP-'+(i%suppliers+1),makeDate(i<12?i+2:-1-i%(days-1)),1+i%8,900000+i%19*500000,i<12?'Incoming':'Received'));
    const groups=kinds.map(([,type])=>assets.filter(row=>row.id!=='PUMP-104'&&row.type===type));
    const candidates=[];
    for(let i=0;candidates.length<assets.length-1;i++)for(const group of groups)if(group[i])candidates.push(group[i]);
    for(let i=0;i<cases;i++){
      const asset=candidates[i];
      const stage=i%4;
      const part=stage===3&&i<20&&partCount>50?parts[50+Math.floor(i/4)]:parts[2+i%Math.min(parts.length-2,15)];
      if(stage===3&&i<20&&partCount>50) (await db.prepare('UPDATE maya_part SET physical=0,reserved=0,blocked=0 WHERE id=?').run(part));
      const id='CASE-'+String(i+2).padStart(3,'0');
      (await db.prepare('INSERT INTO maya_case VALUES(?,?,?,?,?,?,?,?,0)').run(id,asset.id,part,asset.type==='Pump'?'Vibration deviation':asset.type==='Motor'?'Temperature deviation':'Condition review',i%5===0?'Critical':i%3===0?'High':'Medium',stage,'Mechanical Team '+(i%3+1),makeDate(2+i%12)));
      (await db.prepare('INSERT INTO maya_case_event(case_id,stage,note) VALUES(?,?,?)').run(id,stage,'Synthetic case opened in '+stages[stage]));
    }
    (await db.prepare('INSERT INTO maya_expansion VALUES(1,?)').run(size in targets?size:'full'));
  }));
}
