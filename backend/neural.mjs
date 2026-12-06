const sensors=['vibration','temperature','pressure','load','rpm','current'];
const version='pump-ae-demo-v1';
const median=values=>{const sorted=[...values].sort((a,b)=>a-b);return sorted[Math.floor(sorted.length/2)];};
const sigmoid=x=>1/(1+Math.exp(-Math.max(-20,Math.min(20,x))));

// A small 6-3-6 autoencoder trained only on the earlier readings of one pump.
export function trainPumpDetector(rows) {
  if (rows.length<30 || rows.some(row=>sensors.some(key=>!Number.isFinite(row[key])||row[key]<=0))) return null;
  const ordered=[...rows].sort((a,b)=>a.date.localeCompare(b.date));
  const split=Math.min(ordered.length-6,Math.floor(ordered.length*.7));
  const train=ordered.slice(0,split);
  const center=sensors.map(key=>median(train.map(row=>row[key])));
  const scale=sensors.map((key,i)=>Math.max(median(train.map(row=>Math.abs(row[key]-center[i])))*1.4826,center[i]*.02));
  const vector=row=>sensors.map((key,i)=>Math.max(-8,Math.min(8,(row[key]-center[i])/scale[i]))/8);
  const w1=Array.from({length:3},(_,j)=>Array.from({length:6},(_,i)=>Math.sin((j+1)*17+(i+1)*13)*.12));
  const w2=Array.from({length:6},(_,i)=>Array.from({length:3},(_,j)=>Math.cos((i+1)*11+(j+1)*7)*.12));
  const b1=[0,0,0],b2=Array(6).fill(0);
  const forward=x=>{const h=w1.map((weights,j)=>sigmoid(weights.reduce((sum,w,i)=>sum+w*x[i],b1[j])));const y=w2.map((weights,i)=>weights.reduce((sum,w,j)=>sum+w*h[j],b2[i]));return {h,y};};
  for(let epoch=0;epoch<120;epoch++) for(const row of train){
    const x=vector(row),{h,y}=forward(x);
    const delta=y.map((value,i)=>Math.max(-2,Math.min(2,value-x[i])));
    const hidden=h.map((value,j)=>value*(1-value)*delta.reduce((sum,d,i)=>sum+d*w2[i][j],0));
    for(let i=0;i<6;i++){for(let j=0;j<3;j++)w2[i][j]-=.012*delta[i]*h[j];b2[i]-=.012*delta[i];}
    for(let j=0;j<3;j++){for(let i=0;i<6;i++)w1[j][i]-=.012*hidden[j]*x[i];b1[j]-=.012*hidden[j];}
  }
  const evaluate=row=>{const x=vector(row),{y}=forward(x);const contributions=Object.fromEntries(sensors.map((key,i)=>[key,+((x[i]-y[i])**2).toFixed(5)]));return {score:+(Object.values(contributions).reduce((a,b)=>a+b,0)/6).toFixed(5),contributions};};
  const validation=ordered.slice(split,-3).map(row=>evaluate(row).score);
  const threshold=+(Math.max(...validation,0.0001)*1.5).toFixed(5);
  const recent=ordered.slice(-3).map(evaluate);
  return {version,score:recent.at(-1).score,threshold,anomaly:recent.filter(row=>row.score>threshold).length>=2,contributions:recent.at(-1).contributions,trainingCount:train.length,validationCount:validation.length,validatedOnRealFailures:false};
}
