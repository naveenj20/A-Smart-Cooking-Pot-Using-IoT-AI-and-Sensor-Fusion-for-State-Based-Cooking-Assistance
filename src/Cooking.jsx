import { useState, useEffect, useRef, useMemo } from 'react'
import { askAI, tipPrompt } from './ai'
import { evaluate, weightOk, scaleTimers, LABEL } from './engine'
import { saveSession, clearSession } from './storage'

const DEMO_DIVISOR = 6
const fmt = (s) => {
  s = Math.max(0, Math.round(s))
  return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0')
}
// "http://192.168.1.50/" or ".../data" -> "http://192.168.1.50"
const baseUrl = (s) => (s || '').trim().replace(/\/+$/, '').replace(/\/data$/, '')
const ICON = { ok: '\u2713', wait: '\u2022', bad: '\u2715' }
const GREEN = '#2e9e5b', YELLOW = '#e0a800', RED = '#d93025', GREY = '#8a8f98'

let actx
function beep() {
  try {
    actx = actx || new AudioContext()
    const o = actx.createOscillator(), g = actx.createGain()
    o.frequency.value = 880; g.gain.value = 0.15
    o.connect(g); g.connect(actx.destination)
    o.start(); o.stop(actx.currentTime + 0.3)
  } catch { /* sound is optional */ }
}

// Live temperature-vs-time chart
function TempChart({ data, total, maxT, color }) {
  const W = 320, H = 170, L = 38, R = 10, T = 10, B = 26
  const ys = data.map((d) => d.y)
  let lo = ys.length ? Math.min(...ys) : 20
  let hi = Math.max(...ys, maxT || 0, lo + 10)
  lo = Math.floor((lo - 5) / 5) * 5
  hi = Math.ceil((hi + 5) / 5) * 5
  const x = (v) => L + (v / total) * (W - L - R)
  const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B)
  const pts = data.map((d) => `${x(d.x).toFixed(1)},${y(d.y).toFixed(1)}`).join(' ')
  const last = data[data.length - 1]
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }} role="img" aria-label="Temperature versus time">
      {[lo, Math.round((lo + hi) / 2), hi].map((v) => (
        <g key={v}>
          <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="currentColor" strokeOpacity="0.15" />
          <text x={L - 6} y={y(v) + 4} fontSize="10" textAnchor="end" fill="currentColor" fillOpacity="0.7">{v}</text>
        </g>
      ))}
      {maxT > lo && maxT < hi && (
        <g>
          <line x1={L} x2={W - R} y1={y(maxT)} y2={y(maxT)} stroke={RED} strokeDasharray="4 3" />
          <text x={W - R} y={y(maxT) - 3} fontSize="9" textAnchor="end" fill={RED}>max {maxT}&deg;C</text>
        </g>
      )}
      <text x={L} y={H - 8} fontSize="10" fill="currentColor" fillOpacity="0.7">00:00</text>
      <text x={W - R} y={H - 8} fontSize="10" textAnchor="end" fill="currentColor" fillOpacity="0.7">{fmt(total)}</text>
      <text x={4} y={T + 2} fontSize="10" fill="currentColor" fillOpacity="0.7">&deg;C</text>
      {data.length > 1 && <polyline points={pts} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />}
      {last && <circle cx={x(last.x)} cy={y(last.y)} r="3.5" fill={color} />}
      {data.length === 0 && (
        <text x={(L + W - R) / 2} y={H / 2} fontSize="11" textAnchor="middle" fill="currentColor" fillOpacity="0.6">Start the timer to plot</text>
      )}
    </svg>
  )
}

