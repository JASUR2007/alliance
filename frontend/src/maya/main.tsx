import { StrictMode, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { BrowserRouter, Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import 'remixicon/fonts/remixicon.css';
import './maya.css';
import { uz } from './uz';
import { currentLanguage, localizePage } from './language';
import { displayDate, inputDate } from './dates';

const sensors = { vibration:'mm/s', temperature:'°C', pressure:'bar', load:'%', rpm:'RPM', current:'A' };
type Sensor = keyof typeof sensors;
type Reading = Record<Sensor, number> & {date:string};
type Equipment = {id:string;name:string;model:string;type:string;site:string;hours:number;status:string;line?:string;manufacturer?:string;latest?:Reading|null;anomaly?:number|null};
type Part = {unit:string;forecastShortage:number;forecastReplenish:number;id:string;name:string;warehouse:string;physical:number;reserved:number;blocked:number;available:number;demand:number;shortage:number;incoming:number;safety:number;projected:number;replenish:number;price:number;history:{date:string;quantity:number}[];forecast:{low:number;base:number;high:number}};
type Evidence = {value:number;baseline:number;score:number;persistent:boolean;thresholdAlert:boolean;threshold:number};
type Alert = {equipment:string;reviewed:number;score:number;flagged:number;evidence:Record<Sensor,Evidence>};
type NeuralResult = {equipment:string;version:string;score:number;threshold:number;anomaly:boolean;contributions:Record<Sensor,number>;trainingCount:number;validationCount:number;validatedOnRealFailures:boolean};
type ROI = {before:number;after:number;remaining:number;additional:number;avoided:number;gross:number;net:number;roi:number|null};
type Data = {
  demo:{step:number;revision:number}; fleet:Equipment[]; inventory:Part[]; alerts:Alert[]; neuralResults:NeuralResult[];
  work:{equipment:string;status:string;team:string;date:string;duration:number|null;cost:number|null;cause:string|null}[];
  transfer:{part:string;quantity:number;status:string;arrival:string}[];
  consumption:{part:string;quantity:number}[];
  mapping:{equipment:string;component:string;part:string;quantity:number};
  telemetry:Reading[]; thresholds:Record<Sensor,number>; activity:{id:number;message:string;created:string}[];
  sites:string[]; warehouses:string[]; date:string; roi:ROI; roiInputs:Record<string,number>; provider:boolean;
  similarCase:{equipment:string;date:string;finding:string;action:string};
  supply:{transferDays:number;orderDays:number;windowDays:number;transferCost:number;purchaseCost:number};
  pipeline:MaintenanceCase[]; stages:string[]; counts:Record<string,number>;
  downtime:{month:string;Planned:number;Unplanned:number}[]; peers:Record<Sensor,number|null>; baseline:Record<Sensor,number>;
};
type MaintenanceCase={id:string;equipment:string;part:string|null;issue:string;severity:string;stage:number;team:string;due:string;held:number};
type Repair={id:string;equipment:string;component_name:string|null;date:string;kind:string;hours:number;cost:number;part:string;cause:string|null};
type Detail = {equipment:Equipment;readings:Reading[];similar:(Equipment & {latest:Reading|null})[];components:{id:string;name:string;part:string}[];history:Repair[]};
const colors=['#2563eb','#12ad87','#f4a426','#ee5d6c','#7c89a3'];
const nav = [
  ['/', 'Industrial Overview', 'Обзор', 'Umumiy', 'dashboard-3-line'],
  ['/pipeline', 'Pipeline', 'Стадии ремонта', 'Jarayon', 'flow-chart'],
  ['/equipment', 'Equipment', 'Оборудование', 'Uskunalar', 'settings-3-line'],
  ['/maintenance', 'Maintenance', 'Ремонт', 'Taʼmirlash', 'tools-line'],
  ['/inventory', 'Inventory', 'Запасы', 'Zaxiralar', 'stack-line'],
  ['/procurement', 'Procurement', 'Закупки', 'Xaridlar', 'truck-line'],
  ['/analytics', 'Reports & Analytics', 'Отчёты и аналитика', 'Hisobotlar va tahlil', 'bar-chart-2-line'],
  ['/ai-assistant', 'AI Assistant', 'AI-ассистент', 'AI yordamchi', 'sparkling-2-line'],
  ['/data-sources', 'Data Sources', 'Источники данных', 'Maʼlumot manbalari', 'database-2-line'],
  ['/settings', 'Settings', 'Настройки', 'Sozlamalar', 'equalizer-line'],
];
const steps = [
  ['Normal operation','Review the latest PUMP-104 readings and the internal operating baseline.'],
  ['Equipment degradation','Inspect the simulated increase in vibration and temperature and the drop in outlet pressure.'],
  ['Statistical anomaly','Compare the deviation with the historical baseline and a similar pump record.'],
  ['Engineer review','Record that inspection confirmed the need to replace the drive-end bearing.'],
  ['Warehouse check','Compare the shortage at the main warehouse with the transfer and purchase lead times.'],
  ['Schedule maintenance','Use the day-four production window after the engineer confirms the schedule.'],
  ['Complete maintenance','Record the transfer, bearing consumption, downtime and confirmed cause.'],
  ['Business impact','Compare estimated annual downtime and cost in the illustrative ROI model.'],
];
const actions = ['Simulate degradation','Run statistical analysis','Confirm engineer diagnosis','Check warehouse stock','Confirm shutdown window','Confirm completed repair','Show business impact'];
const format = (value:number) => new Intl.NumberFormat('uz-Latn-UZ').format(value);
const money = (value:number) => format(value) + ' so‘m';
const icon = (name:string) => <i className={'ri-'+name} aria-hidden="true"/>;
const lineName = (value?:string) => value?.replace(/^LINE-(\d+)$/, '$1-liniya');

const themes = {
  light: {label:'Yorug‘', description:'Yorug‘ ko‘rinish', icon:'sun-line'},
  dark: {label:'Qorong‘i', description:'Qorong‘i ko‘rinish', icon:'moon-line'},
  system: {label:'Tizim', description:'Qurilma sozlamasiga mos', icon:'computer-line'},
};
type Theme = keyof typeof themes;

function ThemeControl() {
  const [theme,setTheme] = useState<Theme>(() => {
    const saved=localStorage.getItem('maya-theme');
    return saved==='light'||saved==='dark'?saved:'system';
  });
  const [open,setOpen]=useState(false);
  const root=useRef<HTMLDivElement>(null);
  const trigger=useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    localStorage.setItem('maya-theme',theme);
    const preference=window.matchMedia('(prefers-color-scheme: dark)');
    const apply=()=>{ document.documentElement.dataset.theme=theme==='system'?(preference.matches?'dark':'light'):theme; };
    apply();
    if (theme==='system') preference.addEventListener('change',apply);
    return()=>preference.removeEventListener('change',apply);
  },[theme]);
  useEffect(()=>{
    if (!open) return;
    const dismiss=(event:PointerEvent)=>{if(event.target instanceof Node&&!root.current?.contains(event.target))setOpen(false);};
    const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'){setOpen(false);trigger.current?.focus();}};
    document.addEventListener('pointerdown',dismiss);
    document.addEventListener('keydown',escape);
    return()=>{document.removeEventListener('pointerdown',dismiss);document.removeEventListener('keydown',escape);};
  },[open]);
  function selectTheme(value:Theme) {
    const html=document.documentElement;
    const next=value==='system'?(window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):value;
    const apply=()=>{
      html.dataset.theme=next;
      flushSync(()=>{setTheme(value);setOpen(false);});
      trigger.current?.focus();
    };
    if (html.dataset.theme===next || !document.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      apply();
      return;
    }
    const rect=trigger.current?.getBoundingClientRect();
    const x=rect?rect.left+rect.width/2:window.innerWidth;
    const y=rect?rect.top+rect.height/2:0;
    html.style.setProperty('--theme-origin',x+'px '+y+'px');
    html.style.setProperty('--theme-radius',Math.hypot(Math.max(x,window.innerWidth-x),Math.max(y,window.innerHeight-y))+'px');
    document.startViewTransition(apply);
  }
  return <div className="theme-control" ref={root}>
    <button ref={trigger} className="theme-trigger" type="button" aria-label="Mavzuni almashtirish" aria-expanded={open} aria-controls="theme-picker" onClick={()=>setOpen(!open)}>
      {icon(themes[theme].icon)}
    </button>
    {open&&<fieldset id="theme-picker" className="theme-picker">
      <legend>Ko‘rinish mavzusi</legend>
      {(Object.keys(themes) as Theme[]).map(value=><label className="theme-choice" key={value}>
        <input type="radio" name="maya-theme" checked={theme===value} onChange={()=>selectTheme(value)} onClick={()=>{if(theme===value){setOpen(false);trigger.current?.focus();}}}/>
        <span className={'theme-preview preview-'+value} aria-hidden="true">{icon(themes[value].icon)}</span>
        <span><b>{themes[value].label}</b><small>{themes[value].description}</small></span>
        {theme===value&&icon('check-line')}
      </label>)}
    </fieldset>}
  </div>;
}
function toMessage(error:unknown) { return error instanceof Error ? error.message : 'Request failed.'; }

