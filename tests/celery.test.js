import { describe, it, expect } from 'vitest'
import { evaluate, sanitizeSteps, weightOk } from '../src/engine'
import { buildUpma, normalizeAIRecipe } from '../src/recipes'

const [weigh] = sanitizeSteps([{ target_weight_g: 100, tolerance_g: 3, heat: false }])
const [heat] = sanitizeSteps([{ timer_sec: 180, max_temp_c: 175, expected_temp_c: 130, heat: true }])
const [rest] = sanitizeSteps([{ timer_sec: 120, heat: false }])
const run = (step, o = {}) => evaluate(step, { w: 0, t: null, left: step.timer_sec, running: false, stableMs: 0, ...o })

describe('weight', () => {
  it('accepts the tolerance limits', () => {
    expect(weightOk(weigh, 97)).toBe(true)
    expect(weightOk(weigh, 103)).toBe(true)
  })
  it('rejects values outside tolerance', () => {
    expect(weightOk(weigh, 96)).toBe(false)
    expect(weightOk(weigh, 104)).toBe(false)
  })
  it('needs a stable reading', () => {
    expect(run(weigh, { w: 100, stableMs: 1000 }).canAdvance).toBe(false)
    expect(run(weigh, { w: 100, stableMs: 1500 }).canAdvance).toBe(true)
  })
  it('warns when too much is added', () => expect(run(weigh, { w: 120 }).status).toBe('attention'))
  it('treats negative and missing weight as zero', () => {
    expect(run(weigh, { w: -20, stableMs: 2000 }).canAdvance).toBe(false)
    expect(run(weigh, { w: NaN, stableMs: 2000 }).canAdvance).toBe(false)
  })
})

describe('temperature and timer', () => {
  it('is critical above the maximum', () => {
    const r = run(heat, { t: 176 })
    expect([r.status, r.stoveOff, r.canAdvance]).toEqual(['critical', true, false])
  })
  it('warns close to the maximum', () => expect(run(heat, { t: 160 }).status).toBe('attention'))
  it('is normal in the safe range', () => expect(run(heat, { t: 120 }).status).toBe('normal'))
  it('blocks a heating step without temperature', () => expect(run(heat, { left: 0 }).canAdvance).toBe(false))
  it('flags an implausible reading', () => {
    const r = run(heat, { t: 500, left: 100 })
    expect(r.canAdvance).toBe(false)
    expect(r.message).toMatch(/looks wrong/)
  })
  it('is critical when a heating timer ends', () => expect(run(heat, { t: 120, left: 0 }).status).toBe('critical'))
  it('stays normal when a resting timer ends', () => {
    const r = run(rest, { left: 0 })
    expect([r.status, r.canAdvance]).toEqual(['normal', true])
  })
  it('warns in the last 10 seconds', () => expect(run(heat, { t: 120, left: 10, running: true }).status).toBe('attention'))
  it('warns about low heat', () => expect(run(heat, { t: 60, left: 100, running: true }).status).toBe('attention'))
})

describe('recipes', () => {
  it('builds the default upma with 11 steps', () => expect(buildUpma().steps).toHaveLength(11))
  it('never skips essential ingredients', () => {
    const r = buildUpma({ off: ['rava', 'water'] })
    expect(r.ingredients.filter((i) => i.omitted)).toHaveLength(0)
  })
  it('updates steps when vegetables are skipped', () => {
    const r = buildUpma({ off: ['onion', 'veg'] })
    expect(r.steps.some((s) => s.title === 'Weigh the vegetables')).toBe(false)
  })
  it('adjusts water for vermicelli', () => {
    const r = buildUpma({ alt: { rava: 'Roasted vermicelli (semiya)' } })
    expect(r.ingredients.find((i) => i.id === 'water').qty_g).toBe(200)
  })
  it('caps unsafe temperature limits', () => expect(sanitizeSteps([{ max_temp_c: 900 }])[0].max_temp_c).toBe(250))
  it('rejects an incomplete AI reply as retryable', () => {
    let err
    try { normalizeAIRecipe({ ingredients: [] }) } catch (e) { err = e }
    expect(err?.retryable).toBe(true)
  })
})