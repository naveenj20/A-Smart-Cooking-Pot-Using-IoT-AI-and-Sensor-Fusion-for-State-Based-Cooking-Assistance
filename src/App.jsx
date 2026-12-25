
import { useState, useEffect, useRef } from 'react'
import Settings from './Settings'
import Ingredients from './Ingredients'
import Cooking from './Cooking'
import { askAI, recipePrompt } from './ai'
import { loadSettings, saveSettings, loadSession, clearSession } from './storage'
import { normalizeAIRecipe } from './recipes'

const STAGES = [
  ['pick', 'Recipe'],
  ['ingredients', 'Ingredients'],
  ['cooking', 'Cooking']
]

const PRESETS = [
  'Veg fried rice',
  'Vegetable khichdi',
  'Tomato pasta'
]

const COVER_DURATION = 720
const REVEAL_DURATION = 900

function LiquidTransition({ phase }) {
  if (phase === 'idle') return null

  return (
    <div className={`liquid-transition ${phase}`} aria-hidden="true">
      <svg className="liquid-svg" xmlns="http://www.w3.org/2000/svg">
        <filter id="celery-fluid">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.009 0.016"
            numOctaves="2"
            seed="8"
            result="noise"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="noise"
            scale="95"
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
      </svg>

      <div className="liquid-surface">
        <div className="fluid-layer fluid-dark" />
        <div className="fluid-layer fluid-green" />
        <div className="fluid-layer fluid-bright" />
      </div>

      <div className="liquid-center">
        <img src="/celerylogo.png" alt="" />
        <span>Celery</span>
      </div>
    </div>
  )
}

