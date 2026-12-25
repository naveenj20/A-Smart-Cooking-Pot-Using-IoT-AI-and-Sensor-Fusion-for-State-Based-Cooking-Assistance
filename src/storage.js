const SETTINGS_KEY = 'celery.settings'
const SESSION_KEY = 'celery.session'
export const DEFAULTS = { provider: 'gemini', key: '', model: 'gemini-3.5-flash-lite', esp: '', demo: false }

const read = (k) => { try { return localStorage.getItem(k) } catch { return null } }
const write = (k, v) => { try { localStorage.setItem(k, v) } catch { /* storage may be blocked */ } }

export function loadSettings() {
  try { return { ...DEFAULTS, ...JSON.parse(read(SETTINGS_KEY) || read('sca') || '{}') } }
  catch { return { ...DEFAULTS } }
}
export const saveSettings = (s) => write(SETTINGS_KEY, JSON.stringify(s))

// Cooking progress, so a refresh or a closed tab does not lose your place.
export function loadSession() {
  try {
    const s = JSON.parse(read(SESSION_KEY) || 'null')
    if (s && Array.isArray(s.recipe?.steps) && s.recipe.steps.length && Number.isInteger(s.step) && s.step >= 0 && s.step < s.recipe.steps.length) return s
  } catch { /* ignore a damaged save */ }
  return null
}
export const saveSession = (s) => write(SESSION_KEY, JSON.stringify(s))
export function clearSession() { try { localStorage.removeItem(SESSION_KEY) } catch { /* ignore */ } }