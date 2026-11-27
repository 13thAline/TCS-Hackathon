const BASE = 'https://api.openweathermap.org';

async function openWeather(path, params, key) {
  const endpoint = new URL(path, BASE);
  endpoint.search = new URLSearchParams({ ...params, appid: key });
  const response = await fetch(endpoint, { signal: AbortSignal.timeout(7000) });
  return { status: response.status, data: await response.json() };
}

const isoTime = (seconds) => Number.isFinite(seconds) && Number.isFinite(new Date(seconds * 1000).getTime())
  ? new Date(seconds * 1000).toISOString() : '';

export function weatherAlertsApi(env) {
  const handler = async (req, res, next) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname !== '/api/weather-alerts') return next();
    const send = (status, body) => {
      res.statusCode = status;
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Cache-Control', 'no-store');
      res.end(JSON.stringify(body));
    };
    if (req.method !== 'GET') return send(405, { error: 'Method not allowed' });
    const key = env.WEATHER_API_KEY?.trim();
    if (!key) return send(503, { error: 'Weather lookup is not configured. Set WEATHER_API_KEY and restart Vite.' });
    const location = url.searchParams.get('location')?.trim();
    if (!location || location.length > 120) return send(400, { error: 'Enter a city or latitude,longitude.' });

    try {
      const coordinates = location.match(/^([+-]?\d+(?:\.\d+)?)\s*,\s*([+-]?\d+(?:\.\d+)?)$/);
      let lat, lon, label = location;
      if (coordinates) {
        lat = Number(coordinates[1]);
        lon = Number(coordinates[2]);
        if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return send(400, { error: 'Coordinates are outside the valid range.' });
      } else {
        const geocoded = await openWeather('/geo/1.0/direct', { q: location, limit: 1 }, key);
        if (geocoded.status === 401 || geocoded.status === 403) return send(502, { error: 'OpenWeather rejected WEATHER_API_KEY. Check its activation and account access.' });
        if (geocoded.status !== 200 || !Array.isArray(geocoded.data)) return send(502, { error: 'OpenWeather location lookup is unavailable.' });
        const place = geocoded.data[0];
        if (!place) return send(404, { error: 'OpenWeather could not find that location. Include a country code or use coordinates.' });
        ({ lat, lon } = place);
        label = [place.name, place.state, place.country].filter(Boolean).join(', ');
      }

      const oneCall = await openWeather('/data/3.0/onecall', { lat, lon, exclude: 'current,minutely,hourly,daily' }, key);
      if (oneCall.status === 200) {
        const alerts = (Array.isArray(oneCall.data.alerts) ? oneCall.data.alerts : []).slice(0, 20).map((item) => {
          const event = String(item.event || '').slice(0, 240);
          return { headline: event, event, sender: String(item.sender_name || '').slice(0, 240),
            effective: isoTime(item.start), expires: isoTime(item.end), description: String(item.description || '').slice(0, 1500),
            tropical: /cyclone|hurricane|typhoon|tropical (?:storm|depression)/i.test([event, ...(Array.isArray(item.tags) ? item.tags : [])].join(' ')) };
        });
        return send(200, { location: label, alerts, alertAccess: true });
      }
      if (oneCall.status === 401 || oneCall.status === 403) {
        const standard = await openWeather('/data/2.5/forecast', { lat, lon, cnt: 1, units: 'metric' }, key);
        if (standard.status === 200) {
          const next = standard.data.list?.[0];
          return send(200, { location: label, alerts: [], alertAccess: false, forecast: next ? {
            time: isoTime(next.dt), description: String(next.weather?.[0]?.description || ''),
            windKmh: Number.isFinite(next.wind?.speed) ? Math.round(next.wind.speed * 3.6) : null,
          } : null });
        }
        if (standard.status === 401 || standard.status === 403) return send(502, { error: 'OpenWeather rejected WEATHER_API_KEY. Check its activation and account access.' });
      }
      return send(502, { error: oneCall.status === 429 ? 'OpenWeather quota or rate limit reached.' : 'OpenWeather alerts are temporarily unavailable.' });
    } catch {
      return send(502, { error: 'OpenWeather did not respond. Try again or paste a bulletin.' });
    }
  };
  const install = (server) => { server.middlewares.use(handler); };
  return { name: 'restockly-weather-alerts-api', configureServer: install, configurePreviewServer: install };
}
