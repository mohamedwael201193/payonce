// R21 "Hire PayOnce": agents can buy a payee check over x402, call it over MCP, or use the npm package.
import './shell-pages.css'

const GH = 'https://github.com/mohamedwael201193/payonce/blob/main'

export function HirePayOnce({ compact = false }: { compact?: boolean }) {
  return (
    <section className={`hire${compact ? ' hire--compact' : ''}`} id="hire" aria-labelledby="hire-h" data-testid="hire-payonce">
      <div className="hire__head">
        <p className="hire__k">Hire PayOnce</p>
        <h2 id="hire-h">Let your agent check the payee before it pays</h2>
        <p className="hire__lead">Three ways in, on either Concordium network. Each answers with one of four verdicts: Match, Close match, No match, Not possible.</p>
      </div>
      <ul className="hire__grid">
        <li>
          <b>x402 check_payee</b>
          <p>A paid check over HTTP 402: the caller pays 0.01 test CCD, gets the verdict; that paid check settles on Concordium testnet.</p>
          <code>GET /api/x402/check-payee?payee=…&amp;legal_name=…</code>
          <a href={`${GH}/api/src/x402-seller.mjs`} target="_blank" rel="noreferrer">How the x402 seller works</a>
        </li>
        <li>
          <b>MCP server</b>
          <p>Tools for Claude, Cursor and any MCP client: <code>check_payee</code>, <code>check_payable</code>, <code>receipt</code>.</p>
          <code>claude mcp add --transport http payonce https://payonce-api-n98a.onrender.com/mcp</code>
          <a href={`${GH}/packages/payonce-mcp`} target="_blank" rel="noreferrer">payonce-mcp on GitHub</a>
        </li>
        <li>
          <b>npm package</b>
          <p>The same check as a library, for your own agent code.</p>
          <code>npm i payonce-check-payee</code>
          <a href="https://www.npmjs.com/package/payonce-check-payee" target="_blank" rel="noreferrer">payonce-check-payee on npm</a>
        </li>
      </ul>
      <p className="hire__note">Security reviews: <a href={`${GH}/SECURITY_REVIEWS.md`} target="_blank" rel="noreferrer">SECURITY_REVIEWS.md</a>. A live paid x402 check: <a href={`${GH}/docs/proof/X402_PAID_CHECK.md`} target="_blank" rel="noreferrer">evidence</a>, <a href="https://ccdexplorer.io/testnet/transaction/d7899b4f48f9b9509dcfe2fb3cc96f442e5811dbba45a7f88a6e7a4bbc4c0b61" target="_blank" rel="noreferrer">tx d7899b4f…0b61</a>.</p>
    </section>
  )
}
