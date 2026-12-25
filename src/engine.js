// Celery's local data-processing unit. No AI is used here.
// The recipe supplies the limits (weight, tolerance, timer, max temperature);
// this file decides what the readings mean.

const num = (v, d = null) => {
  if (v === null || v === undefined || v === '') return d
  const n = Number(v)
  return Number.isFinite(n) ? n : d
}

export const STABLE_MS = 1500
export const LABEL = { normal: 'Normal', attention: 'Attention', critical: 'Critical', done: 'Complete' }

// Turn whatever the recipe contains into safe numbers.
export function sanitizeSteps(steps) {
  return (steps || []).map((s) => {
    const target = num(s.target_weight_g)
    const timer = num(s.timer_sec)
    const maxT = num(s.max_temp_c)
    const expT = num(s.expected_temp_c)
    const hasW = target !== null && target > 0
    const hasT = timer !== null && timer > 0
    const maxOk = maxT !== null && maxT > 0
    return {
      ...s,
      title: String(s.title || 'Step'),
      instruction: String(s.instruction || ''),
      target_weight_g: hasW ? target : null,
      tolerance_g: hasW ? Math.min(Math.max(num(s.tolerance_g, Math.max(2, target * 0.03)), 1), target * 0.2) : null,
      timer_sec: hasT ? Math.min(Math.round(timer), 3600) : null,
      max_temp_c: maxOk ? Math.min(maxT, 250) : null,
      expected_temp_c: expT !== null && expT > 0 ? Math.min(expT, 250) : null,
      heat: typeof s.heat === 'boolean' ? s.heat : maxOk, // does this step use the stove?
    }
  })
}

// Demo mode: shorter timers so a full run fits in a presentation.
export const scaleTimers = (steps, divisor) =>
  divisor > 1 ? steps.map((s) => (s.timer_sec ? { ...s, timer_sec: Math.max(5, Math.round(s.timer_sec / divisor)) } : s)) : steps

export const weightOk = (step, w) => !step.target_weight_g || Math.abs(w - step.target_weight_g) <= step.tolerance_g

// w: grams (>= 0), t: Celsius or null when there is no reading.
export function evaluate(step, { w, t, left, running, stableMs }) {
  w = Number.isFinite(w) ? Math.max(0, w) : 0
  t = Number.isFinite(t) ? t : null

  const checks = []
  const hasWeight = !!step.target_weight_g
  const hasTimer = !!step.timer_sec
  const heated = !!step.heat
  const needsTemp = !!step.max_temp_c
  const timeUp = hasTimer && left !== null && left <= 0
  const started = hasTimer && (running || (left !== null && left < step.timer_sec))
  const elapsed = hasTimer && left !== null ? step.timer_sec - left : 0
  const diff = hasWeight ? w - step.target_weight_g : 0
  const wOk = weightOk(step, w)
  const wPass = !hasWeight || (wOk && stableMs >= STABLE_MS)
  const badReading = t !== null && (t < -40 || t > 400)
  const noTemp = needsTemp && t === null
  const tempOver = needsTemp && t !== null && !badReading && t > step.max_temp_c
  const tempNear = needsTemp && t !== null && !badReading && !tempOver && t > step.max_temp_c * 0.9

  if (hasWeight) {
    checks.push({
      label: `Weight ${step.target_weight_g} g \u00b1 ${step.tolerance_g} g`,
      state: wPass ? 'ok' : wOk ? 'wait' : diff > 0 ? 'bad' : 'wait',
      detail: wPass ? 'stable' : wOk ? 'hold steady' : diff < 0 ? `add ${Math.abs(diff).toFixed(0)} g` : `remove ${diff.toFixed(0)} g`,
    })
  }
  if (needsTemp) {
    checks.push({
      label: `Temperature below ${step.max_temp_c} \u00b0C`,
      state: noTemp || badReading ? 'wait' : tempOver ? 'bad' : tempNear ? 'wait' : 'ok',
      detail: noTemp ? 'enter reading' : badReading ? 'reading looks wrong' : `${t} \u00b0C`,
    })
  }
  if (hasTimer) {
    checks.push({
      label: `Timer ${Math.floor(step.timer_sec / 60)}:${String(step.timer_sec % 60).padStart(2, '0')}`,
      state: timeUp ? 'ok' : 'wait',
      detail: timeUp ? 'finished' : started ? `${Math.max(0, left)} s left` : 'not started',
    })
  }

  let status = 'normal'
  let message = 'Do this step, then press Complete step.'
  let stoveOff = false
  const lowHeat = !!step.expected_temp_c && t !== null && started && !timeUp && elapsed > step.timer_sec * 0.35 && t < step.expected_temp_c * 0.7

  if (tempOver) {
    status = 'critical'; stoveOff = true
    message = `Temperature ${t} \u00b0C is above the ${step.max_temp_c} \u00b0C limit. Reduce the heat or switch off the stove.`
  } else if (timeUp && heated) {
    status = 'critical'; stoveOff = true
    message = 'Time is up. Switch off the stove.'
  } else if (badReading) {
    status = 'attention'; message = 'The temperature reading looks wrong. Check the value or the probe.'
  } else if (hasWeight && !wOk && diff > 0) {
    status = 'attention'; message = `Too much. Remove about ${diff.toFixed(0)} g.`
  } else if (tempNear) {
    status = 'attention'; message = `Temperature is close to the ${step.max_temp_c} \u00b0C limit. Lower the heat.`
  } else if (hasTimer && started && !timeUp && left <= 10) {
    status = 'attention'; message = `Almost done. ${Math.max(0, left)} s left.`
  } else if (lowHeat) {
    status = 'attention'; message = `Heat is lower than expected (about ${step.expected_temp_c} \u00b0C). Increase it a little.`
  } else if (timeUp && !heated) {
    message = step.end_message || 'Time is up. You can continue.'
  } else if (hasWeight && !wOk) {
    message = `Add about ${Math.abs(diff).toFixed(0)} g more.`
  } else if (hasWeight && !wPass) {
    message = 'Weight is in range. Hold steady for a moment.'
  } else if (noTemp) {
    message = 'Enter the temperature reading to continue.'
  } else if (hasTimer && !started) {
    message = heated ? 'Start the timer when the pan is on the heat.' : 'Start the timer when you are ready.'
  } else if (hasTimer && started) {
    message = `In progress. ${Math.max(0, left)} s left.`
  } else if (hasWeight) {
    message = 'Weight is correct. You can continue.'
  }

  const tempReady = !needsTemp || (t !== null && !badReading && !tempOver)
  const canAdvance = tempReady && wPass && (!hasTimer || timeUp)
  return { status, message, stoveOff, canAdvance, checks }
}