export default function Cooking({ recipe, settings, initial, onExit }) {
  const demo = initial ? !!initial.demo : !!settings.demo
  const steps = useMemo(() => scaleTimers(recipe.steps, demo ? DEMO_DIVISOR : 1), [recipe, demo])
  const base = baseUrl(settings.esp)

  const [step, setStep] = useState(initial?.step ?? 0)
  const [done, setDone] = useState(initial?.done ?? {})
  const [finished, setFinished] = useState(false)
  const [timer, setTimer] = useState(initial?.timer ?? { remaining: steps[0].timer_sec ?? null, endAt: null })
  const [r, setR] = useState({ w: '0', t: '' })                 // values used by the app
  const [sensor, setSensor] = useState({ w: null, t: null })    // from the ESP32
  const [manual, setManual] = useState({ w: '', t: '' })        // typed by hand
  const [link, setLink] = useState(base ? 'connecting' : 'manual')
  const [now, setNow] = useState(Date.now())
  const [silenced, setSilenced] = useState(false)
  const [tip, setTip] = useState(null)
  const [tipBusy, setTipBusy] = useState(false)
  const [hist, setHist] = useState([])
  const okSince = useRef(null)
  const live = useRef({ t: NaN, left: null })

  // A typed value overrides the sensor until the box is cleared
  useEffect(() => {
    setR({
      w: manual.w !== '' ? manual.w : sensor.w ?? '0',
      t: manual.t !== '' ? manual.t : sensor.t ?? '',
    })
  }, [sensor, manual])

  const cur = steps[Math.min(step, steps.length - 1)]
  const w = r.w === '' ? NaN : Number(r.w)
  const t = r.t === '' ? NaN : Number(r.t)
  const running = timer.endAt !== null
  const left = timer.remaining === null ? null : running ? Math.max(0, Math.ceil((timer.endAt - now) / 1000)) : timer.remaining
  live.current = { t, left }

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(id)
  }, [])
  useEffect(() => { if (running && left <= 0) setTimer({ remaining: 0, endAt: null }) }, [running, left])

  const wOk = !finished && weightOk(cur, Number.isFinite(w) ? Math.max(0, w) : 0)
  useEffect(() => { okSince.current = wOk ? Date.now() : null }, [wOk, step])
  const stableMs = okSince.current ? now - okSince.current : 0

  const result = finished ? null : evaluate(cur, { w, t, left, running, stableMs })
  const status = finished ? 'done' : result.status
  const alarm = !finished && result.status === 'critical'
  const alarmOn = alarm && !silenced
  const pct = Math.round((Object.keys(done).length / steps.length) * 100)

  const maxT = cur.max_temp_c
  const STATUS_COLOR = { normal: GREEN, attention: YELLOW, critical: RED, done: GREEN }
  const tempColor = !Number.isFinite(t) ? GREY : STATUS_COLOR[status] ?? GREEN

  useEffect(() => { if (!alarm) setSilenced(false) }, [alarm])

  useEffect(() => {
    if (!alarmOn) return
    beep()
    const id = setInterval(beep, 1500)
    return () => clearInterval(id)
  }, [alarmOn])

  // Buzzer on the ESP32 follows the alarm
  useEffect(() => {
    if (!base) return
    const send = () => fetch(`${base}/buzzer?state=${alarmOn ? 'on' : 'off'}`).catch(() => {})
    send()
    if (!alarmOn) return
    const id = setInterval(send, 4000)
    return () => clearInterval(id)
  }, [alarmOn, base])
  useEffect(() => () => { if (base) fetch(`${base}/buzzer?state=off`).catch(() => {}) }, [base])

  // Live weight and temperature from the ESP32
  useEffect(() => {
    if (!base) { setLink('manual'); return }
    let alive = true, fails = 0, tid
    const poll = async () => {
      try {
        const res = await fetch(base + '/data', { signal: AbortSignal.timeout(2000) })
        if (!res.ok) throw new Error('bad status')
        const j = await res.json()
        if (alive) {
          setSensor({
            w: j.weight === null ? null : String(Math.round(j.weight)),
            t: j.temp === null ? null : Number(j.temp).toFixed(1),
          })
          fails = 0; setLink('ok')
        }
      } catch {
        fails++
        if (alive && fails >= 3) { setLink('offline'); setSensor({ w: null, t: null }) }
      }
      if (alive) tid = setTimeout(poll, 1000)
    }
    poll()
    return () => { alive = false; clearTimeout(tid) }
  }, [base])

  useEffect(() => { setHist([]) }, [step])
  useEffect(() => {
    if (!running || !cur.timer_sec) return
    const add = () => {
      const { t: tv, left: lv } = live.current
      if (Number.isFinite(tv) && lv !== null) setHist((h) => [...h, { x: cur.timer_sec - lv, y: tv }])
    }
    add()
    const id = setInterval(add, 1000)
    return () => clearInterval(id)
  }, [running, step])

  useEffect(() => {
    if (finished) { clearSession(); return }
    saveSession({ recipe, step, done, timer, r, demo })
  }, [recipe, step, done, timer, r.t, finished, demo])

  const startTimer = () => setTimer((p) => (p.remaining > 0 && p.endAt === null ? { remaining: p.remaining, endAt: Date.now() + p.remaining * 1000 } : p))
  const pauseTimer = () => setTimer((p) => (p.endAt === null ? p : { remaining: Math.max(0, Math.ceil((p.endAt - Date.now()) / 1000)), endAt: null }))
  const resetTimer = () => { setTimer({ remaining: cur.timer_sec ?? null, endAt: null }); setHist([]) }

  const advance = () => {
    if (!result?.canAdvance) return
    setDone((d) => ({ ...d, [step]: r.w }))
    setTip(null); setSilenced(false)
    setManual({ w: '', t: '' })
    if (step === steps.length - 1) setFinished(true)
    else { setStep(step + 1); setTimer({ remaining: steps[step + 1].timer_sec ?? null, endAt: null }) }
  }
  const getTip = async () => {
    setTipBusy(true)
    try {
      const res = await askAI(settings, tipPrompt(recipe, cur, r), (x) => {
        if (typeof x?.tip !== 'string' || !x.tip.trim()) { const e = new Error('The AI gave no tip.'); e.retryable = true; throw e }
        return x
      })
      setTip(res.tip.trim())
    } catch (e) {
      setTip('AI tip unavailable: ' + e.message)
    } finally {
      setTipBusy(false)
    }
  }
  const leave = () => {
    if (!finished && !window.confirm('Stop cooking? Your progress will be lost.')) return
    onExit()
  }
  const linkText = { manual: '', connecting: 'connecting...', ok: 'live from ESP32', offline: 'ESP32 not reachable, type the values' }[link]

  return (
    <div className="grid">
      <div className="card">
        <div className="row between">
          <h2 style={{ margin: 0 }}>{recipe.name}</h2>
          <span className="mono small">{pct}%</span>
        </div>
        <div className="bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <span style={{ width: pct + '%' }} />
        </div>
        {demo && <p className="small muted" style={{ margin: '0 0 6px' }}>Demo mode: timers run {DEMO_DIVISOR}&times; faster.</p>}
        {steps.map((s, i) => {
          const isDone = done[i] !== undefined
          const isCur = i === step && !finished
          return (
            <div key={i} className={`step reveal ${isDone ? 'done' : isCur ? 'cur' : ''}`} style={{ animationDelay: `${i * 50}ms` }}>
              <div className="tick">{isDone ? '\u2713' : i + 1}</div>
              <div>
                <b>{s.title}</b>
                <div>{s.instruction}</div>
                {s.target_weight_g && (
                  <div className="small muted">
                    Target {s.target_weight_g} g (&plusmn;{s.tolerance_g} g) &middot; sensor:{' '}
                    <b className="mono">{isDone ? done[i] : isCur ? r.w : '--'} g</b>
                  </div>
                )}
                {(s.timer_sec || s.max_temp_c) && (
                  <div className="small muted">
                    {s.timer_sec ? `Timer ${fmt(s.timer_sec)}` : ''}{s.timer_sec && s.max_temp_c ? ' \u00b7 ' : ''}
                    {s.max_temp_c ? `Typical ${s.expected_temp_c ?? '--'} \u00b0C \u00b7 max ${s.max_temp_c} \u00b0C` : ''}
                  </div>
                )}
              </div>
            </div>
          )
        })}
      </div>

      <div>
        <div className="card">
          {alarm && (
            <div className="banner" role="alert">
              <div><b>SWITCH OFF THE STOVE.</b> {result.message}</div>
              {!silenced && <button className="alt" onClick={() => setSilenced(true)}>Silence alarm</button>}
            </div>
          )}
          <div className="row between">
            <b>Status</b>
            <span key={status} className={`badge ${status}`}>{LABEL[status]}</span>
          </div>
          {finished ? (
            <>
              <p className="msg">Recipe complete. Enjoy your meal!</p>
              <button className="go wide" onClick={leave}>Back to start</button>
            </>
          ) : (
            <>
              {!alarm && <p key={result.message} className="msg fade">{result.message}</p>}
              <ul className="checks">
                {result.checks.map((c) => (
                  <li key={c.label} className={`check ${c.state}`}>
                    <span className="ico">{ICON[c.state]}</span>
                    <span>{c.label}</span>
                    <span className="mono small detail">{c.detail}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>

        {!finished && (
          <>
            <div className="card">
              <b>Scale &amp; temperature</b>
              <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap' }}>
                <div>
                  <div className="small muted">Weight</div>
                  <div className="scale mono">{r.w === '' ? '--' : r.w}<small> g</small></div>
                </div>
                <div>
                  <div className="small muted">Temperature</div>
                  <div className="scale mono" style={{ color: tempColor, transition: 'color .3s' }}>
                    {r.t === '' ? '--' : r.t}<small> &deg;C</small>
                  </div>
                </div>
              </div>

              {[['w', 'Weight (g)'], ['t', 'Temperature (\u00b0C)']].map(([k, label]) => (
                <div key={k} className="row" style={{ marginTop: 10 }}>
                  <label htmlFor={k} className="lbl" style={{ minWidth: 130, marginBottom: 0 }}>{label}</label>
                  <input id={k} type="number" inputMode="decimal" placeholder="manual" value={manual[k]}
                    onChange={(e) => setManual((m) => ({ ...m, [k]: e.target.value }))} style={{ width: 110 }} />
                </div>
              ))}
              <p className="small muted">{linkText || 'Type values here.'} A typed value overrides the sensor; clear the box to go back.</p>
              <div className="row">
                {base && <button className="alt" onClick={() => fetch(`${base}/tare`).catch(() => {})}>Tare</button>}
                {cur.expected_temp_c && (
                  <button className="alt" onClick={() => setManual((m) => ({ ...m, t: String(cur.expected_temp_c) }))}>
                    Use typical {cur.expected_temp_c} &deg;C
                  </button>
                )}
              </div>
            </div>

            {cur.timer_sec && (
              <div className="card">
                <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', alignItems: 'flex-start' }}>
                  <div style={{ flex: '1 1 160px' }}>
                    <b>Step timer</b>
                    <div className={`timer mono ${left <= 0 ? 'over' : ''}`}>{fmt(left)}</div>
                    <div className="bar"><span style={{ width: (100 * left) / cur.timer_sec + '%' }} /></div>
                    <div className="row" style={{ marginTop: 12 }}>
                      <button disabled={running || left <= 0} onClick={startTimer}>{left < cur.timer_sec && left > 0 ? 'Resume' : 'Start timer'}</button>
                      <button className="alt" disabled={!running} onClick={pauseTimer}>Pause</button>
                      <button className="alt" disabled={running || left === cur.timer_sec} onClick={resetTimer}>Reset</button>
                    </div>
                  </div>
                  <div style={{ flex: '2 1 260px' }}>
                    <b>Temperature vs time</b>
                    <TempChart data={hist} total={cur.timer_sec} maxT={maxT} color={tempColor} />
                  </div>
                </div>
              </div>
            )}

            <button className="go wide" disabled={!result.canAdvance} onClick={advance}>
              {step === steps.length - 1 ? 'Finish recipe' : 'Complete step'}
            </button>

            <div className="card tip">
              <div className="row between">
                <b>AI suggestion</b>
                <button className="alt" disabled={tipBusy} onClick={getTip}>{tipBusy ? 'Thinking...' : 'Ask AI for a tip'}</button>
              </div>
              {tip && <p key={tip} className="msg fade" style={{ marginBottom: 0 }}>{tip}</p>}
              <p className="small muted" style={{ margin: '10px 0 0' }}>Advice only. It never changes the status or the safety checks.</p>
            </div>

            <button className="alt wide" onClick={leave}>Stop cooking</button>
          </>
        )}
      </div>
    </div>
  )
}