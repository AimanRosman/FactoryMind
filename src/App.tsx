import { Component, Suspense, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Activity, ArrowDownToLine, ArrowRight, Box, Check, ChevronDown, ChevronRight, CircleHelp, Clock3, Cpu, Factory, Gauge, LayoutDashboard, Maximize2, MessageSquare, Minimize2, MoreHorizontal, MousePointer2, Pause, Play, Radio, RotateCcw, ScanLine, Settings2, ShieldCheck, SlidersHorizontal, Sparkles, Tags, TriangleAlert, Workflow, X, Zap } from 'lucide-react'
import FactoryScene from './FactoryScene'
import { ComponentLibrary } from './ComponentLibrary'
import { useSimulation } from './useSimulation'
import { IncidentChat } from './IncidentChat'
import { IncidentReports } from './IncidentReports'
import { useIncidentReports } from './useIncidentReports'
import { isHostedDemo } from './hostedIncidents'

type MachineId = 'motor' | 'inspection' | 'sorting'
const navigation = [
  { name: 'Overview', title: 'Production overview', icon: LayoutDashboard },
  { name: 'Digital twin', title: 'Your factory. In three dimensions.', icon: Box },
  { name: 'Machines', title: 'Connected stations', icon: Cpu },
  { name: 'Incident reports', title: 'Incident reports', icon: ShieldCheck },
  { name: 'FactoryMind chat', title: 'FactoryMind chat', icon: MessageSquare },
] as const
type Page = typeof navigation[number]['name'] | '3D assets'
const machines = [
  { id: 'motor' as const, code: 'M–01', name: 'Motor & conveyor', description: 'The heartbeat of your line.', icon: Gauge, hardware: 'ESP32 · Station A' },
  { id: 'inspection' as const, code: 'M–02', name: 'Quality inspection', description: 'Every detail, inspected.', icon: ScanLine, hardware: 'ESP32 · Station B' },
  { id: 'sorting' as const, code: 'M–03', name: 'Sorting & packaging', description: 'Everything in its right place.', icon: Box, hardware: 'ESP32 · Station C' },
]

class SceneBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch(error: Error) { console.error('FactoryMind scene view failed:', error) }
  render() { return this.state.failed ? <div className="scene-fallback"><Box size={36}/><h3>The 3D scene couldn’t load</h3><p>Refresh the page to try again.<br/>Use a browser with WebGL enabled. Simulation controls remain available.</p></div> : this.props.children }
}

function MetricChart({ color, values, label }: { color: string; values: number[]; label: string }) {
  const max = label.startsWith('current') ? 12 : 8
  const points = values.map((v, i) => `${i * 600 / Math.max(values.length - 1, 1)},${100 - v / max * 80}`).join(' ')
  const id = label.replace(/\s/g, '')
  return <svg viewBox="0 0 600 120" preserveAspectRatio="none" role="img" aria-label={label}>
    <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={color} stopOpacity=".18"/><stop offset="100%" stopColor={color} stopOpacity="0"/></linearGradient></defs>
    {[20, 50, 80, 110].map(y => <line key={y} x1="0" y1={y} x2="600" y2={y} stroke="#ffffff" strokeOpacity=".045" strokeDasharray="3 5"/>)}
    <polygon points={`0,120 ${points} 600,120`} fill={`url(#${id})`}/><polyline points={points} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round"/>
  </svg>
}

