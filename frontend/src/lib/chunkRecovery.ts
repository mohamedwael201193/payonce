// A phone that kept the app open across a deploy asks for page chunks that no longer exist. That import rejects, and
// without a handler React unmounts the whole tree (a blank screen until reload). Retry once, then reload once.
const KEY = 'payonce.chunk-reload'

export function reloadOnce(): boolean {
  try {
    const last = Number(window.sessionStorage.getItem(KEY) ?? 0)
    if (Date.now() - last < 30_000) return false
    window.sessionStorage.setItem(KEY, String(Date.now()))
  } catch { /* private mode: reload anyway, once per page load */ }
  window.location.reload()
  return true
}

export function retryImport<T>(load: () => Promise<T>): Promise<T> {
  return load().catch(
    () => new Promise<T>((resolve, reject) => {
      window.setTimeout(() => {
        load().then(resolve, (e) => { if (!reloadOnce()) reject(e) /* else the page is reloading */ })
      }, 400)
    }),
  )
}

export function installChunkRecovery(): void {
  window.addEventListener('vite:preloadError', (e) => { if (reloadOnce()) e.preventDefault() })
}
