// Wallet status and connect button at the top of the app sidebar. One session for the whole app (the shell's WalletProvider).
import { useNetwork } from '../net/network'
import { Link } from 'react-router-dom'
import { Wallet } from 'lucide-react'
import { useWallet } from '../wallet/WalletContext'
import { midTruncate } from '../app/Address'

export function SideWallet({ onNavigate }: { onNavigate?: () => void }) {
  const w = useWallet()
  const net = useNetwork()
  if (w.session) {
    const s = w.session
    return (
      <div className="sw sw--on" data-testid="side-wallet" data-state="connected">
        <span className="sw__dot" aria-hidden />
        <span className="sw__txt">
          <small>{s.kind === 'browser' ? 'Concordium Wallet' : 'Phone wallet'}{s.chainOk === false ? ' · wrong network' : net === 'mainnet' ? ' · mainnet' : ' · testnet'}</small>
          <b title={s.account}>{midTruncate(s.account, 6, 4)}</b>
        </span>
        <button type="button" className="sw__x" onClick={() => void w.disconnect()} title="Disconnect the wallet">Disconnect</button>
      </div>
    )
  }
  const busy = w.status === 'connecting'
  return (
    <div className="sw" data-testid="side-wallet" data-state={busy ? 'connecting' : 'idle'}>
      <button type="button" className="sw__btn" disabled={busy || w.status === 'checking'} onClick={() => void w.connect(w.mobile ? 'walletconnect' : 'browser')}>
        <Wallet size={16} aria-hidden />
        <span>{busy ? 'Approve in your wallet…' : 'Connect wallet'}</span>
      </button>
      {w.browserWallet === false && !w.mobile ? (
        <Link to="/app/guide?flow=1" className="sw__alt" onClick={onNavigate}>Phone wallet (QR) or guided tour</Link>
      ) : null}
      {w.error ? <small className="sw__err" role="status">{w.error}</small> : null}
    </div>
  )
}
