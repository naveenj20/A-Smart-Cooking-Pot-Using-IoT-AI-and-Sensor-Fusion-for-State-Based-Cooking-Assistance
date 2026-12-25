import { sanitizeSteps } from './engine'

const r1 = (x) => Math.round(x * 10) / 10
const nut = (kcal, p, c, f, fib) => ({ kcal, p, c, f, fib })
const ZERO = nut(0, 0, 0, 0, 0)

// ---------- Vegetable Upma: built in, works with no internet and no AI ----------
// Nutrition values are typical figures per 100 g (approximate).
export const UPMA_BASE = [
  { id: 'rava', name: 'Semolina (rava)', qty_g: 100, essential: true, weigh: true, per100: nut(360, 12.7, 72.8, 1.1, 3.9),
    alternatives: [
      { name: 'Roasted vermicelli (semiya)', qty_factor: 1, water_factor: 0.8, roast_factor: 0.7, cook_factor: 0.6, per100: nut(352, 11, 73, 1.5, 3.5), note: 'Needs less water and cooks faster.' },
      { name: 'Broken wheat (dalia)', qty_factor: 1, water_factor: 1.2, roast_factor: 1, cook_factor: 3, per100: nut(342, 12, 69, 1.5, 11), note: 'Needs more water and a much longer cook.' },
    ] },
  { id: 'water', name: 'Water', qty_g: 250, essential: true, weigh: true, per100: ZERO, alternatives: [] },
  { id: 'oil', name: 'Cooking oil', qty_g: 10, essential: true, weigh: true, per100: nut(884, 0, 0, 100, 0),
    alternatives: [
      { name: 'Ghee', per100: nut(900, 0, 0, 100, 0), note: 'Gives a richer flavour.' },
      { name: 'Coconut oil', per100: nut(862, 0, 0, 100, 0) },
    ] },
  { id: 'mustard', name: 'Mustard seeds', qty_g: 2, essential: false, weigh: false, per100: nut(508, 26, 28, 36, 12),
    alternatives: [{ name: 'Cumin seeds', per100: nut(375, 18, 44, 22, 11) }] },
  { id: 'curry', name: 'Curry leaves', qty_g: 2, essential: false, weigh: false, per100: nut(108, 6.1, 18.7, 1, 6.4),
    alternatives: [{ name: 'Coriander leaves', per100: nut(23, 2.1, 3.7, 0.5, 2.8) }] },
  { id: 'onion', name: 'Onion, chopped', qty_g: 50, essential: false, weigh: true, per100: nut(40, 1.1, 9.3, 0.1, 1.7),
    alternatives: [{ name: 'Spring onion, chopped', per100: nut(32, 1.8, 7.3, 0.2, 2.6) }] },
  { id: 'veg', name: 'Mixed vegetables (carrot, beans, peas)', qty_g: 100, essential: false, weigh: true, per100: nut(60, 3, 11, 0.4, 4),
    alternatives: [
      { name: 'Green peas', per100: nut(81, 5.4, 14.5, 0.4, 5.1) },
      { name: 'Carrot', per100: nut(41, 0.9, 9.6, 0.2, 2.8) },
      { name: 'Capsicum', per100: nut(31, 1, 6, 0.3, 2.1) },
    ] },
  { id: 'chilli', name: 'Green chilli', qty_g: 5, essential: false, weigh: false, per100: nut(40, 2, 9, 0.2, 1.5),
    alternatives: [{ name: 'Black pepper powder', qty_factor: 0.2, per100: nut(251, 10, 64, 3.3, 25) }] },
  { id: 'salt', name: 'Salt', qty_g: 3, essential: false, weigh: false, per100: ZERO, alternatives: [] },
]

export const UPMA_INFO = { id: 'upma', name: 'Vegetable Upma', servings: 2 }

