import { Component, Fragment } from 'react'
import type { ErrorInfo, ReactNode } from 'react'
import { Box, RotateCcw } from 'lucide-react'

export class SceneRecovery extends Component<{ children: (compatible: boolean) => ReactNode }, {
  failed: boolean; message: string; compatible: boolean; attempt: number
}> {
  state = { failed: false, message: '', compatible: false, attempt: 0 }
  static getDerivedStateFromError(error: Error) {
    return { failed: true, message: error.message || 'An unexpected rendering error occurred.' }
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('FactoryMind 3D renderer failed:', error, info.componentStack)
  }
  retry = () => this.setState(state => ({ failed: false, message: '', compatible: true, attempt: state.attempt + 1 }))
  render() {
    if (!this.state.failed) return <Fragment key={this.state.attempt}>{this.props.children(this.state.compatible)}</Fragment>
    return <div className="scene-fallback scene-recovery" role="status">
      <Box size={32} aria-hidden="true" />
      <h3>The 3D scene couldn’t start</h3>
      <p>Try lower graphics settings without resetting the simulation.</p>
      <button className="button" type="button" onClick={this.retry}><RotateCcw size={14} aria-hidden="true" /> Retry in compatibility mode</button>
      <p className="scene-recovery-help">If WebGL 2 is unavailable, enable graphics acceleration in your browser’s System settings and relaunch it. Simulation controls and reports remain available.</p>
      <details><summary>Technical details</summary><pre>{this.state.message}</pre></details>
    </div>
  }
}