export default function App() {
  const [settings, setSettings] = useState(loadSettings)
  const [screen, setScreen] = useState('pick')
  const [source, setSource] = useState(null)
  const [active, setActive] = useState(null)
  const [initial, setInitial] = useState(null)
  const [session, setSession] = useState(loadSession)
  const [name, setName] = useState('')
  const [ver, setVer] = useState(0)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const [displayScreen, setDisplayScreen] = useState('pick')
  const [transitionPhase, setTransitionPhase] = useState('idle')

  const timerRef = useRef([])
  const transitionLock = useRef(false)

  const transitioning = transitionPhase !== 'idle'
  const idx = STAGES.findIndex(([key]) => key === screen)

  useEffect(() => {
    return () => {
      timerRef.current.forEach(clearTimeout)
    }
  }, [])

  function navigate(nextScreen) {
    if (transitionLock.current || nextScreen === screen) return

    transitionLock.current = true

    // Start the liquid flowing over the current screen.
    setTransitionPhase('cover')

    const swapTimer = setTimeout(() => {
      // Change the page while it is covered by the liquid.
      setScreen(nextScreen)
      setDisplayScreen(nextScreen)
      setTransitionPhase('reveal')
    }, COVER_DURATION)

    const finishTimer = setTimeout(() => {
      setTransitionPhase('idle')
      transitionLock.current = false
      timerRef.current = []
    }, COVER_DURATION + REVEAL_DURATION)

    timerRef.current = [swapTimer, finishTimer]
  }

  const updateSettings = (s) => {
    setSettings(s)
    saveSettings(s)
  }

  async function planAI(n, missing = [], subs = []) {
    setBusy(true)
    setErr('')

    try {
      const recipe = await askAI(
        settings,
        recipePrompt(n, missing, subs),
        normalizeAIRecipe
      )

      setSource({ kind: 'ai', recipe })
      setVer(v => v + 1)
      navigate('ingredients')
    } catch (e) {
      setErr(e.message)
    } finally {
      setBusy(false)
    }
  }

  const openUpma = () => {
    setErr('')
    setSource({ kind: 'curated' })
    setVer(v => v + 1)
    navigate('ingredients')
  }

  const startCooking = (recipe) => {
    clearSession()
    setSession(null)
    setInitial(null)
    setActive(recipe)
    setVer(v => v + 1)
    navigate('cooking')
  }

  const resume = () => {
    setInitial(session)
    setActive(session.recipe)
    setVer(v => v + 1)
    navigate('cooking')
  }

  const leave = () => {
    clearSession()
    setSession(null)
    setInitial(null)
    navigate('pick')
  }

  const discard = () => {
    clearSession()
    setSession(null)
  }

  return (
    <>
      <header className="top">
        <div className="brand">
          <img
            className="logo"
            src="/celerylogo.png"
            alt="Celery"
          />

          <div>
            <h1>Celery</h1>
            <span className="tagline">
              Smart cooking, guided by your sensors
            </span>
          </div>
        </div>

        <ol className="stepper" aria-label="Progress">
          {STAGES.map(([key, label], i) => (
            <li
              key={key}
              className={
                i < idx
                  ? 'done'
                  : i === idx
                    ? 'active'
                    : ''
              }
            >
              <span className="num">{i + 1}</span>
              {label}
            </li>
          ))}
        </ol>
      </header>

      <main className="wrap">
        <div
          className={`screen ${
            transitioning ? 'screen-covered' : 'screen-visible'
          }`}
          key={displayScreen}
        >
          {displayScreen === 'pick' && (
            <>
              <section className="hero">
                <img
                  className="hero-logo"
                  src="/celerylogo.png"
                  alt="Celery logo"
                />

                <h2 className="hero-title">
                  Cook with confidence
                </h2>

                <p className="hero-sub">
                  Celery weighs your ingredients, watches the
                  temperature and timer, and tells you when to act.
                </p>
              </section>

              {session && (
                <section className="card resume">
                  <div>
                    <b>Continue cooking</b>
                    <div className="muted small">
                      {session.recipe.name} &middot; step{' '}
                      {session.step + 1} of {session.recipe.steps.length}
                    </div>
                  </div>

                  <div className="row">
                    <button className="go" onClick={resume}>
                      Resume
                    </button>

                    <button className="alt" onClick={discard}>
                      Discard
                    </button>
                  </div>
                </section>
              )}

              <section className="card feature">
                <div className="row between">
                  <div>
                    <span className="pill ok">Works offline</span>

                    <h2 style={{ marginTop: 10 }}>
                      Vegetable Upma
                    </h2>

                    <p className="muted" style={{ margin: 0 }}>
                      11 guided steps, weighed ingredients, safe
                      temperature limits and nutrition that updates
                      as you change the recipe.
                    </p>
                  </div>

                  <button className="go" onClick={openUpma}>
                    Cook Vegetable Upma
                  </button>
                </div>
              </section>

              <section className="card">
                <h2>Another recipe</h2>

                <p className="muted">
                  The AI plans it and suggests the limits. Celery
                  then checks your readings against them. Needs an
                  API key in Settings.
                </p>

                <div className="row">
                  <input
                    size={30}
                    placeholder="e.g. Tomato pasta"
                    value={name}
                    onChange={e => setName(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter' && name.trim() && !busy) {
                        planAI(name.trim())
                      }
                    }}
                  />

                  <button
                    disabled={busy || !name.trim()}
                    onClick={() => planAI(name.trim())}
                  >
                    {busy ? 'Planning...' : 'Plan with AI'}
                  </button>
                </div>

                <div className="row chips" style={{ marginTop: 14 }}>
                  {PRESETS.map(p => (
                    <button
                      key={p}
                      className="alt"
                      disabled={busy}
                      onClick={() => {
                        setName(p)
                        planAI(p)
                      }}
                    >
                      {p}
                    </button>
                  ))}
                </div>

                {err && <p className="err">{err}</p>}
              </section>

              <Settings
                settings={settings}
                onChange={updateSettings}
              />
            </>
          )}

          {displayScreen === 'ingredients' && source && (
            <Ingredients
              key={ver}
              source={source}
              busy={busy}
              err={err}
              onReplan={planAI}
              onStart={startCooking}
              onBack={() => {
                setErr('')
                navigate('pick')
              }}
            />
          )}

          {displayScreen === 'cooking' && active && (
            <Cooking
              key={ver}
              recipe={active}
              settings={settings}
              initial={initial}
              onExit={leave}
            />
          )}
        </div>
      </main>

      <LiquidTransition phase={transitionPhase} />
    </>
  )
}
