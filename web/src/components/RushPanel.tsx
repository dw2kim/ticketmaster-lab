import { useState } from 'react'
import { ApiError, Rush, runRush } from '../api'

export default function RushPanel() {
  const [running, setRunning] = useState(false)
  const [result, setResult] = useState<Rush | null>(null)
  const [error, setError] = useState('')

  async function start() {
    setRunning(true)
    setError('')
    try {
      setResult(await runRush())
    } catch (e) {
      setResult(null)
      setError(e instanceof ApiError && e.status === 429 ? e.message : 'The server did not answer. Try again.')
    } finally {
      setRunning(false)
    }
  }

  return (
    <section aria-labelledby="rush">
      <h2 id="rush">2. Start a rush</h2>
      <p>200 buyers go for 20 seats at once, in the real database.</p>
      <button className="secondary" onClick={start} disabled={running}>
        {running ? '200 buyers are racing...' : result ? 'Run it again' : 'Send 200 buyers'}
      </button>
      <div role="status">
        {error && <p className="notice bad">{error}</p>}
        {result && (
          <>
            <dl className={running ? 'score old' : 'score'}>
              <div><dt>seats sold</dt><dd>{result.sold}</dd></div>
              <div><dt>told "sold out"</dt><dd>{result.soldOut}</dd></div>
              <div className={result.soldTwice === 0 ? 'win' : 'lose'}>
                <dt>sold twice</dt><dd>{result.soldTwice}</dd>
              </div>
            </dl>
            <p className="hint">
              {result.buyers} buyers served in {result.tookMs} ms. Seats sold is counted in the
              database afterwards.
              {result.errors > 0 && ` ${result.errors} buyers got an error.`}
            </p>
          </>
        )}
      </div>
    </section>
  )
}
