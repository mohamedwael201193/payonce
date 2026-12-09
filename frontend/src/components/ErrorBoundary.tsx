import { Component, type ErrorInfo, type ReactNode } from 'react'
import { reloadOnce } from '../lib/chunkRecovery'

type Props = { children: ReactNode; resetKey?: string; fullPage?: boolean }
type State = { error: Error | null }

/** Catches a render or lazy-load error so the screen is never blank: it offers Try again and Reload. A new resetKey (route or network) clears it. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }
  static getDerivedStateFromError(error: Error): State { return { error } }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('view error', error.message, info.componentStack?.split('\n')[1]?.trim() ?? '')
    // A stale chunk after a deploy: reload once, which loads the current build.
    if (/dynamically imported module|Importing a module script failed|Loading chunk|Failed to fetch/i.test(error.message)) reloadOnce()
  }
  componentDidUpdate(prev: Props) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null })
  }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className={`po-eb${this.props.fullPage ? ' po-eb--full' : ''}`} role="alert" data-testid="error-boundary">
        <h2>This view did not load</h2>
        <p>Something interrupted it, usually a connection drop or a new version going live. Your data is safe.</p>
        <div className="po-eb__row">
          <button type="button" onClick={() => this.setState({ error: null })}>Try again</button>
          <button type="button" onClick={() => window.location.reload()}>Reload</button>
        </div>
      </div>
    )
  }
}
