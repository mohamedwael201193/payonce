// /app/agents/tools: MCP server and npm SDK for agents (the "Hire PayOnce" block), plus a link to the agent run.
import { Link } from 'react-router-dom'
import { HirePayOnce } from '../shell/Hire'

export function AgentsToolsPage() {
  return (
    <div className="agents-tools" data-testid="agents-tools">
      <HirePayOnce />
      <p className="mt-4 text-sm"><Link className="underline" to="/app/proof/agent">See the agent at work: its last run over an inbox →</Link></p>
    </div>
  )
}
