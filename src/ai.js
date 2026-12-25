// The AI only makes suggestions: recipes, alternatives, nutrition, step limits and tips.
export const MODELS = { gemini: 'gemini-3.5-flash-lite', claude: 'claude-sonnet-5-5' }

function parseJSON(text) {
  const clean = String(text).replace(/```json|```/g, '')
  const a = clean.indexOf('{'), b = clean.lastIndexOf('}')
  try { return JSON.parse(clean.slice(a, b + 1)) } catch {
    const e = new Error('The AI reply could not be read.'); e.retryable = true; throw e
  }
}

async function callOnce({ provider, key, model }, prompt) {
  if (!key.trim()) throw new Error('Add your API key in Settings to use the AI. Vegetable Upma works without it.')
  let res
  try {
    if (provider === 'gemini') {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model.trim()}:generateContent?key=${encodeURIComponent(key.trim())}`
      res = await fetch(url, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(30000),
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0.2 } }),
      })
    } else {
      res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST', signal: AbortSignal.timeout(30000),
        headers: { 'Content-Type': 'application/json', 'x-api-key': key.trim(), 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
        body: JSON.stringify({ model: model.trim(), max_tokens: 2500, messages: [{ role: 'user', content: prompt }] }),
      })
    }
  } catch (e) {
    throw new Error(e.name === 'TimeoutError'
      ? 'The AI took too long to answer. Try again.'
      : 'Could not reach the AI. Check your internet connection (college Wi-Fi can block it).')
  }
  let j = {}
  try { j = await res.json() } catch { /* not JSON */ }
  if (!res.ok) {
    const msg = j.error?.message || `AI request failed (${res.status}).`
    const e = new Error(res.status === 429 ? 'AI quota reached. Wait a minute and try again. ' + msg : msg)
    e.retryable = res.status >= 500
    throw e
  }
  return provider === 'gemini'
    ? (j.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('')
    : (j.content || []).map((p) => p.text || '').join('')
}

// Calls the AI, parses and validates the answer, and retries once if the answer was unusable.
export async function askAI(settings, prompt, validate = (x) => x) {
  let last
  for (let i = 0; i < 2; i++) {
    try { return validate(parseJSON(await callOnce(settings, prompt))) }
    catch (e) { last = e; if (!e.retryable) break }
  }
  throw last
}

const SCHEMA = `{"name":str,"servings":2,"ingredients":[{"name":str,"qty":str,"essential":bool,"alternatives":[str],"note":str}],"nutrition":{"calories":num,"protein_g":num,"carbs_g":num,"fat_g":num,"fibre_g":num,"note":str},"steps":[{"title":str,"instruction":str,"target_weight_g":num|null,"tolerance_g":num|null,"timer_sec":num|null,"max_temp_c":num|null,"expected_temp_c":num|null,"heat":bool}]}`

export function recipePrompt(name, missing = [], subs = []) {
  return `You are the recipe planner of Celery, a smart kitchen assistant. Plan the recipe "${name}" for 2 servings, simple and quick (under 20 minutes of cooking).
Unavailable ingredients (leave them out and adapt the steps): ${missing.length ? missing.join(', ') : 'none'}.
Substitutions chosen by the cook (use the new ingredient instead): ${subs.length ? subs.map((s) => `${s.from} -> ${s.to}`).join('; ') : 'none'}.
Mark "essential": true for ingredients the dish cannot be made without (for example the main grain or pasta, water for boiled dishes, cooking fat when it is needed). Every ingredient needs 1-3 realistic alternatives (plain names).
IMPORTANT: the app checks live sensor readings itself against the numbers you give, so they must be accurate and conservative:
- target_weight_g and tolerance_g (grams): for every step where an ingredient is weighed on the kitchen scale; otherwise null. Tolerance is about 2-5% of the target, at least 2 g.
- timer_sec: for every time-based step; otherwise null.
- max_temp_c: the safe upper temperature in Celsius for every step that uses heat (water-based 110, oil never above 190, dry roasting about 175); null for steps without heat.
- expected_temp_c: the typical temperature for that step, or null.
- heat: true if the stove is on during the step, false otherwise (weighing, resting, serving).
Nutrition is per serving and must reflect the final ingredient list.
Return ONLY JSON in this shape: ${SCHEMA}`
}

// Advice only. It never changes status or safety checks.
export function tipPrompt(recipe, step, r) {
  return `You are a friendly cooking coach inside the Celery app. Someone is cooking "${recipe.name}".
Current step: ${JSON.stringify({ title: step.title, instruction: step.instruction })}
The scale reads ${r.w} g and the temperature reading is ${r.t === '' ? 'not entered' : r.t + ' C'}.
Give one short, practical tip (max 2 sentences) for this step.
Return ONLY JSON: {"tip":str}`
}