// sel = { off: [ids of skipped optional ingredients], alt: { id: name of chosen alternative } }
export function buildUpma(sel = {}) {
  const off = new Set(sel.off || [])
  const alt = sel.alt || {}
  const notes = []

  const rows = UPMA_BASE.map((b) => {
    const choice = b.alternatives.find((a) => a.name === alt[b.id]) || null
    return {
      id: b.id, base: b, choice, essential: b.essential, alternatives: b.alternatives,
      omitted: !b.essential && off.has(b.id), // essential items can never be skipped
      name: choice ? choice.name : b.name,
      qty_g: r1(b.qty_g * (choice?.qty_factor ?? 1)),
      weigh: b.weigh, per100: choice ? choice.per100 : b.per100,
    }
  })
  const get = (id) => rows.find((r) => r.id === id)
  const on = (id) => (get(id).omitted ? null : get(id))

  const rava = get('rava'), water = get('water'), oil = get('oil')
  const wf = rava.choice?.water_factor ?? 1
  water.qty_g = Math.round((water.base.qty_g * wf) / 5) * 5
  const rf = rava.choice?.roast_factor ?? 1
  const cf = rava.choice?.cook_factor ?? 1
  if (rava.choice) notes.push(`${rava.choice.name}: ${rava.choice.note} Water set to ${water.qty_g} g.`)
  if (oil.choice?.note) notes.push(`${oil.choice.name}: ${oil.choice.note}`)
  rows.forEach((r) => { r.qtyText = `${r.qty_g} g` })

  const lc = (s) => s.charAt(0).toLowerCase() + s.slice(1)
  const list = (a) => (a.length > 1 ? a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1] : a[0] || '')
  const mustard = on('mustard'), curry = on('curry'), onion = on('onion'), veg = on('veg'), chilli = on('chilli'), salt = on('salt')
  const steps = []
  const weigh = (title, instruction, target) =>
    steps.push({ title, instruction, target_weight_g: target, tolerance_g: Math.max(2, Math.round(target * 0.03)), heat: false })

  weigh(`Weigh the ${lc(rava.name)}`, `Put an empty bowl on the scale and press Tare. Add the ${lc(rava.name)} until the target is reached, then set the bowl aside.`, rava.qty_g)
  weigh('Weigh the oil', `Empty the scale, put a small cup on it and press Tare. Add the ${lc(oil.name)} until the target is reached.`, oil.qty_g)
  const vegRows = [onion, veg].filter(Boolean)
  if (vegRows.length) {
    weigh('Weigh the vegetables', `Empty the scale, put a bowl on it and press Tare. Add the ${list(vegRows.map((r) => lc(r.name)))} until the target is reached.`, r1(vegRows.reduce((s, r) => s + r.qty_g, 0)))
  } else {
    notes.push('No vegetables selected, so this will be a plain upma.')
  }
  weigh('Weigh the water', 'Empty the scale, put a jug on it and press Tare. Pour in the water until the target is reached.', water.qty_g)

  steps.push({ title: `Dry roast the ${lc(rava.name)}`, heat: true,
    instruction: `Heat a dry pan on medium-low. Add the ${lc(rava.name)} and stir continuously until it smells nutty and turns lightly golden, without browning. Move it to a plate.`,
    timer_sec: Math.round(180 * rf), max_temp_c: 175, expected_temp_c: 130 })

  const seeds = mustard ? `the ${lc(mustard.name)}` : ''
  const flav = [curry && `the ${lc(curry.name)}`, chilli && `the ${lc(chilli.name)}`].filter(Boolean)
  steps.push({ title: 'Temper the spices', heat: true,
    instruction: `Heat the ${lc(oil.name)} in the pan on medium. ${seeds ? `Add ${seeds} and let them splutter. ` : ''}${flav.length ? `Add ${list(flav)} and stir for a few seconds. ` : ''}Do not let the oil smoke.`,
    timer_sec: 60, max_temp_c: 190, expected_temp_c: 150 })

  if (vegRows.length || chilli) {
    steps.push({ title: 'Saut\u00e9 the vegetables', heat: true,
      instruction: `Add the ${list(vegRows.map((r) => lc(r.name)))} and saut\u00e9 on medium heat until the onion turns translucent and the vegetables are tender-crisp.`.replace('Add the  and', 'Add'),
      timer_sec: 180, max_temp_c: 175, expected_temp_c: 120 })
  }

  steps.push({ title: 'Add water and bring to a boil', heat: true,
    instruction: `Pour in the ${water.qty_g} g of water${salt ? ' and add the salt' : ''}. Bring it to a rolling boil.`,
    timer_sec: 120, max_temp_c: 110, expected_temp_c: 95 })

  steps.push({ title: `Add the ${lc(rava.name)} and cook`, heat: true,
    instruction: `Reduce to low heat. Add the roasted ${lc(rava.name)} slowly with one hand while stirring with the other to avoid lumps. Cover and cook until the water is absorbed.`,
    timer_sec: Math.round(180 * cf), max_temp_c: 110, expected_temp_c: 90 })

  steps.push({ title: 'Rest, covered', heat: false, end_message: 'Resting is complete. Fluff with a fork.',
    instruction: 'Switch off the stove and keep the pan covered. Let it rest so the grains finish steaming.',
    timer_sec: 120 })

  steps.push({ title: 'Fluff and serve', heat: false, instruction: 'Fluff the upma gently with a fork and serve hot.' })

  const active = rows.filter((r) => !r.omitted)
  const tot = active.reduce((a, r) => {
    const k = r.qty_g / 100
    return { kcal: a.kcal + r.per100.kcal * k, p: a.p + r.per100.p * k, c: a.c + r.per100.c * k, f: a.f + r.per100.f * k, fib: a.fib + r.per100.fib * k }
  }, nut(0, 0, 0, 0, 0))
  const sv = UPMA_INFO.servings

  return {
    kind: 'curated', ...UPMA_INFO, ingredients: rows, notes,
    nutrition: { calories: Math.round(tot.kcal / sv), protein_g: r1(tot.p / sv), carbs_g: r1(tot.c / sv), fat_g: r1(tot.f / sv), fibre_g: r1(tot.fib / sv),
      note: 'Estimated from typical values per 100 g. Real values vary with brands and portions.' },
    steps: sanitizeSteps(steps),
  }
}

