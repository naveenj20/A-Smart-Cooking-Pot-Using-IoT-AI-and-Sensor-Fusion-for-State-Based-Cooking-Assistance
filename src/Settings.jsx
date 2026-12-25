import { MODELS } from './ai'

export default function Settings({ settings, onChange }) {
  const set = (k, v) => onChange({ ...settings, [k]: v })
  return (
    <details className="card">
      <summary>Settings</summary>
      <p className="muted small" style={{ marginTop: 10 }}>
        The AI is optional. It suggests recipes and tips, and never decides what the sensors mean.
      </p>
      <div className="row" style={{ marginTop: 10 }}>
        <label>AI provider{' '}
          <select value={settings.provider}
            onChange={(e) => onChange({ ...settings, provider: e.target.value, model: MODELS[e.target.value] })}>
            <option value="gemini">Google Gemini</option>
            <option value="claude">Anthropic Claude</option>
          </select>
        </label>
        <label>API key{' '}
          <input type="password" size={28} placeholder="paste your key" value={settings.key}
            onChange={(e) => set('key', e.target.value)} />
        </label>
        <label>Model{' '}
          <input size={22} value={settings.model} onChange={(e) => set('model', e.target.value)} />
        </label>
      </div>
      <div className="row" style={{ marginTop: 12 }}>
        <label>ESP32 address (optional){' '}
          <input size={28} placeholder="http://192.168.1.50" value={settings.esp}
            onChange={(e) => set('esp', e.target.value)} />
        </label>
        <span className="small muted">Printed in the Arduino Serial Monitor. Leave empty to type the weight by hand.</span>
      </div>
      <label className="tick-row" style={{ marginTop: 14 }}>
        <input type="checkbox" checked={settings.demo} onChange={(e) => set('demo', e.target.checked)} />
        <span>Demo mode: timers run 6&times; faster <span className="muted small">(applies to the next cooking session)</span></span>
      </label>
      <p className="small muted">Your key stays in this browser only. Use it for demos, not for a public website.</p>
    </details>
  )
}