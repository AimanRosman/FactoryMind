import { Suspense, useState } from 'react'
import { ArrowRight, Check, Layers3, MousePointer2, Pause, Play, RotateCcw } from 'lucide-react'
import FactoryScene from './FactoryScene'
import { modelCatalog } from './FactoryModels'

const movingComponents = new Set([0, 1, 2, 3, 4, 5, 8])

export function ComponentLibrary({ index, onSelect, onViewLine }: {
  index: number
  onSelect: (index: number) => void
  onViewLine: () => void
}) {
  const [autoRotate, setAutoRotate] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [resetKey, setResetKey] = useState(0)
  const model = modelCatalog[index]

  return <section className="panel asset-library">
    <div className="panel-heading">
      <div className="panel-title"><Layers3 size={17}/><h2>Component library</h2><span className="tiny-tag">15 COMPONENTS</span></div>
      <button className="button" onClick={onViewLine}>View assembled line <ArrowRight size={14}/></button>
    </div>
    <div className="asset-layout">
      <div className="asset-list" aria-label="Factory components">
        {modelCatalog.map(component => <button
          key={component.id}
          className={index === component.index ? 'selected' : ''}
          aria-pressed={index === component.index}
          onClick={() => { onSelect(component.index); setPlaying(false) }}
        >
          <span>{String(component.index + 1).padStart(2, '0')}</span>
          <div><strong>{component.name}</strong><small>{component.category}</small></div>
          <ArrowRight size={13}/>
        </button>)}
      </div>
      <div className="asset-preview">
        <div className="asset-canvas">
          <Suspense fallback={<div className="scene-fallback">Preparing component…</div>}>
            <FactoryScene assetIndex={index} autoRotate={autoRotate} running={playing}
              fault={false} selected={null} onSelect={() => {}} view="perspective"
              resetKey={resetKey} showLabels={false} speed={1}/>
          </Suspense>
          <div className="asset-view-tools">
            {movingComponents.has(index) && <button className="button" aria-pressed={playing} onClick={() => setPlaying(!playing)}>
              {playing ? <Pause size={13}/> : <Play size={13}/>} {playing ? 'Pause motion' : 'Play motion'}
            </button>}
            <button className="button" aria-pressed={autoRotate} onClick={() => setAutoRotate(!autoRotate)}>
              <RotateCcw size={13}/> Auto rotate
            </button>
            <button className="icon-button" aria-label="Reset component camera" onClick={() => setResetKey(key => key + 1)}><RotateCcw size={16}/></button>
          </div>
        </div>
        <div className="asset-description" aria-live="polite">
          <h2>{model.name}</h2>
          <p>{model.description}</p>
          <div className="asset-meta">
            <span><Check size={12}/> Used in the assembled line</span>
            <span><MousePointer2 size={12}/> Drag to orbit · Scroll to zoom</span>
          </div>
          <p className="asset-caption">Component {String(index + 1).padStart(2, '0')} of 15 · {model.category}</p>
        </div>
      </div>
    </div>
  </section>
}