function App() {
  const sim = useSimulation()
  const reports = useIncidentReports(sim.incidents)
  const [page, setPage] = useState<Page>('Overview')
  const chatActive = page === 'FactoryMind chat'
  const chatShortcut = page === 'Overview' || page === 'Incident reports'
  const [assetIndex, setAssetIndex] = useState(0)
  const [selected, setSelected] = useState<MachineId>('motor')
  const [view, setView] = useState<'perspective' | 'top'>('perspective')
  const [showLabels, setShowLabels] = useState(true)
  const [resetKey, setResetKey] = useState(0)
  const [expanded, setExpanded] = useState(false)
  const [modal, setModal] = useState<'help' | 'settings' | null>(null)
  const [chart, setChart] = useState<'current' | 'vibration'>('current')
  useEffect(() => {
    if (!modal && !expanded) return
    const previous = document.activeElement as HTMLElement | null
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setModal(null); setExpanded(false) }
      if (e.key === 'Tab' && modal) {
        const elements = [...document.querySelectorAll<HTMLElement>('.modal button, .modal input, .modal select')]
        const first = elements[0], last = elements[elements.length-1]
        if (e.shiftKey && document.activeElement===first) { e.preventDefault();last?.focus() }
        else if (!e.shiftKey && document.activeElement===last) { e.preventDefault();first?.focus() }
      }
    }
    document.addEventListener('keydown',handleKey)
    const frame=requestAnimationFrame(()=>document.querySelector<HTMLElement>(modal?'.modal button':'.expanded .panel-tools button:last-child')?.focus())
    const oldOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return ()=>{document.removeEventListener('keydown',handleKey);cancelAnimationFrame(frame);document.body.style.overflow=oldOverflow;previous?.focus()}
  },[modal,expanded])
  const machine = machines.find(m => m.id === selected)!
  const status = sim.phase === 'fault' ? 'Fault detected' : sim.phase === 'ready' ? 'Ready to restart' : sim.phase === 'paused' ? 'Line paused' : sim.phase === 'investigating' ? 'Investigating' : sim.phase === 'pausing' ? 'Pausing line' : 'Running normally'
  const stateColor = sim.fault ? 'warning' : sim.running ? 'success' : 'neutral'
  const isTransitioning = sim.phase === 'investigating' || sim.phase === 'pausing'
  const machineStatus = sim.running ? (sim.fault && selected === 'motor' ? 'Overload' : 'Running') : sim.phase === 'fault' && selected === 'motor' ? 'Fault' : sim.phase === 'ready' ? 'Ready' : 'Paused'
  const uptime = `${Math.floor(sim.elapsed / 3600).toString().padStart(2,'0')}:${Math.floor(sim.elapsed / 60 % 60).toString().padStart(2,'0')}:${Math.floor(sim.elapsed % 60).toString().padStart(2,'0')}`
  const history = sim.history.map(sample => chart === 'current' ? sample.current : sample.vibration)
  function exportReport() {
    const content = { project: 'FactoryMind', mode: 'Browser simulation', exportedAt: new Date().toISOString(), state: sim.phase, virtualMachines: machines.map(m => ({ id:m.code, name:m.name, state: sim.running ? 'RUNNING' : 'PAUSED' })), telemetry: {current:sim.current, temperature:sim.temperature, vibration:sim.vibration, rpm:sim.rpm}, activity:sim.logs, incidentReports:reports.reports }
    const url = URL.createObjectURL(new Blob([JSON.stringify(content,null,2)], {type:'application/json'}))
    const a = document.createElement('a'); a.href=url; a.download='factorymind-simulation-report.json'; a.click(); URL.revokeObjectURL(url)
  }
  const lineControls = <>
    {sim.phase === 'fault' ? <button className="button primary" onClick={sim.clearFault}><ShieldCheck size={15}/> Clear simulated fault</button> : sim.phase === 'ready' ? <button className="button primary" onClick={sim.resume}><Play size={15}/> Approve restart</button> : <button className="button" disabled={isTransitioning} onClick={sim.running ? sim.pause : sim.resume}>{sim.running ? <Pause size={15}/> : <Play size={15}/>} {sim.running ? 'Pause line' : 'Resume line'}</button>}
  </>
  const machinePanel = <aside className="machine-panel">
    <div className="section-eyebrow">STATION DETAILS <span>{machine.code}</span></div>
    <div className="machine-heading"><div className="machine-symbol"><machine.icon size={25} strokeWidth={1.5}/></div><span className={`status-pill ${selected === 'motor' ? stateColor : sim.running ? 'success' : 'neutral'}`}><i/>{machineStatus}</span></div>
    <h3>{machine.name}</h3><p className="muted small">{machine.hardware}</p>
    <div className="machine-readings">
      {(selected === 'motor' ? [{label:'Motor current',value:sim.current.toFixed(1),unit:'A',max:12,raw:sim.current}, {label:'Temperature',value:sim.temperature.toFixed(1),unit:'°C',max:100,raw:sim.temperature}, {label:'Vibration',value:sim.vibration.toFixed(2),unit:'mm/s',max:8,raw:sim.vibration}, {label:'Motor speed',value:Math.round(sim.rpm).toLocaleString(),unit:'RPM',max:2000,raw:sim.rpm}] : selected === 'inspection' ? [{label:'Products inspected',value:sim.produced.toLocaleString(),unit:'pcs',max:2000,raw:sim.produced}, {label:'Inspection accuracy',value:sim.running?'99.2':'—',unit:'%',max:100,raw:99.2}, {label:'Defects detected',value:sim.rejected.toString(),unit:'pcs',max:100,raw:sim.rejected}, {label:'Scan frequency',value:sim.running?'24':'0',unit:'Hz',max:30,raw:sim.running?24:0}] : [{label:'Accepted products',value:(sim.produced-sim.rejected).toLocaleString(),unit:'pcs',max:2000,raw:sim.produced-sim.rejected}, {label:'Rejected products',value:sim.rejected.toString(),unit:'pcs',max:100,raw:sim.rejected}, {label:'Gate response',value:sim.running?'120':'—',unit:'ms',max:200,raw:120}, {label:'Sort rate',value:sim.running?Math.round(24*sim.speed).toString():'0',unit:'/ min',max:50,raw:sim.running?24*sim.speed:0}]).map((v,i)=><div className="reading" key={v.label}><div><span>{v.label}</span><strong className={sim.fault&&selected==='motor'&&i<3?'text-warning':''}>{v.value} <small>{v.unit}</small></strong></div><div className="meter"><i style={{width:`${Math.min(v.raw/v.max*100,100)}%`, background:sim.fault&&selected==='motor'?'var(--amber)':i===0?'var(--accent)':'#718d85'}}/></div></div>)}
    </div>
    <div className="device-note"><Radio size={14}/><span>Virtual device connected</span><span className="connection-bars">▂▄▆</span></div>
  </aside>
  const twin = <section className={`twin-panel panel ${expanded ? 'expanded' : ''}`}>
    <div className="panel-heading"><div className="panel-title"><Box size={17}/><h2>Production line</h2><span className="tiny-tag">LIVE SIMULATION</span></div><button className="text-button component-link" onClick={()=>setPage('3D assets')}>15 components <ArrowRight size={13}/></button><div className="panel-tools"><button title={showLabels?'Hide station labels':'Show station labels'} aria-label={showLabels?'Hide station labels':'Show station labels'} className={showLabels?'active':''} onClick={()=>setShowLabels(!showLabels)}><Tags size={16}/></button><button title="Reset camera" aria-label="Reset camera" onClick={()=>{setView('perspective');setResetKey(k=>k+1)}}><RotateCcw size={16}/></button><button title={expanded?'Exit expanded view':'Expand 3D view'} aria-label={expanded?'Exit expanded view':'Expand 3D view'} onClick={()=>setExpanded(!expanded)}>{expanded?<Minimize2 size={16}/>:<Maximize2 size={16}/>}</button></div></div>
    <div className="twin-content"><div className="scene-wrap"><div className="scene-topline"><span><i className={`dot ${stateColor}`}/> {sim.fault?'Anomaly on station A':'Assembly line 01'}</span><div className="view-toggle"><button className={view==='perspective'?'selected':''} onClick={()=>setView('perspective')}>Perspective</button><button className={view==='top'?'selected':''} onClick={()=>setView('top')}>Top view</button></div></div>
      <SceneBoundary><Suspense fallback={<div className="scene-fallback">Assembling your factory…</div>}><FactoryScene running={sim.running} fault={sim.fault} selected={selected} onSelect={setSelected} view={view} resetKey={resetKey} showLabels={showLabels} speed={sim.speed} motionRef={sim.motionRef} clockExternallyDriven/></Suspense></SceneBoundary>
      <div className="scene-bottomline"><span><MousePointer2 size={12}/> Drag to orbit <b>·</b> Scroll to zoom <b>·</b> Click a station</span><span className="axis-key"><i>X</i><i>Y</i><i>Z</i></span></div>
    </div>{machinePanel}</div>
    <div className="station-strip">{machines.map((m,i)=><button className={`station ${selected===m.id?'selected':''}`} key={m.id} onClick={()=>setSelected(m.id)}><div className="station-number">0{i+1}</div><div><span>{m.name}</span><small><i className={`dot ${sim.fault&&m.id==='motor'?'warning':sim.running?'success':'neutral'}`}/>{sim.fault&&m.id==='motor'?'Overload detected':sim.running?'Operational':'Paused'}</small></div><ChevronRight size={15}/></button>)}</div>
  </section>
  return <div className="app-shell">
    <aside className="sidebar"><a className="brand" href="#" onClick={e=>{e.preventDefault();setPage('Overview')}}><span className="brand-mark"><Factory size={23} strokeWidth={1.8}/></span>FactoryMind<span className="brand-dot">.</span></a>
      <div className="workspace"><span className="workspace-avatar">F</span><div><strong>Factory workspace</strong><small>{isHostedDemo ? 'Browser demo' : 'Development environment'}</small></div><ChevronDown size={13}/></div>
      <div className="nav-label">WORKSPACE</div>
      <nav aria-label="Workspace">
        {navigation.map(({ name, icon: Icon }) => (
          <button key={name} aria-label={name} aria-current={page === name ? 'page' : undefined}
            className={page === name ? 'active' : ''} onClick={() => setPage(name)}>
            <Icon size={18} strokeWidth={1.6} aria-hidden="true" />
            <span>{name}</span>
            {name === 'Machines' ? <small>3</small> : null}
            {name === 'Incident reports' && sim.fault ? <span className="nav-alert" /> : null}
          </button>
        ))}
      </nav>
      <div className="sidebar-spacer"/><div className="demo-card"><div><Sparkles size={16}/><span>Intelligence in motion.</span></div><p>See your factory think,<br/>coordinate, and adapt.</p><span className="demo-tag"><i/> Interactive preview</span></div>
      <div className="bottom-nav"><button onClick={()=>setModal('settings')}><Settings2 size={17}/> Preferences</button><button onClick={()=>setModal('help')}><CircleHelp size={17}/> About this preview <ArrowRight size={14}/></button></div><div className="profile"><div className="avatar">FM</div><div><strong>FactoryMind</strong><small>Smart factory workspace</small></div><button aria-label="Workspace information" onClick={()=>setModal('help')}><MoreHorizontal size={18}/></button></div>
    </aside>
    <div className="main-shell"><header className="topbar"><div className="breadcrumb">Workspace <ChevronRight size={13}/><span>{page}</span></div><div className="topbar-right"><span className="simulation-badge"><span/> Simulation mode</span><span className="topbar-divider"/><span className="version">v0.1</span><button className="icon-button mobile-settings" aria-label="Preview preferences" onClick={()=>setModal('settings')}><Settings2 size={17}/></button><button className="icon-button" aria-label="Preview information" onClick={()=>setModal('help')}><CircleHelp size={17}/></button></div></header>
    <main>
      {isHostedDemo && <p className="hosted-notice"><strong>Browser demo</strong> · Reports stay on this device (latest 20). Chat uses simulated responses. No messages or calls are sent.</p>}
      <div className="page-heading">
        <div>
          <h1>{page === '3D assets' ? 'Every part of the bigger picture.' : navigation.find(({ name }) => name === page)?.title}</h1>
          {!chatActive ? (
            <p>{page === 'Incident reports' ? 'A clear record of every decision and coordinated action.' :
              page === '3D assets' ? 'Explore all 15 redesigned components, from the drive motor to the collection bins.' :
              'A real-time perspective on every machine, movement, and decision.'}</p>
          ) : null}
        </div>
        {!chatActive ? (
          <div className={`heading-actions${chatShortcut ? ' heading-actions-with-chat' : ''}`}>
            <span className="session-time"><Clock3 size={13} />{uptime}</span>
            {lineControls}
            {chatShortcut ? (
              <button className="button" onClick={() => setPage('FactoryMind chat')}>
                <MessageSquare size={15} aria-hidden="true" /> Ask FactoryMind
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    {page==='Overview'&&<div className="metrics-grid"><div className="metric-card"><div className="metric-label">Production status <Activity size={15}/></div><div className={`metric-status ${stateColor}`}><i className="dot"/>{status}</div><div className="metric-foot">{sim.fault?(sim.phase==='fault'?'All virtual stations paused':'Coordinated response in progress'):sim.running?'All systems working together':'Awaiting operator action'}</div></div><div className="metric-card"><div className="metric-label">Units produced <Box size={15}/></div><div className="metric-value">{sim.produced.toLocaleString()}<span>units</span></div><div className="metric-foot"><span className="text-green">{sim.running?'Production active':'Production held'}</span><span>Simulated shift</span></div></div><div className="metric-card"><div className="metric-label">Quality yield <ShieldCheck size={15}/></div><div className="metric-value">{((sim.produced-sim.rejected)/sim.produced*100).toFixed(1)}<span>%</span></div><div className="metric-foot"><span className="text-green"><Check size={12}/> Within target</span><span>{sim.rejected} rejected</span></div></div><div className="metric-card"><div className="metric-label">Connected stations <Workflow size={15}/></div><div className="metric-value">3<span>/ 3 online</span><div className="station-dots"><i/><i/><i/></div></div><div className="metric-foot">Three virtual ESP32 controllers</div></div></div>}
    {(page==='Overview'||page==='Digital twin')&&<>{twin}<div className={`scenario-bar ${sim.fault?'fault-active':''}`}><div className="scenario-icon"><Zap size={19}/></div><div><strong>{sim.fault?'Motor overload scenario active':sim.phase==='ready'?'Fault cleared. Ready when you are.':'What happens when something goes wrong?'}</strong><p>{sim.fault?'Watch the simulated agent investigate and coordinate a safe line pause.':sim.phase==='ready'?'Approve restart to bring all three stations back online.':'Trigger a motor overload and watch the coordinated response.'}</p></div>{sim.phase==='fault'?<button className="button" onClick={sim.clearFault}><ShieldCheck size={14}/> Clear fault</button>:sim.phase==='ready'?<button className="button accent" onClick={sim.resume}><Play size={14}/> Approve restart</button>:<button className="button accent" disabled={!sim.running||sim.fault} onClick={sim.injectFault}><Zap size={14}/> Simulate overload <ArrowRight size={14}/></button>}</div></>}
    {page==='Machines'&&<><div className="machine-directory">{machines.map(m=><button key={m.id} className={`panel directory-card ${selected===m.id?'selected':''}`} onClick={()=>setSelected(m.id)}><m.icon size={32} strokeWidth={1.3}/><span className="section-eyebrow">{m.code} · VIRTUAL DEVICE</span><h2>{m.name}</h2><p>{m.description}</p><span className={`status-pill ${sim.running?'success':'neutral'}`}><i/>{sim.running?'Operational':'Paused'}</span><span className="directory-link">Inspect station <ArrowRight size={15}/></span></button>)}</div>{twin}</>}
    {(page==='Overview'||page==='Digital twin')&&<div className="lower-grid"><section className="panel telemetry-panel"><div className="panel-heading"><div className="panel-title"><Activity size={16}/><h2>Machine telemetry</h2></div><span className="time-tag"><i/> Live · 1s samples</span></div><div className="chart-tabs"><button className={chart==='current'?'active':''} onClick={()=>setChart('current')}><i style={{background:'var(--accent)'}}/>Motor current <strong>{sim.current.toFixed(1)} <small>A</small></strong></button><button className={chart==='vibration'?'active':''} onClick={()=>setChart('vibration')}><i style={{background:'#9bbfaf'}}/>Vibration <strong>{sim.vibration.toFixed(2)} <small>mm/s</small></strong></button></div><div className="chart-area"><div className="chart-scale"><span>{chart==='current'?'12 A':'8 mm/s'}</span><span>{chart==='current'?'6 A':'4 mm/s'}</span><span>0</span></div><div className="chart-plot"><MetricChart color={chart==='current'?'#db8b65':'#9bbfaf'} values={history} label={`${chart} simulated trend`}/><div className="chart-times">{[1,.75,.5,.25,0].map(f => <span key={f}>{f ? `−${Math.round(Math.max(sim.history.length-1,1)*f)}s` : 'Now'}</span>)}</div></div></div></section><section className="panel activity-panel"><div className="panel-heading"><div className="panel-title"><Sparkles size={16}/><h2>Agent activity</h2></div><span className="tiny-tag">SCRIPTED SIMULATION</span></div><div className="activity-list">{[...sim.logs].reverse().slice(0,3).map((log,i)=><div className="activity-item" key={log.id}><div className={`activity-icon ${log.kind}`}>{log.kind==='warning'?<TriangleAlert size={13}/>:log.kind==='success'?<Check size={13}/>:log.kind==='action'?<Zap size={13}/>:<Activity size={13}/>}</div><div><strong>{log.title}</strong><p>{log.detail}</p></div><time>{i===0?'Latest':log.time}</time></div>)}</div><button className="text-button activity-more" onClick={()=>setPage('Incident reports')}>View activity log <ArrowRight size={13}/></button></section></div>}
    {page==='3D assets'&&<SceneBoundary><ComponentLibrary index={assetIndex} onSelect={setAssetIndex} onViewLine={()=>setPage('Digital twin')}/></SceneBoundary>}
    {page==='Incident reports'&&<>
      <IncidentReports captures={sim.incidents} service={reports}/>
      <section className="panel reports-panel"><div className="panel-heading"><div className="panel-title"><ShieldCheck size={17}/><h2>Session activity</h2><span className="tiny-tag">{sim.logs.length} EVENTS</span></div><button className="button" onClick={exportReport}><ArrowDownToLine size={14}/> Export report</button></div><div className="report-table"><div className="report-table-head"><span>TIME</span><span>EVENT</span><span>DETAILS</span><span>TYPE</span></div>{[...sim.logs].reverse().map(l=><div className="report-row" key={l.id}><time>{l.time}</time><strong>{l.title}</strong><p>{l.detail}</p><span className={`report-kind ${l.kind}`}>{l.kind}</span></div>)}</div><div className="reports-bottom"><span>Export session activity and saved incident reports as JSON.</span><button className="text-button" onClick={()=>setPage('Overview')}>Back to overview <ArrowRight size={14}/></button></div></section>
    </>}
    <IncidentChat active={chatActive} />
    <footer><span><Factory size={13}/> FACTORYMIND <span className="footer-separator">/</span> Built for a smarter factory.</span><span>Simulated telemetry. Real possibilities.<span className="footer-dot"/></span></footer>
    </main></div>
    {modal&&<div className="modal-backdrop" onClick={()=>setModal(null)}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title" onClick={e=>e.stopPropagation()}><button className="modal-close icon-button" aria-label="Close dialog" onClick={()=>setModal(null)}><X size={20}/></button><div className="modal-symbol">{modal==='help'?<Factory size={28}/>:<SlidersHorizontal size={28}/>}</div><h2 id="modal-title">{modal==='help'?'Meet your factory’s digital twin.':'Make the preview yours.'}</h2>{modal==='help'?<><p>FactoryMind brings a three-station production line into one interactive workspace. Orbit the factory, inspect a station, and see how a coordinated fault response works.</p><div className="modal-note"><strong>This is an interactive browser simulation.</strong><p>All 15 factory components share one clean industrial design, in both the assembled line and the component library. Your original uploaded files are retained in the project archive. Telemetry, virtual device states, and line-control events are simulated. The hosted demo saves the latest 20 reports in this browser and uses deterministic report/chat responses with PDF downloads. The full local version can use OpenAI when its server has an API key.</p></div><p><strong>Try the full sequence:</strong> simulate overload → wait for line pause → clear fault → approve restart.</p><button className="button primary" onClick={()=>setModal(null)}>Explore the production line <ArrowRight size={15}/></button></>:<><p>Adjust the playback and presentation of this simulated production line.</p><label className="setting-row"><span>Simulation speed<small>Controls production and conveyor motion</small></span><select aria-label="Simulation speed" value={sim.speed} onChange={e=>sim.setSpeed(Number(e.target.value))}><option value="0.5">0.5×</option><option value="1">1× Normal</option><option value="1.5">1.5×</option><option value="2">2×</option></select></label><label className="setting-row"><span>Station labels<small>Show labels in the 3D scene</small></span><input type="checkbox" checked={showLabels} onChange={e=>setShowLabels(e.target.checked)}/></label><div className="setting-row"><span>Reset simulation session<small>Clears session activity and keeps saved incident reports</small></span><button className="button" onClick={()=>{sim.reset();setResetKey(k=>k+1);setModal(null)}}><RotateCcw size={14}/> Reset</button></div></>}</section></div>}
  </div>
}
export default App
