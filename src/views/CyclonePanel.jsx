import React, { useState } from 'react';
import { draftLandfall, essentialGroup, simulatedCyclone, validateCyclone } from '../engine/cyclone';

const blank = { source: 'staff', evidence: '', landfall: '', region: 'all', uplift: 100, delay: 2 };

export function CyclonePanel({ bundle, active, busy, onChange }) {
  const [draft, setDraft] = useState(() => active || { ...blank, landfall: bundle.dates[3] });
  const [simulation, setSimulation] = useState(null);
  const [location, setLocation] = useState('');
  const [weather, setWeather] = useState(null);
  const [weatherError, setWeatherError] = useState('');
  const [weatherBusy, setWeatherBusy] = useState(false);
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState('');
  const regions = [...new Set(bundle.products.map((item) => item.region))];
  const groups = new Set(bundle.products.map(essentialGroup).filter(Boolean));
  function edit(values) {
    const next = { ...draft, ...values };
    if (next.source !== 'simulation') delete next.simulation;
    setDraft(next);
    setPreview(null);
    setError('');
  }
  function loadSimulation() {
    const demo = simulatedCyclone(bundle.dates);
    setSimulation(demo.days);
    setWeather(null);
    setWeatherError('');
    edit(demo.event);
  }
  async function checkWeather(event) {
    event.preventDefault();
    if (!location.trim()) return;
    setWeatherBusy(true);
    setWeatherError('');
    setWeather(null);
    try {
      const query = new URLSearchParams({ location: location.trim() });
      const response = await fetch(`${import.meta.env.BASE_URL}api/weather-alerts?${query}`);
      const data = await response.json().catch(() => null);
      if (!response.ok || !data) throw new Error(data?.error || 'Weather lookup requires the Vite server.');
      setWeather(data);
    } catch (failure) {
      setWeatherError(failure.message);
    } finally {
      setWeatherBusy(false);
    }
  }
  function useAlert(alert) {
    const evidence = [`OpenWeather · ${weather.location}`, alert.headline, alert.sender,
      alert.effective && `Alert effective ${alert.effective}`,
      alert.expires && `Alert expires ${alert.expires}`, alert.description].filter(Boolean).join('\n').slice(0, 2000);
    edit({ source: 'weather', evidence, landfall: '' });
  }
  function review(event) {
    event.preventDefault();
    const issue = validateCyclone(draft, bundle.dates);
    setError(issue);
    if (!issue) setPreview(draft);
  }
  return <section className="panel advisor-panel" id="disaster-preparedness" tabIndex={-1}>
    <h2>Disaster preparedness</h2>
    <h3>Cyclone scenario</h3>
    <p>Enter a staff report or paste a weather bulletin or news excerpt. Confirm the date, regional scope and assumptions before applying them to forecasts.</p>
    <div className="advisor-controls">
      <button className="btn btn-go" type="button" disabled={weatherBusy || busy} onClick={loadSimulation}>
        Load simulated 7-day weather
      </button>
    </div>
    {simulation && draft.source === 'simulation' && <div className="advisor-notice">
      <p><strong>Synthetic weather demo</strong> · These invented conditions are shown for the next seven days.
        ReStockly replays them by day position against the historical inventory window.</p>
      <div className="tbl-wrap"><table>
        <thead><tr><th className="l">Synthetic date</th><th className="l">Condition</th><th>Gusts (km/h)</th><th>Rain (mm)</th><th>Replay date</th></tr></thead>
        <tbody>{simulation.map((day) => <tr key={day.date}><td className="l">{day.date}</td>
          <td className="l">{day.condition}</td><td>{day.gustKmh}</td><td>{day.rainMm}</td><td>{day.replayDate}</td></tr>)}</tbody>
      </table></div>
    </div>}
    <form className="advisor-controls" onSubmit={checkWeather}>
      <label>Live weather location<input required maxLength={120} value={location}
        placeholder="City or latitude,longitude" onChange={(e) => setLocation(e.target.value)} /></label>
      <button className="btn btn-sm" type="submit" disabled={weatherBusy || !location.trim()}>
        {weatherBusy ? 'Checking weather…' : 'Check live weather alerts'}
      </button>
    </form>
    {weatherError && <p role="alert">{weatherError}</p>}
    {weather && <div className="advisor-notice" aria-live="polite">
      <p>Live alerts near {weather.location || location}. Alert effective times describe the warning window. Enter landfall separately from a verified source.</p>
      {!weather.alertAccess ? <div>
        <p>This key can access the standard forecast. Government alerts require OpenWeather One Call access. Paste an official bulletin to draft a cyclone event.</p>
        {weather.forecast && <p>Next forecast {weather.forecast.time} · {weather.forecast.description}
          {weather.forecast.windKmh != null && ` · wind ${weather.forecast.windKmh} km/h`}.</p>}
      </div> : weather.alerts.some((alert) => alert.tropical) ? <ul>
        {weather.alerts.filter((alert) => alert.tropical).map((alert, index) => <li key={index}>
          <strong>{alert.headline || alert.event}</strong>{alert.sender && ` · ${alert.sender}`}
          {alert.effective && <div>Alert effective {alert.effective}</div>}
          <button type="button" className="btn btn-sm" onClick={() => useAlert(alert)}>Use as scenario evidence</button>
        </li>)}
      </ul> : <p>No cyclone, hurricane, typhoon or tropical storm warning was returned for this location.</p>}
      <small>The forecast below is a historical demo. To replay this signal as a scenario, choose a date that overlaps the displayed forecast window.</small>
    </div>}
    <form onSubmit={review}>
      <div className="advisor-controls">
        <label>Signal source<select value={draft.source} onChange={(e) => edit({ source: e.target.value })}>
          <option value="staff">Staff input</option><option value="weather">Weather bulletin</option><option value="news">News excerpt</option>
          {draft.source === 'simulation' && <option value="simulation">Synthetic weather demo</option>}
        </select></label>
        <label>Landfall date<input required type="date" readOnly={draft.source === 'simulation'} value={draft.landfall} onChange={(e) => edit({ landfall: e.target.value })} /></label>
        <label>Affected region<select value={draft.region} onChange={(e) => edit({ region: e.target.value })}>
          <option value="all">All dataset regions</option>
          {regions.map((region) => <option key={region}>{region}</option>)}
        </select></label>
        <label>Peak essential uplift (%)<input required type="number" min="0" max="150" value={draft.uplift}
          onChange={(e) => edit({ uplift: +e.target.value })} /></label>
        <label>Supplier delay (days)<input required type="number" min="0" max="7" value={draft.delay}
          onChange={(e) => edit({ delay: +e.target.value })} /></label>
      </div>
      {draft.source !== 'staff' && <label>Source excerpt<textarea rows={3} maxLength={2000} readOnly={draft.source === 'simulation'} value={draft.evidence}
        onChange={(e) => edit({ evidence: e.target.value, landfall: draftLandfall(e.target.value) || draft.landfall })} /></label>}
      <div className="advisor-controls">
        <button className="btn btn-go" type="submit" disabled={busy}>Review cyclone scenario</button>
        {active && <button className="btn btn-sm" type="button" disabled={busy}
          onClick={() => { setPreview(null); onChange(null); }}>Clear confirmed event</button>}
      </div>
    </form>
    {error && <p role="alert">{error}</p>}
    {preview && <div className="advisor-notice">
      <p>{preview.simulation && <>Synthetic landfall {preview.simulation.weatherLandfall}. </>}Confirm landfall on <strong>{preview.landfall}</strong> for {preview.region === 'all' ? 'all dataset regions' : preview.region}, with up to {preview.uplift}% essential-demand uplift and {preview.delay} days of supplier delay. Check these values against the source.</p>
      <button className="btn btn-go" type="button" disabled={busy}
        onClick={() => { onChange({ ...preview, confirmedAt: new Date().toISOString() }); setPreview(null); }}>Confirm and apply cyclone</button>
    </div>}
    {busy && <p role="status">Updating priority queue and forecasts…</p>}
    {active && <p role="status">{active.source === 'simulation' ? 'Confirmed synthetic cyclone scenario' : 'Confirmed cyclone scenario'} · {active.landfall} · {active.region === 'all' ? 'All dataset regions' : active.region}.</p>}
    <p>Forecast dates {bundle.dates[0]} through {bundle.dates.at(-1)}. Essential inventory in this dataset includes {[...groups].join(', ') || 'no mapped categories'}.
      {' '}Missing from the catalog: {['Water', 'Batteries', 'Candles', 'Packaged food'].filter((group) => !groups.has(group)).join(', ') || 'none'}.</p>
    <small>Demand multipliers, delivery delays and 25% wider forecast errors on affected dates are scenario assumptions. Pasted excerpts stay in the browser and are reviewed by staff.</small>
  </section>;
}