// ---------- AI recipes: validate everything before the app uses it ----------
const n0 = (v) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : 0)
const text = (v) => (typeof v === 'string' ? v.trim() : '')

export function normalizeAIRecipe(raw) {
  const bad = (m) => { const e = new Error(m); e.retryable = true; throw e }
  if (!raw || typeof raw !== 'object') bad('The AI reply was not a recipe.')
  const ingredients = (Array.isArray(raw.ingredients) ? raw.ingredients : [])
    .filter((g) => g && text(g.name))
    .slice(0, 25)
    .map((g, i) => ({
      id: 'i' + i, name: text(g.name), qty: text(String(g.qty ?? '')) || 'as needed', essential: g.essential === true, note: text(g.note),
      alternatives: (Array.isArray(g.alternatives) ? g.alternatives : []).map((a) => text(typeof a === 'string' ? a : a?.name)).filter(Boolean).slice(0, 4),
    }))
  if (ingredients.length < 2) bad('The AI did not return a usable ingredient list.')
  const steps = sanitizeSteps((Array.isArray(raw.steps) ? raw.steps : []).filter((s) => s && text(s.title) && text(s.instruction)).slice(0, 20))
  if (steps.length < 2) bad('The AI did not return usable cooking steps.')
  const nt = raw.nutrition || {}
  return {
    kind: 'ai', name: text(raw.name) || 'Custom recipe', servings: 2, ingredients, steps,
    nutrition: { calories: Math.round(n0(nt.calories)), protein_g: n0(nt.protein_g), carbs_g: n0(nt.carbs_g), fat_g: n0(nt.fat_g), fibre_g: n0(nt.fibre_g), note: text(nt.note) },
  }
}

export const totalMinutes = (steps) => Math.max(1, Math.round(steps.reduce((s, x) => s + (x.timer_sec || 0), 0) / 60))