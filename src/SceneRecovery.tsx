import { Component, Fragment } from 'react'
import type { ErrorInfo, ReactNode } from 'react'
import { Box, RotateCcw } from 'lucide-react'

export class SceneRecovery extends Component<{ children: (forceSoftware: boolean) => ReactNode }, {
  failed: boolean; message: string; forceSoftware: boolean; attempt: number
}> {
  state = { failed: false, message: '', forceSoftware: false, attempt: 0 }
  static getDerivedStateFromError(error: Error) {
    return { failed: true, message: error.message || 'An unexpected rendering error occurred.' }
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    if (!this.state.forceSoftware) {
      this.retry()
      return
    }
    console.error('FactoryMind 3D renderer failed:', error, info.componentStack)
  }
  retry = () => this.setState(state => ({ failed: false, message: '', forceSoftware: true, attempt: state.attempt + 1 }))
  render() {
    if (!this.state.failed) return <Fragment key={this.state.attempt}>{this.props.children(this.state.forceSoftware)}</Fragment>
    return <div className="scene-fallback scene-recovery" role="status">
      <Box size={32} aria-hidden="true" />
      <h3>The 3D scene couldn’t start</h3>
      <p>Try starting the 3D viewer again. The simulation will keep its current state.</p>
      <button className="button" type="button" onClick={this.retry}><RotateCcw size={14} aria-hidden="true" /> Retry 3D</button>
      <p className="scene-recovery-help">Simulation controls and reports remain available.</p>
      <details><summary>Technical details</summary><pre>{this.state.message}</pre></details>
    </div>
  }
}
