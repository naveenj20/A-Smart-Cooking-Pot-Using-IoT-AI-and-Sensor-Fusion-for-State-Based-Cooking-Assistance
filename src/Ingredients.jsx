import { useState, useMemo } from 'react'
import { buildUpma, totalMinutes } from './recipes'

export default function Ingredients({ source, busy, err, onReplan, onStart, onBack }) {
  const isAI = source.kind === 'ai'
  const [sel, setSel] = useState({ off: [], alt: {} }) // skipped ids and chosen alternatives
  const view = useMemo(() => (isAI ? null : buildUpma(sel)), [isAI, sel])
  const recipe = isAI ? source.recipe : view

  const rows = isAI
    ? recipe.ingredients.map((g) => ({
        id: g.id, baseName: g.name, name: sel.alt[g.id] || g.name, qtyText: g.qty, essential: g.essential,
        omitted: sel.off.includes(g.id), alternatives: g.alternatives.map((name) => ({ name })), note: g.note,
        picked: sel.alt[g.id] || '',
      }))
    : view.ingredients.map((r) => ({
        id: r.id, baseName: r.base.name, name: r.name, qtyText: r.qtyText, essential: r.essential,
        omitted: r.omitted, alternatives: r.alternatives, note: r.choice?.note || '', picked: sel.alt[r.id] || '',
      }))

  const dirty = isAI && (sel.off.length > 0 || Object.keys(sel.alt).length > 0)
  const toggle = (row) => {
    if (row.essential) return
    setSel((s) => ({ ...s, off: s.off.includes(row.id) ? s.off.filter((x) => x !== row.id) : [...s.off, row.id] }))
  }
  const pick = (id, name) => setSel((s) => {
    const alt = { ...s.alt }
    if (name) alt[id] = name; else delete alt[id]
    return { ...s, alt }
  })
  const replan = () => {
    const find = (id) => recipe.ingredients.find((g) => g.id === id)?.name
    const missing = sel.off.map(find).filter(Boolean)
    const subs = Object.entries(sel.alt).map(([id, to]) => ({ from: find(id), to })).filter((s) => s.from)
    onReplan(recipe.name, missing, subs)
  }

  const n = recipe.nutrition
  const facts = [['Calories', n.calories, 'kcal'], ['Protein', n.protein_g, 'g'], ['Carbs', n.carbs_g, 'g'], ['Fat', n.fat_g, 'g'], ['Fibre', n.fibre_g, 'g']]

  return (
    <div className="grid">
      <div className="card">
        <h2>{recipe.name}</h2>
        <p className="muted">
          Untick what you don't have, or pick an alternative. Greyed items are required for this dish.
        </p>
        <ul className="list">
          {rows.map((row, i) => (
            <li key={row.id} className={`ing reveal ${row.omitted ? 'off' : ''} ${row.essential ? 'req' : ''}`} style={{ animationDelay: `${i * 45}ms` }}>
              <label className="tick-row">
                <input type="checkbox" checked={!row.omitted} disabled={row.essential} onChange={() => toggle(row)} />
                <span>
                  <b>{row.name}</b> <span className="muted">&middot; {row.qtyText}</span>
                  {row.essential && <span className="pill">Required</span>}
                  {row.omitted && <span className="pill">Skipped</span>}
                </span>
              </label>
              {row.alternatives.length > 0 && (
                <div className="alt-pick">
                  <label>Use instead{' '}
                    <select value={row.picked} disabled={row.omitted} onChange={(e) => pick(row.id, e.target.value)}>
                      <option value="">{row.baseName} (original)</option>
                      {row.alternatives.map((a) => <option key={a.name} value={a.name}>{a.name}</option>)}
                    </select>
                  </label>
                </div>
              )}
              {row.note && !row.omitted && <div className="small muted note">{row.note}</div>}
            </li>
          ))}
        </ul>

        {recipe.notes?.length > 0 && (
          <div className="msg small">{recipe.notes.map((t) => <div key={t}>{t}</div>)}</div>
        )}

        <div className="row" style={{ marginTop: 18 }}>
          {isAI && <button className="alt" disabled={busy || !dirty} onClick={replan}>{busy ? 'Planning...' : 'Re-plan with my changes'}</button>}
          <button className="go" disabled={busy || dirty} onClick={() => onStart(recipe)}>Start cooking</button>
          <button className="alt" onClick={onBack}>Back</button>
        </div>
        {dirty && <p className="small muted">Press Re-plan so the AI can adjust the steps to your changes.</p>}
        {err && <p className="err">{err}</p>}
      </div>

      <div>
        <div className="card">
          <h2>Nutrition per serving</h2>
          <div className="nut">
            {facts.map(([label, v, unit]) => (
              <div key={label}>
                <b key={v} className="mono pop">{v}</b>
                <span>{label} ({unit})</span>
              </div>
            ))}
          </div>
          {n.note && <p className="small muted" style={{ marginBottom: 0 }}>{n.note}</p>}
        </div>

        <div className="card">
          <h2>Cooking plan</h2>
          <p className="muted small">{recipe.steps.length} steps &middot; about {totalMinutes(recipe.steps)} min of timed cooking</p>
          <ol className="plan">
            {recipe.steps.map((s, i) => <li key={i}>{s.title}</li>)}
          </ol>
        </div>
      </div>
    </div>
  )
}