async function api<T>(path:string, body?:unknown, method='POST'):Promise<T> {
  const base=import.meta.env.VITE_API_URL || '';
  const response=await fetch(base+'/api/maya'+path,body===undefined?undefined:{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const data=await response.json();
  if (!response.ok) throw new Error(uz(data.error || 'Request failed.'));
  return data;
}
function Panel({title,sub,children,extra}:{title:string;sub?:string;children:ReactNode;extra?:ReactNode}) {
  return <section className="panel"><div className="panel-head"><div><h2>{uz(title)}</h2>{sub&&<p>{uz(sub)}</p>}</div>{extra}</div>{children}</section>;
}
function Badge({value}:{value:string}) {
  const status=value.toLowerCase();
  const tone=['critical','shortage'].includes(status)?'red':['warning','learning baseline','recommended','pending review'].includes(status)?'amber':['healthy','completed','confirmed','available'].includes(status)?'green':'blue';
  return <span className={'badge '+tone}>{uz(value)}</span>;
}
const tashkentTime=new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'Asia/Tashkent'});
function eventTime(value:string) {
  const timestamp=new Date(value.includes('T')?value:value.replace(' ','T')+'Z');
  return Number.isNaN(timestamp.getTime())?'—':tashkentTime.format(timestamp);
}
function Table({head,rows,pageSize=25}:{head:string[];rows:ReactNode[][];pageSize?:number}) {
  const [page,setPage]=useState(0);
  const pages=Math.max(1,Math.ceil(rows.length/pageSize));
  const current=Math.min(page,pages-1);
  return rows.length?<><div className="table-wrap"><table><thead><tr>{head.map(name=><th key={name} scope="col">{uz(name)}</th>)}</tr></thead><tbody>{rows.slice(current*pageSize,(current+1)*pageSize).map((row,i)=><tr key={i}>{row.map((cell,j)=><td key={j}>{typeof cell==='string'?uz(cell):cell}</td>)}</tr>)}</tbody></table></div>
    {pages>1&&<div className="toolbar"><button disabled={!current} onClick={()=>setPage(current-1)}>Oldingi sahifa</button><span>{current+1} / {pages} · {rows.length} ta yozuv</span><button disabled={current+1>=pages} onClick={()=>setPage(current+1)}>Keyingi sahifa</button></div>}</>:<div className="empty">Ko‘rsatish uchun yozuvlar yo‘q.</div>;
}
function exportCSV(name:string, head:string[], rows:(string|number)[][]) {
  const escape=(value:string|number)=>{
    const content=typeof value==='string' && /^[=+\-@\t\r]/.test(value)?"'"+value:String(value);
    return '"'+content.replaceAll('"','""')+'"';
  };
  const file=new Blob([[head,...rows].map(row=>row.map(escape).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});
  const url=URL.createObjectURL(file);
  const a=document.createElement('a'); a.href=url; a.download=name+'.csv'; a.click();
  window.setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function Trend({readings,sensor,threshold,baseline,peers}:{readings:Reading[];sensor:Sensor;threshold?:number;baseline?:number;peers?:number|null}) {
  if (!readings.length) return <div className="empty">O‘lchovlar mavjud emas.</div>;
  return <div className="chart"><ResponsiveContainer width="100%" height="100%">
    <AreaChart data={readings} margin={{top:12,right:16,bottom:4,left:2}}>
      <CartesianGrid stroke="var(--line)" vertical={false} strokeDasharray="4 4"/>
      <XAxis dataKey="date" tickFormatter={date=>displayDate(date)} minTickGap={24} tickLine={false} axisLine={false} tick={{fontSize:11,fill:'var(--muted)'}}/>
      <YAxis domain={['auto','auto']} width={37} tickLine={false} axisLine={false} tick={{fontSize:11,fill:'var(--muted)'}}/>
      <Tooltip formatter={value=>value+' '+sensors[sensor]} contentStyle={{background:'var(--surface)',borderColor:'var(--line)',color:'var(--text)'}}/>
      {threshold!==undefined&&<ReferenceLine y={threshold} stroke="#f4a426" strokeDasharray="5 4" ifOverflow="extendDomain"/>}
      {baseline!==undefined&&<ReferenceLine y={baseline} stroke="#12ad87" strokeDasharray="3 3" ifOverflow="extendDomain"/>}
      {peers!=null&&<ReferenceLine y={peers} stroke="#7c89a3" ifOverflow="extendDomain"/>}
      <Area type="linear" dataKey={sensor} name={uz(sensor)} stroke="#2563eb" strokeWidth={2} fill="#2563eb" fillOpacity={.12} isAnimationActive={false}/>
    </AreaChart>
  </ResponsiveContainer></div>;
}
function GroupBars({data,fields,label}:{data:object[];fields:string[];label:string}) {
  return <div className="chart"><ResponsiveContainer width="100%" height="100%"><BarChart data={data} margin={{top:10,right:10,bottom:3,left:0}}>
    <CartesianGrid stroke="var(--line)" vertical={false} strokeDasharray="4 4"/><XAxis dataKey={label} tickFormatter={value=>uz(String(value))} tickLine={false} axisLine={false} tick={{fontSize:11,fill:'var(--muted)'}}/>
    <YAxis width={33} allowDecimals={false} axisLine={false} tickLine={false} tick={{fontSize:11,fill:'var(--muted)'}}/><Tooltip labelFormatter={value=>uz(String(value))} contentStyle={{background:'var(--surface)',borderColor:'var(--line)',color:'var(--text)'}}/><Legend iconType="circle" iconSize={8}/>
    {fields.map((field,index)=><Bar key={field} dataKey={field} name={uz(field)} fill={colors[index]} radius={[3,3,0,0]} maxBarSize={38} isAnimationActive={false}/>)}
  </BarChart></ResponsiveContainer></div>;
}
function FleetTable({rows}:{rows:Equipment[]}) {
  return <Table pageSize={Math.max(1,rows.length)} head={['Equipment','Type / Model','Site / Line','Hours','Temp.','Vibration','Anomaly','Status']} rows={rows.map(row=>[
    <Link to={'/equipment/'+row.id}><strong>{row.id}</strong><small>{uz(row.name)}</small></Link>,
    <>{uz(row.type)}<small>{row.model}</small></>,<span className="equipment-site">{uz(row.site)}<small>{lineName(row.line)}</small></span>,format(row.hours)+' soat',
    row.latest?row.latest.temperature+' °C':'—',row.latest?row.latest.vibration+' mm/s':'—',row.anomaly?.toFixed(1)??'—',<Badge value={row.status}/>,
  ])}/>;
}
function Demo({data,change,close,busy}:{data:Data;change:(step:number,confirmed?:boolean)=>void;close:()=>void;busy:boolean}) {
  const current=data.demo.step;
  return <Panel title="PUMP-104 namoyishi" sub="Sun’iy telemetriya · Muhandis tasdig‘i talab etiladi" extra={<button className="icon" title="Namoyishdan chiqish" aria-label="Namoyishdan chiqish" onClick={close}>{icon('close-line')}</button>}>
    <div className="demo-body">
      <div className="steps">{steps.map(([title],i)=><span key={uz(title)} className={i<=current?'filled':''} title={uz(title)}/>)}</div>
      <small className="step-count">BOSQICH {current+1} / 8</small><h3>{uz(steps[current][0])}</h3><p>{uz(steps[current][1])}</p>
      {current<3&&<div className="readings">{(['vibration','temperature','pressure'] as Sensor[]).map(key=><div key={key}><small>{uz(key)}</small><b>{data.telemetry.at(-1)?.[key]} {sensors[key]}</b></div>)}</div>}
      {current===2&&<p><Link to="/equipment/PUMP-104?tab=AI+Analysis">Og‘ish dalillari va o‘xshash holat →</Link></p>}
      {current===3&&<p>Tasdiqlangan detal mosligi · <strong>{data.mapping.part} × {data.mapping.quantity}</strong></p>}
      {current===4&&<p><Link to="/procurement">Ko‘chirish muddati: {data.supply.transferDays} kun · xarid muddati: {data.supply.orderDays} kun →</Link></p>}
      {current===5&&<p><Link to="/maintenance">{data.work[0]?.team} · {data.work[0]?.date}</Link></p>}
      {current===6&&<p>{data.work[0]?.cause} · {data.work[0]?.duration} soat to‘xtash</p>}
      {current===7&&<p><strong>{money(data.roi.net)}</strong> yillik taxminiy sof tejam. <Link to="/analytics">ROI kalkulyatorini ochish →</Link></p>}
      <div className="actions">
        <button disabled={!current||busy} onClick={()=>change(current-1)}>Oldingi</button>
        {current<7&&<button className="primary" disabled={busy} onClick={()=>{
          const needs=[2,4,5].includes(current);
          if (!needs||window.confirm(uz(actions[current])+' — namoyish uchun tasdiqlaysizmi?')) change(current+1,needs);
        }}>{uz(actions[current])} {icon('arrow-right-line')}</button>}
        <button disabled={!current||busy} onClick={()=>change(0)}>Qayta boshlash</button>
      </div>
    </div>
  </Panel>;
}
function Overview({data,fleet,demo}:{data:Data;fleet:Equipment[];demo:ReactNode}) {
  const distribution=['Healthy','Warning','Critical','Maintenance','Offline','Learning baseline'].map((name,index)=>({name,value:fleet.filter(row=>row.status===name).length,color:[colors[1],colors[2],colors[3],colors[0],colors[4],'#b8c2d4'][index]}));
  const cases=data.pipeline.filter(item=>item.stage<6&&fleet.some(asset=>asset.id===item.equipment));
  const shortages=data.inventory.filter(row=>row.shortage>0);
  const cards=[
    ['Total equipment',fleet.length,'settings-3-line','/equipment','blue'],
    ['Healthy equipment',distribution[0].value,'heart-pulse-line','/equipment','green'],
    ['Active pipeline cases',cases.length,'flow-chart','/pipeline','amber'],
    ['Critical equipment',distribution[2].value,'alarm-warning-line','/equipment','red'],
    ['Parts shortages',shortages.length,'stack-line','/inventory','amber'],
    ['Estimated annual savings',Math.round(data.roi.net/1000000)+' mln so‘m','line-chart-line','/analytics','blue'],
  ];
  const [period,setPeriod]=useState(14);
  const [sensor,setSensor]=useState<Sensor>('vibration');
  const [watched,setWatched]=useState('PUMP-104');
  const [watchedReadings,setWatchedReadings]=useState<Reading[]>([]);
  useEffect(()=>{let active=true;setWatchedReadings([]);if(watched!=='PUMP-104')api<Detail>('/equipment/'+watched).then(detail=>{if(active)setWatchedReadings(detail.readings);}).catch(()=>{});return()=>{active=false;};},[watched]);
  const priority=[...fleet].sort((a,b)=>Number(b.status==='Critical')-Number(a.status==='Critical'));
  const types=[...new Set(priority.map(row=>row.type))];
  const spotlight=types.map(type=>priority.find(row=>row.type===type)!).slice(0,5);
  const bearing=data.inventory.find(row=>row.id==='BRG-A');
  return <>
    <div className="kpis">{cards.map(([label,value,glyph,path,tone])=><Link className="kpi" to={String(path)} key={label}>
      <span className={'kpi-icon '+tone}>{icon(String(glyph))}</span><span className="kpi-label">{uz(String(label))}</span><strong>{value}</strong>
    </Link>)}</div>
    {demo}
    <div className="columns">
      <Panel title="Uskuna holatini kuzatish" sub={watched+' · '+sensors[sensor]+' · Yashil: me’yor · Kulrang: o‘xshash uskunalar o‘rtachasi · Sariq: chegara'} extra={<div className="actions"><select aria-label="Uskuna" value={watched} onChange={e=>setWatched(e.target.value)}>{fleet.map(asset=><option key={asset.id} value={asset.id}>{asset.id} · {uz(asset.type)}</option>)}</select><select aria-label="Kuzatuv sensori" value={sensor} onChange={e=>setSensor(e.target.value as Sensor)}>{(['vibration','temperature','pressure','load'] as Sensor[]).map(key=><option key={key} value={key}>{uz(key)}</option>)}</select><select aria-label="Grafik davri" value={period} onChange={e=>setPeriod(Number(e.target.value))}><option value={7}>7 kun</option><option value={14}>14 kun</option><option value={30}>30 kun</option></select></div>}>
        <Trend readings={(watched==='PUMP-104'?data.telemetry:watchedReadings).slice(-period)} sensor={sensor} threshold={fleet.find(asset=>asset.id===watched)?.type==='Pump'?data.thresholds[sensor]:undefined} baseline={watched==='PUMP-104'?data.baseline[sensor]:undefined} peers={watched==='PUMP-104'?data.peers[sensor]:undefined}/>
      </Panel>
      <Panel title="Uskunalar holati" sub="Tanlangan uskunalar bo‘yicha holatlar taqsimoti">
        <div className="donut"><ResponsiveContainer><PieChart><Pie data={distribution} dataKey="value" innerRadius="62%" outerRadius="94%" stroke="none" isAnimationActive={false}>{distribution.map(row=><Cell key={row.name} fill={row.color}/>)}</Pie><Tooltip/></PieChart></ResponsiveContainer><div className="donut-total"><strong>{fleet.length}</strong><small>Uskunalar</small></div></div>
        <div className="legend">{distribution.map(row=><span key={row.name}><i style={{background:row.color}}/>{uz(row.name)} <b>{row.value}</b></span>)}</div>
      </Panel>
    </div>
    <div className="columns">
      <Panel title="Zaxira va prognoz talab" sub="Sun’iy ma’lumotlar bo‘yicha 30 kunlik talab taxmini"><GroupBars data={[...shortages,...data.inventory.filter(row=>!row.shortage)].slice(0,6).map(row=>({part:row.id,Available:row.available,Forecast:row.forecast.base,Incoming:row.incoming}))} fields={['Available','Forecast','Incoming']} label="part"/></Panel>
      <Panel title="MAYA tahliliy tavsiyalari" sub="Sun’iy yozuvlar · Muhandis tekshiruvi kerak">
        <div className="insights-list">
          {data.alerts.slice(0,2).map(row=><div key={row.equipment}><Link to={'/equipment/'+row.equipment+'?tab=AI+Analysis'}><b>{row.equipment} · statistik og‘ish</b></Link><p>Barqaror og‘ish bali {row.score.toFixed(2)}. Tekshiruvga qaror berishdan oldin sensor og‘ishlarini ko‘ring.</p></div>)}
          {shortages.slice(0,2).map(row=><div key={row.id}><Link to="/inventory"><b>{row.id} · ehtiyot qism tanqisligi</b></Link><p>{row.shortage} dona yetishmaydi. Ombor yoki yetkazib beruvchi imkoniyatlarini ko‘ring.</p></div>)}
          <div><Link to="/procurement"><b>PUMP-104 · profilaktika uchun to‘xtash vaqti</b></Link><p>Kun {data.supply.windowDays} (namoyish). Muhandis tasdig‘i kerak.</p></div>
          <Link to="/ai-assistant?context=PUMP-104">MAYA yordamchisidan so‘rash →</Link>
        </div>
      </Panel>
    </div>
    <div className="columns">
      <Panel title="Jarayon bosqichlari bo‘yicha taqsimot"><GroupBars data={data.stages.map((stage,index)=>({stage,Cases:cases.filter(item=>item.stage===index).length}))} fields={['Cases']} label="stage"/></Panel>
      <Panel title="BRG-A prognoz zaxirasi"><GroupBars data={[{name:'Now',Balance:bearing?.available??0,Safety:bearing?.safety??0},{name:'Required date',Balance:bearing?.projected??0,Safety:bearing?.safety??0}]} fields={['Balance','Safety']} label="name"/></Panel>
    </div>
    <div className="columns">
      <Panel title="Rejali va rejasiz to‘xtash" sub="Sun’iy ta’mirlash tarixida qayd etilgan soatlar"><GroupBars data={data.downtime} fields={['Planned','Unplanned']} label="month"/></Panel>
      <Panel title="Ustuvor ta’mirlash holatlari" extra={<Link to="/pipeline">Ta’mirlash jarayonini ochish →</Link>}><Table head={['Case','Equipment','Stage','Due']} rows={[...cases].sort((a,b)=>Number(b.severity==='Critical')-Number(a.severity==='Critical')).slice(0,5).map(row=>[<Link to={'/pipeline?case='+row.id}>{row.id}</Link>,row.equipment,data.stages[row.stage],row.due])}/></Panel>
    </div>
    <div className="columns">
      <Panel title="Equipment watchlist" sub="Har xil turdagi uskunalar · har bir turda avval kritik holatlar" extra={<Link to="/equipment">Uskunalarni ko‘rish →</Link>}><FleetTable rows={spotlight}/></Panel>
      <Panel title="So‘nggi faoliyat" sub="Saqlangan tizim hodisalari"><Activity data={data}/></Panel>
    </div>
  </>;
}
function Activity({data}:{data:Data}) {
  return <ul className="activity">{data.activity.slice(0,6).map(row=><li key={row.id}>{icon('time-line')}<span>{uz(row.message)}<small>{eventTime(row.created)} · Toshkent</small></span></li>)}</ul>;
}

function ObjectForm({fields,initial={},onSubmit,button='Save'}:{fields:[string,string,string?][];initial?:Record<string,string|number>;onSubmit:(body:Record<string,string|number>)=>Promise<unknown>;button?:string}) {
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form=event.currentTarget;
    const values=new FormData(form);
    const body=Object.fromEntries(fields.map(([key,,type])=>[key,type==='number'?Number(values.get(key)):type==='date'?inputDate(String(values.get(key))):String(values.get(key))]));
    setBusy(true);setError('');
    try { await onSubmit(body); } catch (failure) {setError(toMessage(failure));} finally {setBusy(false);}
  }
  return <form className="form" onSubmit={submit}>
    {fields.map(([key,label,type])=><label key={key}>{uz(label)}<input name={key} type={type==='date'?'text':type||'text'} placeholder={type==='date'?'dd/mm/yyyy':undefined} pattern={type==='date'?'[0-9]{2}/[0-9]{2}/[0-9]{4}':undefined} inputMode={type==='date'?'numeric':undefined} required defaultValue={type==='date'?displayDate(String(initial[key]??'')):initial[key]} min={type==='number'?0:undefined} step={type==='number'&&key in sensors?'any':undefined}/></label>)}
    <button className="primary" disabled={busy}>{uz(button)}</button>
    {error&&<p className="error" role="alert">{uz(error)}</p>}
  </form>;
}
const equipmentFields:[string,string,string?][]=[['id','Equipment code'],['name','Equipment name'],['type','Type'],['site','Site'],['model','Model'],['hours','Operating hours','number']];
type Mutation = (path:string,body:unknown,method?:string)=>Promise<Data>;
function Pipeline({data,mutate,openDemo,site}:{data:Data;mutate:Mutation;openDemo:()=>void;site:string}) {
  const navigate=useNavigate();
  const {search}=useLocation();
  const selected=data.pipeline.find(row=>row.id===new URLSearchParams(search).get('case'));
  useEffect(()=>{
    if(!selected)return;
    const previous=document.activeElement as HTMLElement|null;
    const overflow=document.body.style.overflow;
    document.body.style.overflow='hidden';
    const close=(event:KeyboardEvent)=>{if(event.key==='Escape')navigate('/pipeline');};
    document.addEventListener('keydown',close);
    return()=>{document.body.style.overflow=overflow;document.removeEventListener('keydown',close);previous?.focus();};
  },[selected?.id,navigate]);
  const [mode,setMode]=useState('Table');
  const [severity,setSeverity]=useState('');
  const [team,setTeam]=useState('');
  const [type,setType]=useState('');
  const [due,setDue]=useState('');
  const [events,setEvents]=useState<{stage:number;note:string;created:string}[]>([]);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const assets=new Map(data.fleet.map(row=>[row.id,row]));
  useEffect(()=>{
    let current=true;
    if (selected) api<typeof events>('/pipeline/'+selected.id).then(rows=>{if(current)setEvents(rows);}).catch(failure=>{if(current)setError(toMessage(failure));});
    return()=>{current=false;};
  },[selected?.id,selected?.stage]);
  const matching=data.pipeline.filter(row=>(!severity||severity===row.severity)&&(!team||team===row.team)&&(!type||assets.get(row.equipment)?.type===type)&&(!site||assets.get(row.equipment)?.site===site)&&(!/^\d{2}\/\d{2}\/\d{4}$/.test(due)||row.due<=inputDate(due)));
  const part=data.inventory.find(row=>row.id===selected?.part);
  const go=(id:string)=>{setError('');setEvents([]);navigate('/pipeline?case='+id);};
  async function advance(extra:Record<string,string|number>={}) {
    if (!selected) return;
    setBusy(true);setError('');
    try {await mutate('/pipeline/'+selected.id,{expected:selected.stage,confirmed:true,...extra});}
    catch(failure){setError(toMessage(failure));}
    finally{setBusy(false);}
  }
  return <>
    <Panel title="Ta’mirlash jarayoni" sub={matching.length+' ta holat · sun’iy ma’lumotlar'} extra={<div className="actions">{['Kanban','Table'].map(value=><button key={value} aria-pressed={mode===value} onClick={()=>setMode(value)}>{uz(value)}</button>)}</div>}>
      <div className="toolbar"><select aria-label="Jiddiylik" value={severity} onChange={e=>setSeverity(e.target.value)}><option value="">Barcha darajalar</option>{['Critical','High','Medium'].map(value=><option key={value} value={value}>{uz(String(value))}</option>)}</select>
      <select aria-label="Mas’ul brigada" value={team} onChange={e=>setTeam(e.target.value)}><option value="">Barcha brigadalar</option>{[...new Set(data.pipeline.map(row=>row.team))].map(value=><option key={value} value={value}>{uz(String(value))}</option>)}</select>
      <select aria-label="Uskuna turi" value={type} onChange={e=>setType(e.target.value)}><option value="">Barcha uskuna turlari</option>{[...new Set(data.fleet.map(row=>row.type))].sort().map(value=><option key={value} value={value}>{uz(String(value))}</option>)}</select>
      <label>Shu sanagacha <input type="text" placeholder="dd/mm/yyyy" inputMode="numeric" value={due} onChange={e=>setDue(e.target.value)}/></label></div>
      {mode==='Table'?<Table head={['Case','Equipment','Issue','Severity','Part','Team','Due','Stage']} rows={matching.map(row=>[<button onClick={()=>go(row.id)}>{row.id}</button>,row.equipment,row.issue,<Badge value={row.severity}/>,row.part??'—',row.team,row.due,data.stages[row.stage]])}/>:<div className="kanban">{data.stages.map((stage,index)=><section key={stage}><h3>{uz(stage)} <small>{matching.filter(row=>row.stage===index).length}</small></h3>
        {matching.filter(row=>row.stage===index).map(row=><button className="case-card" key={row.id} onClick={()=>go(row.id)}><span><b>{row.equipment}</b><Badge value={row.severity}/></span><strong>{uz(row.issue)}</strong><small>{row.id} · {row.part??'Mos ehtiyot qism yo‘q'} · {row.due}</small></button>)}</section>)}</div>}
    </Panel>
    {selected&&<div className="drawer-backdrop" onClick={event=>{if(event.target===event.currentTarget)navigate('/pipeline');}}><section className="drawer" role="dialog" aria-modal="true" aria-label="Ta’mirlash holati tafsilotlari">
      <Panel title={selected.id+' · '+selected.equipment} sub={uz(selected.issue)} extra={<button onClick={()=>navigate('/pipeline')} aria-label="Holatni yopish">Yopish</button>}>
        <div className="toolbar"><Badge value={data.stages[selected.stage]}/><Badge value={selected.severity}/><span>{selected.team} · {selected.due}</span></div>
        <Table head={['Required part','Available','Reserved for case','Readiness']} rows={[[selected.part??'—',part?.available??'—',selected.held,selected.held?'Reserved':part?.available?'Available':'Check stock']]}/>
        <div className="toolbar"><Link to={'/equipment/'+selected.equipment+'?tab=AI+Analysis'}>Tahlil, telemetriya va o‘xshash uskunalar →</Link><Link to="/inventory">Zaxiralarga o‘tish →</Link><Link to={'/ai-assistant?context='+selected.equipment}>MAYA yordamchisidan so‘rash →</Link></div>
        {selected.id==='CASE-001'?<div className="toolbar"><button className="primary" onClick={openDemo}>PUMP-104 ssenariysini davom ettirish</button></div>:selected.stage===5?
          <ObjectForm fields={ [['hours','Actual downtime (h)','number'],['cost','Repair cost (UZS)','number'],['cause','Confirmed cause']] } onSubmit={advance} button="Record completed repair"/>:
          selected.stage<6&&<div className="toolbar">
            <button className="primary" disabled={busy} onClick={()=>{if(selected.stage<2||window.confirm(uz('Confirm this operational transition?')))void advance();}}>{selected.stage===1?'Muhandis tekshiruviga yuborish':'Keyingi bosqich: '+uz(data.stages[selected.stage+1])}</button>
            {selected.stage===1&&<p>Holat muhandis tekshiruvi bosqichiga o‘tadi va o‘zgarish tarixga yoziladi. Bu amal ta’mirni tasdiqlamaydi va ehtiyot qismni band qilmaydi.</p>}
          </div>}
        {error&&<p className="error" role="alert">{uz(error)}</p>}
      </Panel>
      <Panel title="Holat tarixi" sub="Toshkent vaqti (UTC+5)"><Table head={['Stage','Event','Recorded']} rows={events.map(row=>[data.stages[row.stage],row.note,eventTime(row.created)])}/></Panel>
    </section></div>}
  </>;
}
function EquipmentPage({fleet,mutate}:{fleet:Equipment[];mutate:Mutation}) {
  const [query,setQuery]=useState('');
  const [typeFilter,setTypeFilter]=useState('all');
  const [sort,setSort]=useState('id');
  const [adding,setAdding]=useState(false);
  const [page,setPage]=useState(1);
  const [size,setSize]=useState(25);
  const matching=fleet.filter(row=>(typeFilter==='all'||row.type===typeFilter)&&[row.id,row.name,row.type,row.status,row.site,lineName(row.line)??''].some(field=>[field,uz(field)].some(value=>value.toLowerCase().includes(query.trim().toLowerCase()))))
    .sort((a,b)=>sort==='hours'?b.hours-a.hours:Number(b.type==='Pump')-Number(a.type==='Pump')||a.id.localeCompare(b.id));
  return <>
    {adding&&<Panel title="Uskuna qo‘shish"><ObjectForm fields={equipmentFields} onSubmit={async body=>{await mutate('/equipment',body);setAdding(false);}}/></Panel>}
    <Panel title="Uskunalar reyestri" sub={matching.length+' ta yozuv'} extra={<button className="primary" aria-expanded={adding} onClick={()=>setAdding(!adding)}>{icon(adding?'close-line':'add-line')}{adding?'Shaklni yopish':'Uskuna qo‘shish'}</button>}>
      <div className="toolbar"><input aria-label="Uskunalarni filtrlash" placeholder="Uskuna qidirish" value={query} onChange={e=>{setQuery(e.target.value);setPage(1);}}/><select aria-label="Uskuna turini filtrlash" value={typeFilter} onChange={e=>{setTypeFilter(e.target.value);setPage(1);}}><option value="all">Barcha turlar</option>{[...new Set(fleet.map(row=>row.type))].sort().map(type=><option key={type} value={type}>{uz(type)}</option>)}</select><select aria-label="Uskunalarni saralash" value={sort} onChange={e=>setSort(e.target.value)}><option value="id">Avval nasoslar</option><option value="hours">Eng ko‘p ishlagan</option></select><button onClick={()=>exportCSV('maya-equipment',['id','name','type','site','model','hours'],matching.map(row=>[row.id,row.name,row.type,row.site,row.model,row.hours]))}>CSV yuklab olish</button></div>
      <FleetTable rows={matching.slice((Math.min(page,Math.max(1,Math.ceil(matching.length/size)))-1)*size,Math.min(page,Math.max(1,Math.ceil(matching.length/size)))*size)}/>
      <div className="toolbar"><select aria-label="Sahifadagi uskunalar soni" value={size} onChange={e=>{setSize(Number(e.target.value));setPage(1);}}>{[10,25,50,100].map(value=><option key={value} value={value}>{uz(String(value))}</option>)}</select><button disabled={page<=1} onClick={()=>setPage(page-1)}>Oldingi sahifa</button><button disabled={page*size>=matching.length} onClick={()=>setPage(page+1)}>Keyingi sahifa</button></div>
    </Panel>
  </>;
}
function EquipmentDetail({data,mutate}:{data:Data;mutate:Mutation}) {
  const id=useParams().id?.toUpperCase();
  const location=useLocation();
  const navigate=useNavigate();
  const tab=new URLSearchParams(location.search).get('tab')||'Overview';
  const [detail,setDetail]=useState<Detail>();
  const [loadError,setLoadError]=useState('');
  const [retry,setRetry]=useState(0);
  const [error,setError]=useState('');
  const [form,setForm]=useState('');
  const [sensor,setSensor]=useState<Sensor>('vibration');
  const [range,setRange]=useState(30);
  const [busy,setBusy]=useState(false);
  const path='/equipment/'+id;
  useEffect(()=>{
    let current=true;
    setLoadError('');
    api<Detail>(path).then(result=>{if(current)setDetail(result);})
      .catch(failure=>{if(current)setLoadError(toMessage(failure));});
    return()=>{current=false;};
  },[path,data,retry]);
  if (!detail||detail.equipment.id!==id) return loadError
    ? <div className="error" role="alert">{uz(loadError)} <button onClick={()=>setRetry(count=>count+1)}>Qayta urinish</button></div>
    : <div className="skeleton" role="status">Uskuna yuklanmoqda…</div>;
  const row=data.fleet.find(item=>item.id===id)??{...detail.equipment,status:'Holat aniqlanmagan'};
  const latest=detail.readings.at(-1);
  const alert=data.alerts.find(item=>item.equipment===id);
  return <>
    <Panel title={row.id+' · '+uz(row.name)} sub={[uz(row.site),lineName(row.line),row.model,format(row.hours)+' soat'].filter(Boolean).join(' · ')} extra={<Badge value={row.status}/>}>
      <div className="toolbar"><button onClick={()=>setForm(form==='edit'?'':'edit')}>Tahrirlash</button><button onClick={()=>setForm(form==='reading'?'':'reading')}>O‘lchov qo‘shish</button>
        <button className="primary" disabled={busy} onClick={async()=>{setBusy(true);setError('');try{await mutate(path+'/analyze',{});navigate('?tab=AI+Analysis');}catch(failure){setError(toMessage(failure));}finally{setBusy(false);}}}>Tahlil qilish</button>
        {alert&&<Link to="?tab=AI+Analysis">Dalillarni ko‘rish →</Link>}
      </div>
      {error&&<p className="error" role="alert">{uz(error)}</p>}
      {form==='edit'&&<ObjectForm fields={equipmentFields.slice(1)} initial={{name:row.name,type:row.type,site:row.site,model:row.model,hours:row.hours}} onSubmit={async body=>{await mutate(path,body,'PATCH');setForm('');}}/>}
      {form==='reading'&&<ObjectForm fields={[['date','Date','date'],...Object.entries(sensors).map(([key,unit]):[string,string,string]=>[key,key+' ('+unit+')','number'])]} initial={{date:data.date}} onSubmit={async body=>{await mutate(path+'/readings',body);setForm('');}}/>}
      {latest&&<div className="readings toolbar">{Object.entries(sensors).map(([key,unit])=><div key={key}><small>{uz(key)}</small><b>{latest[key as Sensor]} {unit}</b></div>)}</div>}
    </Panel>
    <div className="tabs">{['Overview','Telemetry','AI Analysis','Similar Assets','Components','History'].map(value=><Link key={value} className={tab===value?'active':''} to={'?tab='+encodeURIComponent(value)}>{uz(value)}</Link>)}</div>
    {['Overview','Telemetry'].includes(tab)&&<Panel title="Sensor o‘lchovlari tarixi" sub="O‘lchovlar va namoyish uchun muhandislik chegarasi" extra={<div className="actions">
      <select aria-label="Sensor" value={sensor} onChange={e=>setSensor(e.target.value as Sensor)}>{Object.keys(sensors).map(key=><option key={key} value={key}>{uz(key)}</option>)}</select>
      <select aria-label="Davr" value={range} onChange={e=>setRange(Number(e.target.value))}>{[7,30,90].map(n=><option value={n} key={n}>{n} kun</option>)}</select>
    </div>}><Trend readings={detail.readings.slice(-range)} sensor={sensor} threshold={row.type==='Pump'?data.thresholds[sensor]:undefined}/></Panel>}
    {['Overview','Similar Assets'].includes(tab)&&<Panel title="Taqqoslanadigan uskunalar" sub={'Modeli va turi bir xil, ish soatlari bo‘yicha saralangan · '+sensor+' ('+sensors[sensor]+')'}>
      <Table head={['Equipment','Site','Hours','Latest sensor value']} rows={detail.similar.map(item=>[<Link to={'/equipment/'+item.id}>{item.id}</Link>,item.site,item.hours,item.latest?.[sensor]??'—'])}/>
    </Panel>}
    {tab==='AI Analysis'&&<>
      <Predictions data={data} equipment={row.id} mutate={mutate}/>
      <Panel title="Ta’mirlash holati"><div className="toolbar">
        {data.pipeline.filter(item=>item.equipment===row.id).map(item=><Link key={item.id} to={'/pipeline?case='+item.id}>{item.id} · {uz(data.stages[item.stage])}</Link>)}
        {alert&&row.id!=='PUMP-104'&&!data.pipeline.some(item=>item.equipment===row.id&&item.stage<6)&&<button className="primary" disabled={busy} onClick={async()=>{setBusy(true);setError('');try{const result=await mutate('/pipeline',{equipment:row.id});const own=result.pipeline.find(item=>item.equipment===row.id&&item.stage<6);if(own)navigate('/pipeline?case='+own.id);}catch(failure){setError(toMessage(failure));}finally{setBusy(false);}}}>Ta’mirlash holatini ochish</button>}
        <Link to={'/ai-assistant?context='+row.id}>MAYA yordamchisidan so‘rash →</Link>
      </div></Panel>
    </>}
    {tab==='Components'&&<Panel title="Uskunaning tarkibiy qismlari"><Table head={['Component','Name','Approved part']} rows={detail.components.map(item=>[item.id,item.name,item.part])}/></Panel>}
    {tab==='History'&&<Panel title="Uskunaga xizmat ko‘rsatish tarixi"><RepairTable rows={detail.history}/><Table head={['Latest work','Status','Date','Confirmed cause']} rows={data.work.filter(item=>item.equipment===row.id).map(item=>[item.team,item.status,item.date,item.cause??'—'])}/></Panel>}
  </>;
}
function Predictions({data,equipment,mutate}:{data:Data;equipment:string;mutate:Mutation}) {
  const alerts=data.alerts.filter(row=>row.equipment===equipment);
  const neural=data.neuralResults?.find(row=>row.equipment===equipment);
  const [reviewError,setReviewError]=useState('');
  return <Panel title="Og‘ish dalillari" sub="Barqaror z-bali va namoyish chegaralari · Nosozlik ehtimoli aniqlanmagan">
    {neural&&<article className="alert-record"><h3>Neyron tarmoq · namoyish modeli</h3><p>{neural.anomaly?'So‘nggi o‘lchovlarda og‘ish aniqlandi':'So‘nggi o‘lchovlarda barqaror og‘ish aniqlanmadi'} · ball {neural.score.toFixed(4)} · chegara {neural.threshold.toFixed(4)}</p><p>Model: {neural.version} · o‘qitish: {neural.trainingCount} yozuv · tekshirish: {neural.validationCount} yozuv</p><Table head={['Datchik','Tiklash xatosi']} rows={Object.entries(neural.contributions).sort((a,b)=>b[1]-a[1]).map(([key,value])=>[uz(key),value.toFixed(5)])}/><p className="callout">Sun’iy ma’lumotlarda o‘qitilgan prototip. Haqiqiy nosozliklarda aniqligi tekshirilmagan; nosozlik ehtimoli emas.</p><div className="toolbar"><button onClick={async()=>{try{setReviewError('');await mutate('/equipment/'+equipment+'/review',{decision:'confirmed'});}catch(error){setReviewError(toMessage(error));}}}>Muhandis tasdiqladi</button><button onClick={async()=>{try{setReviewError('');await mutate('/equipment/'+equipment+'/review',{decision:'rejected'});}catch(error){setReviewError(toMessage(error));}}}>Muhandis rad etdi</button></div>{reviewError&&<p className="error">{uz(reviewError)}</p>}</article>}
    {!alerts.length&&!neural&&<div className="empty">Og‘ish qayd etilmagan. O‘lchovlarni ichki tarix bilan solishtirish uchun tahlilni boshlang. Neyron model uchun kamida 30 ta to‘liq o‘lchov kerak.</div>}
    {alerts.map(alert=><article className="alert-record" key={alert.equipment}>
      <div className="toolbar"><Link to={'/equipment/'+alert.equipment}><strong>{alert.equipment}</strong></Link><Badge value={alert.reviewed?'Confirmed':'Pending review'}/><span>Eng yuqori og‘ish bali <b>{alert.score.toFixed(2)}</b></span></div>
      <Table head={['Measurement','Latest','Historical median','Demo threshold','Signal']} rows={Object.entries(alert.evidence).filter(([,v])=>v.persistent||v.thresholdAlert).map(([key,v])=>[key,v.value+' '+sensors[key as Sensor],v.baseline.toFixed(2),v.threshold,[v.persistent?'Persistent anomaly':'',v.thresholdAlert?'Threshold exceeded':''].filter(Boolean).join(' · ')])}/>
      {alert.equipment==='PUMP-104'&&<p className="callout">Podshipnik, moylash va val tekisligini tekshiring. O‘xshash namoyish holati: {data.similarCase.equipment} · {data.similarCase.date} · {uz(data.similarCase.finding)}.</p>}
    </article>)}
  </Panel>;
}
function InventoryGuide() {
  const ru=currentLanguage()==='ru';
  const items=ru?[
    ['Свободный запас','Остаток − резерв − блокировка','Количество, которое можно использовать сейчас.'],
    ['Потребность на 30 дней','Расход за 90 дней ÷ 3','Округляется вверх и не может быть ниже потребности заявок.'],
    ['Сколько докупить','Потребность − свободный запас','Если результат положительный, это прогнозный дефицит.']
  ]:[
    ['Erkin zaxira','Qoldiq − band qilingan − bloklangan','Hozir foydalanish mumkin bo‘lgan miqdor.'],
    ['30 kunlik ehtiyoj','90 kunlik sarf ÷ 3','Yuqoriga yaxlitlanadi va talabnomalar ehtiyojidan kam bo‘lmaydi.'],
    ['Xarid miqdori','Ehtiyoj − erkin zaxira','Musbat natija — prognoz qilinayotgan tanqislik.']
  ];
  return <Panel title={ru?'Как рассчитывается потребность':'Ehtiyoj qanday hisoblanadi'} sub={ru?'От складского остатка к плану закупок':'Ombor qoldig‘idan xarid rejasigacha'}>
    <div className="inventory-guide">{items.map(([title,formula,description],index)=><article key={title}><span className="guide-number">{index+1}</span><h3>{title}</h3><strong>{formula}</strong><p>{description}</p></article>)}</div>
    <div className="inventory-guide-footer"><p>{ru?'Сравните потребность с запасом. При дефиците проверьте заявки и запланируйте закупку. Поставки учитываются отдельно.':'Ehtiyojni zaxira bilan solishtiring. Tanqislik bo‘lsa, talabnomalarni tekshiring va xaridni rejalashtiring. Yetkazmalar alohida ko‘rsatiladi.'}</p><details><summary>{ru?'Методика и ограничения':'Hisoblash usuli va cheklovlar'}</summary><p>{ru?'Прогноз основан на истории расхода. Низкий сценарий — 50%, высокий — 150% среднего, но не ниже потребности заявок. Заказ со страховым запасом дополнительно включает минимальный резерв. Отрицательный остаток после работ означает дефицит по заявкам. Данные синтетические; история расхода создана для демонстрации.':'Prognoz sarf tarixiga asoslanadi. Past ssenariy — o‘rtacha sarfning 50%, yuqori — 150%, lekin talabnomalar ehtiyojidan kam emas. Xavfsizlik zaxirasi bilan xarid minimal zaxirani ham qoplaydi. Ishlardan keyingi manfiy qoldiq talabnomalar bo‘yicha tanqislikni bildiradi. Ma’lumotlar sun’iy; sarf tarixi namoyish uchun yaratilgan.'}</p></details></div>
  </Panel>;
}
function Inventory({data,mutate}:{data:Data;mutate:Mutation}) {
  const [query,setQuery]=useState('');
  const [tab,setTab]=useState('Stock Balance');
  const [page,setPage]=useState(0);
  const [adding,setAdding]=useState(false);
  const [editing,setEditing]=useState<Part>();
  const partFields:[string,string,string?][]=[['id','Part code'],['name','Name'],['warehouse','Warehouse'],['physical','Physical stock','number'],['safety','Safety stock','number'],['price','Unit price (UZS)','number']];
  const rows=data.inventory.filter(row=>(row.id+' '+row.name+' '+row.warehouse).toLowerCase().includes(query.toLowerCase()));
  const chart=data.inventory.slice(0,6).map(row=>({id:row.id,Available:row.available,Demand:row.demand,Incoming:row.incoming}));
  const bearing=data.inventory.find(item=>item.id==='BRG-A');
  const scoped=rows.filter(row=>tab==='Shortages'?row.shortage>0:tab==='Dead Stock'?row.history.length===0&&row.available>row.safety&&row.demand===0&&row.id.startsWith('CAT-'):tab==='Reservations'?row.reserved>0:true);
  const portion=scoped.slice(page*25,page*25+25);
  const forecast=tab==='Demand Forecast';
  return <>
    <div className="tabs">{['Stock Balance','Demand Forecast','Shortages','Dead Stock','Reservations','Stock Movements'].map(name=><button className={tab===name?'active':''} key={name} onClick={()=>{setTab(name);setPage(0);}}>{uz(name)}</button>)}</div>
    <Panel title={currentLanguage()==='ru'?'Прогноз расходников · демонстрационный пример':'Sarf materiallari prognozi · namoyish misoli'} sub={currentLanguage()==='ru'?'Масло · потребность на 30 дней по истории расхода':'Moy · sarf tarixi asosida 30 kunlik ehtiyoj'}>
      {data.inventory.filter(row=>row.id==='OIL-DEMO').map(row=><div className="toolbar" key={row.id}><div className="readings"><div><small>{currentLanguage()==='ru'?'На складе':'Omborda'}</small><b>{row.available} l</b></div><div><small>{currentLanguage()==='ru'?'Потребуется за 30 дней':'30 kun uchun kerak'}</small><b>{row.forecast.base} l</b></div><div><small>{currentLanguage()==='ru'?'Нужно докупить':'Xarid qilish kerak'}</small><b>{row.forecastShortage} l</b></div></div><p>{row.forecast.base} − {row.available} = {row.forecastShortage} l</p><Link to="/procurement">{currentLanguage()==='ru'?'Перейти к закупкам →':'Xaridlarga o‘tish →'}</Link></div>)}
    </Panel>
    <InventoryGuide/>
    {tab==='Stock Movements'?<Panel title="Zaxira harakati"><Table head={['Part','Movement','Units','Date / Status']} rows={[
      ...data.transfer.map(row=>[row.part,'Internal transfer',row.quantity,row.arrival+' · '+row.status]),
      ...data.consumption.map(row=>[row.part,'Maintenance consumption',row.quantity,'Completed']),
    ]}/></Panel>:<>
    <div className="columns"><Panel title="Zaxira va talab" sub="Erkin zaxira va tasdiqlangan namoyish talabi"><GroupBars data={chart} fields={['Available','Demand','Incoming']} label="id"/></Panel>
      <Panel title="BRG-A prognoz qoldig‘i" sub="Prognoz qoldig‘iga tasdiqlanmagan yetkazmalar kiritilmagan">
        <GroupBars data={[{label:'Now',Balance:bearing?.available??0,Safety:bearing?.safety??0},{label:'Required date',Balance:bearing?.projected??0,Safety:bearing?.safety??0}]} fields={['Balance','Safety']} label="label"/>
      </Panel></div>
    {adding&&<Panel title="Ehtiyot qism qo‘shish"><ObjectForm fields={partFields} onSubmit={async body=>{await mutate('/parts',body);setAdding(false);}}/></Panel>}
    {editing&&<Panel title={'Edit '+editing.id} extra={<button onClick={()=>setEditing(undefined)}>Shaklni yopish</button>}><ObjectForm key={editing.id} fields={partFields.slice(1)} initial={{name:editing.name,warehouse:editing.warehouse,physical:editing.physical,safety:editing.safety,price:editing.price}} onSubmit={async body=>{await mutate('/parts/'+editing.id,body,'PATCH');setEditing(undefined);}}/></Panel>}
    {bearing&&forecast&&<div className="columns">
      <Panel title="30-day demand scenarios · BRG-A" sub="90-day historical mean with low/base/high assumptions"><GroupBars data={[{part:bearing.id,Low:bearing.forecast.low,Base:bearing.forecast.base,High:bearing.forecast.high}]} fields={['Low','Base','High']} label="part"/></Panel>
      <Panel title="BRG-A tarixiy sarfi" sub="Qayd etilgan sun’iy zaxira sarfi"><GroupBars data={bearing.history.map(row=>({date:displayDate(row.date),Units:row.quantity}))} fields={['Units']} label="date"/></Panel>
    </div>}
    <Panel title={tab==='Stock Balance'?'Inventory by warehouse':tab} sub={tab==='Dead Stock'?'Review candidates with no recorded consumption or committed demand. Verify criticality before disposition.':'Available = physical − reserved − blocked'} extra={<button className="primary" onClick={()=>setAdding(!adding)}>{icon(adding?'close-line':'add-line')}{adding?'Shaklni yopish':'Ehtiyot qism qo‘shish'}</button>}>
      <div className="toolbar"><input aria-label="Zaxiradan qidirish" placeholder="Ehtiyot qism yoki omborni qidirish" value={query} onChange={e=>{setQuery(e.target.value);setPage(0);}}/><button onClick={()=>exportCSV('maya-inventory',['part','warehouse','available','demand','shortage'],scoped.map(row=>[row.id,row.warehouse,row.available,row.demand,row.shortage]))}>CSV yuklab olish</button></div>
      {forecast?<Table head={['Part','Unit','Available','30-day base','Forecast shortage','Order including safety stock']} rows={portion.map(row=>[row.id,uz(row.unit),row.available,row.forecast.base,row.forecastShortage,row.forecastReplenish])}/>:
        <Table head={['Part','Warehouse','Physical','Reserved','Blocked','Available','Incoming','Projected','Shortage','Action']} rows={portion.map(row=>[<strong>{row.id}<small>{uz(row.name)}</small></strong>,row.warehouse,row.physical,row.reserved,row.blocked,row.available,row.incoming,row.projected,row.shortage?<Badge value="Shortage"/>:0,<button onClick={()=>{setEditing(row);window.scrollTo(0,0);}}>Tahrirlash</button>])}/>}
      <div className="toolbar"><button disabled={!page} onClick={()=>setPage(page-1)}>Oldingi sahifa</button><span>{scoped.length} yozuv</span><button disabled={(page+1)*25>=scoped.length} onClick={()=>setPage(page+1)}>Keyingi sahifa</button></div>
    </Panel></>}
  </>;
}
function Procurement({data}:{data:Data}) {
  const main=data.inventory.find(row=>row.id==='BRG-A');
  const north=data.inventory.find(row=>row.id==='BRG-A-N');
  return <>
    <Panel title="BRG-A ta’minot variantlari" sub="Sun’iy ichki yozuvlar · Ishlab chiqarish 4-kuni to‘xtaydi">
      <Table head={['Option','Quantity available','Arrival','Estimated cost','Meets window']} rows={[
        ['Main warehouse',main?.available??0,'Today','—',main?.available?'Yes':'No stock'],
        ['Internal transfer',north?.available??0,'Day '+data.supply.transferDays,money(data.supply.transferCost),north?.available?'Yes':'No stock'],
        ['New purchase',1,'Day '+data.supply.orderDays,money(data.supply.purchaseCost),'No'],
      ]}/>
    </Panel>
    <Panel title="Omborlararo ko‘chirish"><Table head={['Part','Quantity','Arrival','Status']} rows={data.transfer.map(row=>[row.part,row.quantity,row.arrival,<Badge value={row.status}/>])}/></Panel>
    <RecordFeed path="/procurement"/>
  </>;
}
function RepairTable({rows}:{rows:Repair[]}) {
  return <Table head={['Work order','Equipment','Component','Date','Type','Confirmed cause','Part','Downtime','Cost']} rows={rows.map(row=>[row.id,<Link to={'/equipment/'+row.equipment}>{row.equipment}</Link>,row.component_name??'—',row.date,row.kind,row.cause??'—',row.part,row.hours+' soat',money(row.cost)])}/>;
}
type Purchase={id:string;part:string;supplier_name:string;date:string;quantity:number;cost:number;status:string;lead:number};
function RecordFeed({path}:{path:'/history'|'/procurement'}) {
  const [rows,setRows]=useState<(Purchase|Repair)[]>([]);
  const [page,setPage]=useState(0);
  const [status,setStatus]=useState('Yozuvlar yuklanmoqda…');
  useEffect(()=>{let active=true;api<(Purchase|Repair)[]>(path).then(result=>{if(active){setRows(result);setStatus('');}}).catch(error=>{if(active)setStatus(uz(toMessage(error)));});return()=>{active=false;};},[path]);
  const visible=rows.slice(page*20,page*20+20);
  return <Panel title={path==='/history'?'Repair history':'Purchase orders and expected deliveries'}>
    {status?<p className="empty" role="status">{uz(status)}</p>:path==='/history'?<RepairTable rows={visible as Repair[]}/>:<Table head={['Order','Part','Supplier','Arrival / Receipt','Units','Cost','Lead time','Status']} rows={(visible as Purchase[]).map(row=>[row.id,row.part,row.supplier_name,row.date,row.quantity,money(row.cost),row.lead+' kun',row.status])}/>}
    <div className="toolbar"><button disabled={!page} onClick={()=>setPage(page-1)}>Oldingi sahifa</button><span>{rows.length} yozuv</span><button disabled={(page+1)*20>=rows.length} onClick={()=>setPage(page+1)}>Keyingi sahifa</button></div>
  </Panel>;
}
type MaintenanceOrder = Data['work'][number] & {id:string;part:string|null};
type MaintenanceRecords = {
  orders:MaintenanceOrder[];
  schedule:MaintenanceOrder[];
  consumption:{id:string;equipment:string;part:string;date:string;quantity:number}[];
};
function Maintenance({revision}:{revision:number}) {
  const [records,setRecords]=useState<MaintenanceRecords>();
  const [error,setError]=useState('');
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    let active=true;
    api<MaintenanceRecords>('/maintenance').then(result=>{
      if (active) {setRecords(result);setError('');}
    }).catch(failure=>{if(active)setError(toMessage(failure));});
    return()=>{active=false;};
  },[revision,retry]);
  if (error) return <Panel title="Texnik xizmat"><div className="error" role="alert">{uz(error)} <button onClick={()=>setRetry(count=>count+1)}>Qayta urinish</button></div></Panel>;
  if (!records) return <Panel title="Texnik xizmat"><p className="empty" role="status">Yozuvlar yuklanmoqda…</p></Panel>;
  return <>
    <Panel title="Ish topshiriqlari" sub="Sun’iy ma’lumotlar · rejali va bajarilayotgan ishlar" extra={<button onClick={()=>window.print()}>Hisobotni chop etish</button>}>
      <Table head={['Case','Equipment','Team','Required part','Shutdown date','Status','Downtime','Cost','Confirmed cause']} rows={records.orders.map(row=>[
        <Link to={'/pipeline?case='+row.id}>{row.id}</Link>,<Link to={'/equipment/'+row.equipment}>{row.equipment}</Link>,row.team,row.part??'—',row.date,<Badge value={row.status}/>,row.duration===null?'—':row.duration+' soat',row.cost===null?'—':money(row.cost),row.cause??'—'
      ])}/>
    </Panel>
    <Panel title="Sarflangan qismlar" sub="So‘nggi yakunlangan ta’mirlarda ishlatilgan ehtiyot qismlar">
      <Table head={['Date','Work order','Equipment','Part','Quantity']} rows={records.consumption.map(row=>[row.date,row.id,<Link to={'/equipment/'+row.equipment+'?tab=History'}>{row.equipment}</Link>,row.part,row.quantity])}/>
    </Panel>
    <Panel title="Ta’mirlash jadvali">
      <Table head={['Date','Equipment','Assigned team','Required part','Stage']} rows={records.schedule.map(item=>[item.date,<Link to={'/pipeline?case='+item.id}>{item.equipment}</Link>,item.team,item.part??'—',<Badge value={item.status}/>])}/>
    </Panel>
    <RecordFeed path="/history"/>
  </>;
}
const roiFields:[string,string,string][]=[
  ['failures','Annual unexpected failures','number'],['unplanned','Hours per unexpected failure','number'],['converted','Failures converted to planned work','number'],['planned','Planned repair hours','number'],
  ['hourly','Loss per downtime hour (UZS)','number'],['procurement','Emergency procurement savings (UZS)','number'],['holding','Inventory holding savings (UZS)','number'],['platform','Annual platform cost (UZS)','number'],
];
function Analytics({data}:{data:Data}) {
  const [result,setResult]=useState(data.roi);
  const [version,setVersion]=useState(0);
  return <>
    <div className="kpis financial">{[['Avoided downtime',result.avoided+' soat'],['Gross annual savings',money(result.gross)],['Net annual savings',money(result.net)],['Estimated ROI',result.roi===null?'—':result.roi.toFixed(1)+'%']].map(([label,value])=><div className="kpi" key={label}><span>{uz(String(label))}</span><strong>{value}</strong></div>)}</div>
    <div className="columns"><Panel title="MAYA joriy etilishidan oldin va keyin" sub="To‘xtashning namunaviy taqqoslanishi · soat"><GroupBars data={[{name:'Unplanned',Before:result.before,After:result.remaining},{name:'Total',Before:result.before,After:result.after}]} fields={['Before','After']} label="name"/></Panel>
      <Panel title="Moliyaviy samara" sub="Namunaviy ssenariy · so‘m"><Table head={['Calculation','Result']} rows={[['Baseline downtime',result.before+' soat'],['Additional planned downtime',result.additional+' soat'],['Total downtime after intervention',result.after+' soat'],['Gross estimated savings',money(result.gross)],['Net estimated savings',money(result.net)]]}/></Panel></div>
    <Panel title="ROI kalkulyatori" sub="Hisoblar namoyish ssenariysi taxminlariga asoslangan" extra={<button onClick={()=>{setResult(data.roi);setVersion(n=>n+1);}}>Boshlang‘ich qiymatlarni tiklash</button>}><ObjectForm key={version} fields={roiFields} initial={data.roiInputs} onSubmit={async body=>{setResult(await api<ROI>('/roi',body));}} button="Calculate"/></Panel>
  </>;
}
function Assistant({data,language,mutate}:{data:Data;language:string;mutate:Mutation}) {
  const requested=new URLSearchParams(useLocation().search).get('context')||'PUMP-104';
  const [context,setContext]=useState(requested);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  useEffect(()=>{setContext(requested);setError('');},[requested]);
  const ru=language==='ru';
  const asset=data.fleet.find(row=>row.id===context);
  const neural=data.neuralResults?.find(row=>row.equipment===context);
  const alert=data.alerts.find(row=>row.equipment===context);
  return <>
    <Panel title={ru?'Анализ оборудования':'Uskuna tahlili'} sub={ru?'Выберите оборудование и запустите анализ показаний.':'Uskunani tanlang va o‘lchovlar tahlilini boshlang.'}>
      <div className="toolbar"><label>{ru?'Оборудование':'Uskuna'} <select disabled={busy} value={context} onChange={e=>{setContext(e.target.value);setError('');}}>{data.fleet.map(row=><option key={row.id} value={row.id}>{row.id} · {uz(row.type)}</option>)}</select></label>
      <button className="primary" disabled={busy||!asset} onClick={async()=>{setBusy(true);setError('');try{await mutate('/equipment/'+context+'/analyze',{});}catch(failure){setError(toMessage(failure));}finally{setBusy(false);}}}>{busy?(ru?'Анализ выполняется…':'Tahlil bajarilmoqda…'):(ru?'Проанализировать оборудование':'Uskunani tahlil qilish')}</button></div>
      {error&&<p className="error" role="alert">{uz(error)}</p>}
      {asset&&<div className="readings toolbar">{Object.entries(sensors).map(([key,unit])=><div key={key}><small>{uz(key)}</small><b>{asset.latest?.[key as Sensor]??'—'} {unit}</b></div>)}</div>}
    </Panel>
    <Panel title={ru?'Следующие действия':'Keyingi amallar'} sub={context}>
      <div className="toolbar"><p>{alert||neural?.anomaly?(ru?'Обнаружены отклонения. Изучите показатели и направьте оборудование на проверку инженеру.':'Og‘ishlar aniqlandi. Ko‘rsatkichlarni ko‘rib chiqing va uskunani muhandis tekshiruviga yuboring.'):(ru?'Запустите анализ и изучите результат. Отсутствие сигнала не подтверждает исправность оборудования.':'Tahlilni boshlang va natijani ko‘rib chiqing. Signal yo‘qligi uskuna sozligini tasdiqlamaydi.')}</p></div>
      <div className="toolbar"><Link to={'/equipment/'+context+'?tab=Telemetry'}>{ru?'История показаний →':'O‘lchovlar tarixi →'}</Link><Link to={'/equipment/'+context+'?tab=History'}>{ru?'История ремонтов →':'Ta’mirlash tarixi →'}</Link><Link to="/pipeline">{ru?'Процесс ремонта →':'Ta’mirlash jarayoni →'}</Link></div>
    </Panel>
    <Predictions key={context} data={data} equipment={context} mutate={mutate}/>
  </>;
}
const importColumns = {
  equipment:['id','name','type','site','model','hours'],
  parts:['id','name','warehouse','physical','safety','price'],
};
function parseCSV(text:string) {
  const source=text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').trim();
  const rows:string[][]=[];
  let row:string[]=[];
  let value='';
  let quoted=false;
  let closed=false;
  for (let i=0;i<source.length;i++) {
    const char=source[i];
    if (quoted) {
      if (char==='"' && source[i+1]==='"') {value+='"';i++;}
      else if (char==='"') {quoted=false;closed=true;}
      else value+=char;
    } else if (char===','||char==='\n') {
      row.push(value);value='';closed=false;
      if (char==='\n') {rows.push(row);row=[];}
    } else if (closed || (char==='"'&&value)) throw new Error('Invalid CSV quotes.');
    else if (char==='"') quoted=true;
    else value+=char;
  }
  if (quoted) throw new Error('A quoted CSV value is incomplete.');
  rows.push([...row,value]);
  return rows;
}
function ImportData({mutate}:{mutate:Mutation}) {
  const [kind,setKind]=useState<keyof typeof importColumns>('equipment');
  const [rows,setRows]=useState<Record<string,string|number>[]>([]);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const columns=importColumns[kind];
  return <Panel title="CSV importi" sub="Saqlashdan oldin 20 tagacha uskuna yoki ehtiyot qism yozuvini ko‘ring">
    <div className="toolbar"><select aria-label="Import turi" value={kind} onChange={event=>{setKind(event.target.value as keyof typeof importColumns);setRows([]);setError('');}}><option value="equipment">Uskunalar</option><option value="parts">Ehtiyot qismlar</option></select>
      <button onClick={()=>exportCSV('maya-'+kind+'-template',columns,[kind==='equipment'?['PUMP-200','Example pump','Pump','Central plant','CNP 150',0]:['PART-200','Example bearing','Main warehouse',5,2,100000]])}>Shablonni yuklab olish</button>
      <input key={kind} aria-label="CSV fayl" type="file" accept=".csv,text/csv" onChange={async event=>{
        const file=event.target.files?.[0];setError('');setRows([]);
        if (!file) return;
        try {
          if (file.size>16000) throw new Error('Use a CSV smaller than 16 KB.');
          const [header,...input]=parseCSV(await file.text());
          if (header.join(',')!==columns.join(',')) throw new Error('Use the column names and order from the template.');
          if (!input.length||input.length>20) throw new Error('Import 1–20 rows at a time.');
          setRows(input.map((row,index)=>{
            if (row.length!==columns.length || row.some(value=>!value.trim())) throw new Error('Invalid values on CSV row '+(index+2)+'.');
            return Object.fromEntries(columns.map((key,i)=>{
              const value=row[i].trim();
              if (!['hours','physical','safety','price'].includes(key)) {
                if (value.length>120||key==='id'&&!/^[a-z0-9-]{1,32}$/i.test(value)) throw new Error('Invalid text or code on CSV row '+(index+2)+'.');
                return [key,value];
              }
              if (!/^\d+$/.test(value)||!Number.isSafeInteger(Number(value))) throw new Error('Invalid number on CSV row '+(index+2)+'.');
              return [key,Number(value)];
            }));
          }));
        } catch(failure){setError(toMessage(failure));}
      }}/>
    </div>
    {!!rows.length&&<><Table head={columns} rows={rows.map(row=>columns.map(key=>row[key]))}/><div className="toolbar"><button className="primary" disabled={busy} onClick={async()=>{
      setBusy(true);setError('');
      try{await mutate('/import/'+kind,{rows});setRows([]);}catch(failure){setError(toMessage(failure));}finally{setBusy(false);}
    }}>Import qilish {rows.length} yozuv</button></div></>}
    {error&&<p className="error" role="alert">{uz(error)}</p>}
  </Panel>;
}
function DataSources({data,mutate}:{data:Data;mutate:Mutation}) {
  return <div className="columns"><div className="stack"><Panel title="Ichki ma’lumot manbalari" sub={'Synthetic snapshot · '+data.date}>
    <Table head={['Source','Records']} rows={[['Equipment registry',data.fleet.length],['Production lines',data.counts.maya_line],['Components',data.counts.maya_component],['Historical telemetry',data.counts.maya_reading],['Repair records',data.counts.maya_repair],['Failure records',data.counts.maya_failure],['Warehouses',data.counts.maya_warehouse],['Part catalog',data.inventory.length],['Suppliers',data.counts.maya_supplier],['Procurement history',data.counts.maya_purchase]]}/>
  </Panel><ImportData mutate={mutate}/></div><Panel title="So‘nggi operatsion faollik"><Activity data={data}/></Panel></div>;
}
function Settings({data,start,reset}:{data:Data;start:()=>void;reset:()=>void}) {
  return <div className="columns">
    <div className="stack"><Panel title="Namoyish boshqaruvi" sub="Korxonaning sun’iy ma’lumotlari"><div className="toolbar"><button className="primary" onClick={start}>PUMP-104 namoyishini ochish</button><button onClick={()=>{if(window.confirm(uz('Restart the simulated scenario?')))reset();}}>Ssenariyni tiklash</button></div></Panel>
    <Panel title="Model holati"><Table head={['Capability','Status']} rows={[['Anomaly engine','Robust median / MAD v1'],['Failure probability','Unavailable'],['OpenRouter',data.provider?'Configured':'Unavailable'],['Initial historical snapshot',data.date]]}/></Panel></div>
    <Panel title="Faollik jurnali"><Activity data={data}/></Panel>
  </div>;
}
function App() {
  const [data,setData]=useState<Data>();
  const [failure,setFailure]=useState('');
  const [notice,setNotice]=useState('');
  const [site,setSite]=useState('');
  const [query,setQuery]=useState('');
  const [running,setRunning]=useState(false);
  const [busy,setBusy]=useState(false);
  const [collapsed,setCollapsed]=useState(false);
  const [mobile,setMobile]=useState(false);
  const [notifications,setNotifications]=useState(false);
  const language=currentLanguage();
  useEffect(()=>{
    const root=document.getElementById('root');if(!root)return;
    const observer=new MutationObserver(()=>{localizePage(root);observer.takeRecords();});
    localizePage(root);observer.observe(root,{subtree:true,childList:true,characterData:true});
    return()=>observer.disconnect();
  },[]);
  const location=useLocation();
  const navigate=useNavigate();
  const page=nav.find(row=>row[0]!=='/'&&location.pathname.startsWith(row[0]))||nav[0];
  const localized=(row:string[])=>uz(row[1]);
  const load=()=>api<Data>('/dashboard').then(value=>{setData(value);setFailure('');}).catch(error=>setFailure(toMessage(error)));
  useEffect(()=>{void load();},[]);
  useEffect(()=>{if (!notice) return;const timer=window.setTimeout(()=>setNotice(''),5500);return()=>window.clearTimeout(timer);},[notice]);
  const mutate:Mutation=async(path,body,method)=>{
    const value=await api<Data>(path,body,method);
    setData(value);
    setNotice('Changes saved');
    return value;
  };
  async function change(step:number,confirmed=false) {
    if (!data||busy) return;
    setBusy(true);
    try {await mutate('/demo',{step,revision:data.demo.revision,confirmed});}
    catch(error){setNotice(toMessage(error));await load();}
    finally {setBusy(false);}
  }
  const fleet=data?.fleet.filter(row=>!site||row.site===site)??[];
  const normalized=query.trim().toLowerCase();
  const results=normalized&&data?[
    ...data.fleet.map(row=>({label:row.id+' · '+uz(row.name),path:'/equipment/'+row.id})),
    ...data.inventory.map(row=>({label:row.id+' · '+uz(row.name),path:'/inventory'})),
    ...data.alerts.map(row=>({label:row.equipment+' · og‘ish ogohlantirishi',path:'/equipment/'+row.equipment+'?tab=AI+Analysis'})),
    ...data.pipeline.map(row=>({label:row.id+' · '+row.equipment+' · '+uz(row.issue),path:'/pipeline?case='+row.id})),
    ...data.work.map(row=>({label:row.equipment+' · '+uz(row.status)+' ish topshirig‘i',path:'/maintenance'})),
  ].filter(row=>row.label.toLowerCase().includes(normalized)).slice(0,8):[];
  const headerDescriptions:Record<string,string>={
    '/':'Equipment condition, spare parts readiness and maintenance at a glance.',
    '/equipment':'Monitor your fleet and review internal sensor history.',
    '/pipeline':'Follow anomaly reviews, parts preparation and maintenance execution.',
    '/maintenance':'Track the shutdown window, repair and parts consumption.',
    '/inventory':'Track stock, reservations and projected shortages.',
    '/procurement':'Compare supply lead times and follow internal transfers.',
    '/analytics':'Estimate downtime avoided and the economic impact of planned work.',
    '/ai-assistant':'Equipment analysis and engineering review.',
    '/settings':'Manage the demo and inspect its data sources.',
    '/data-sources':'Review the synthetic enterprise data and import new records.',
  };
  return <div className={'layout '+(collapsed?'collapsed ':'')+(mobile?'mobile-open':'')}>
    <aside className="sidebar">
      <Link to="/" className="brand" onClick={()=>setMobile(false)}><span className="mark">{icon('pulse-line')}</span><span className="brand-text"><strong>MAYA</strong><small>Sanoat tahlili</small></span></Link>
      <nav aria-label="Asosiy menyu">{nav.map((row,i)=><div key={row[0]}>
        {[0,2,4,6,8].includes(i)&&<small className="nav-group">{uz(({0:'WORKSPACE',2:'ASSET MANAGEMENT',4:'SUPPLY CHAIN',6:'INTELLIGENCE',8:'SYSTEM'})[i]??'')}</small>}
        <NavLink to={row[0]} end={row[0]==='/'} title={localized(row)} onClick={()=>setMobile(false)}>{icon(row[4])}<span className={row[0]==='/ai-assistant'?'nav-ai-label':''}>{localized(row)}</span></NavLink>
      </div>)}</nav>
      <footer><span className="status-dot"/><span>Mahalliy namoyish <small>v1.0 · Sun’iy ma’lumotlar</small></span></footer>
    </aside>
    {mobile&&<button className="overlay" aria-label="Menyuni yopish" onClick={()=>setMobile(false)}/>}
    <header className="topbar">
      <button className="icon nav-trigger" aria-label="Yon menyuni ochish yoki yopish" onClick={()=>{if(window.matchMedia('(max-width: 1024px)').matches)setMobile(!mobile);else setCollapsed(!collapsed);}}>{icon('menu-2-line')}</button>
      <span className="breadcrumb">Ish maydoni {icon('arrow-right-s-line')} <b>{localized(page)}</b></span>
      <div className="search"><label>{icon('search-line')}<input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Uskuna yoki ehtiyot qismni qidirish" aria-label="Umumiy qidiruv"/></label>
      {normalized&&<div className="popover search-results">{results.length?results.map((row,i)=><Link key={i} to={row.path} onClick={()=>setQuery('')}>{uz(row.label)}</Link>):<p>Natija topilmadi.</p>}</div>}</div>
      <select aria-label="Maydon" className="site" value={site} onChange={e=>setSite(e.target.value)}><option value="">Barcha maydonlar</option>{data?.sites.map(value=><option key={value} value={value}>{uz(String(value))}</option>)}</select>
      <ThemeControl/>
      <button className="icon language-flag" aria-label={language==='uz'?'Переключить на русский':'O‘zbek tiliga o‘tish'} title={language==='uz'?'Русский':'O‘zbekcha'} onClick={()=>{localStorage.setItem('maya-language',language==='uz'?'ru':'uz');window.location.reload();}}>
        <svg width="26" height="18" viewBox="0 0 36 24" aria-hidden="true" style={{borderRadius:3,boxShadow:'0 0 0 1px #94a3b840'}}>
          {language==='uz'?<><path fill="#1eb53a" d="M0 0h36v24H0z"/><path fill="#ce1126" d="M0 0h36v16H0z"/><path fill="#fff" d="M0 0h36v15H0z"/><path fill="#ce1126" d="M0 0h36v9H0z"/><path fill="#0099b5" d="M0 0h36v8H0z"/><circle cx="5" cy="4" r="2.8" fill="#fff"/><circle cx="6" cy="3.6" r="2.5" fill="#0099b5"/>{[0,1,2].flatMap(row=>Array.from({length:3+row},(_,col)=><circle key={row+'-'+col} cx={10+col*2} cy={2+row*2} r=".45" fill="#fff"/>))}</>:<><path fill="#fff" d="M0 0h36v24H0z"/><path fill="#0039a6" d="M0 8h36v16H0z"/><path fill="#d52b1e" d="M0 16h36v8H0z"/></>}
        </svg>
      </button>
      <div className="notifications"><button className="icon" aria-expanded={notifications} aria-label="Bildirishnomalar" onClick={()=>setNotifications(!notifications)}>{icon('notification-3-line')}</button>
        {notifications&&data&&<div className="popover"><b>Faollik</b><Activity data={data}/></div>}
      </div>
      <span className="avatar" title="Namoyish administratori">AD</span>
    </header>
    <main>
      <div className="page-head"><div><div className="eyebrow"><span className="status-dot"/> NKMK · NAMOYISH MUHITI</div><h1>{localized(page)}</h1><p>{uz(headerDescriptions[page[0]])}</p></div>
        <Link className="button primary start-demo" to="/" onClick={()=>setRunning(true)}>{icon('play-circle-line')} Namoyishni boshlash</Link>
      </div>
      {notice&&<div role="status" className="toast">{uz(notice)}<button className="icon" aria-label="Bildirishnomani yopish" onClick={()=>setNotice('')}>{icon('close-line')}</button></div>}
      {failure&&<div className="error" role="alert">{uz(failure)} <button onClick={()=>void load()}>Qayta urinish</button></div>}
      {!data&&!failure&&<div className="skeleton" role="status">MAYA yuklanmoqda…</div>}
      {data&&<Routes>
        <Route path="/admin" element={<Navigate to="/" replace/>}/>
        <Route path="/" element={<Overview data={data} fleet={fleet} demo={running&&<Demo data={data} change={change} close={()=>setRunning(false)} busy={busy}/>}/>}/>
        <Route path="/equipment" element={<EquipmentPage fleet={fleet} mutate={mutate}/>}/>
        <Route path="/equipment/:id" element={<EquipmentDetail key={location.pathname} data={data} mutate={mutate}/>}/>
        <Route path="/pipeline" element={<Pipeline data={data} mutate={mutate} openDemo={()=>{setRunning(true);navigate('/');}} site={site}/>}/>
        <Route path="/predictions" element={<Navigate to="/pipeline" replace/>}/>
        <Route path="/maintenance" element={<Maintenance revision={data.demo.revision}/>}/>
        <Route path="/inventory" element={<Inventory data={data} mutate={mutate}/>}/>
        <Route path="/spare-parts" element={<Navigate to="/inventory" replace/>}/>
        <Route path="/procurement" element={<Procurement data={data}/>}/>
        <Route path="/analytics" element={<Analytics data={data}/>}/>
        <Route path="/ai-assistant" element={<Assistant data={data} language={language} mutate={mutate}/>}/>
        <Route path="/data-sources" element={<DataSources data={data} mutate={mutate}/>}/>
        <Route path="/settings" element={<Settings data={data} start={()=>{setRunning(true);navigate('/');}} reset={()=>void change(0)}/>}/>
        <Route path="*" element={<Panel title="Sahifa mavjud emas"><p className="empty"><Link to="/">Umumiy ko‘rinishga qaytish</Link></p></Panel>}/>
      </Routes>}
    </main>
  </div>;
}
createRoot(document.getElementById('root')!).render(<StrictMode><BrowserRouter><App/></BrowserRouter></StrictMode>);
