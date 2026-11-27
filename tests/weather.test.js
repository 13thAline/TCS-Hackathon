import assert from 'node:assert/strict';
import test from 'node:test';
import { weatherAlertsApi } from '../src/services/weatherMiddleware.js';

test('weather route separates government alerts, forecast-only access and invalid credentials', async (t) => {
  let access = 'alerts';
  t.mock.method(globalThis, 'fetch', async (url) => {
    assert.equal(url.hostname, 'api.openweathermap.org');
    assert.equal(url.searchParams.get('appid'), 'test-key');
    if (access === 'invalid') return Response.json({}, { status: 401 });
    if (url.pathname === '/geo/1.0/direct') {
      return Response.json([{ name: 'Test City', country: 'GB', lat: 51.5, lon: -0.1 }]);
    }
    if (url.pathname === '/data/3.0/onecall') {
      if (access === 'forecast') return Response.json({}, { status: 401 });
      return Response.json({ alerts: [{ event: 'Tropical Storm Warning', start: 1735689600, sender_name: 'Test agency' }] });
    }
    assert.equal(url.pathname, '/data/2.5/forecast');
    return Response.json({ list: [{ dt: 1735689600, weather: [{ description: 'rain' }], wind: { speed: 10 } }] });
  });
  let handler;
  weatherAlertsApi({ WEATHER_API_KEY: 'test-key' }).configureServer({
    middlewares: { use: (callback) => { handler = callback; } },
  });
  async function request(path) {
    let body;
    const response = { setHeader() {}, end: (value) => { body = JSON.parse(value); } };
    await handler({ method: 'GET', url: path }, response, () => assert.fail('route was skipped'));
    assert.doesNotMatch(JSON.stringify(body), /test-key/);
    return { status: response.statusCode, body };
  }

  const result = await request('/api/weather-alerts?location=Test%20City');
  assert.equal(result.status, 200);
  assert.equal(result.body.alertAccess, true);
  assert.equal(result.body.alerts[0].tropical, true);
  assert.equal(result.body.alerts[0].effective, '2025-01-01T00:00:00.000Z');

  access = 'forecast';
  const fallback = await request('/api/weather-alerts?location=51.5%2C-0.1');
  assert.equal(fallback.body.alertAccess, false);
  assert.equal(fallback.body.forecast.windKmh, 36);

  access = 'invalid';
  const invalid = await request('/api/weather-alerts?location=Test%20City');
  assert.equal(invalid.status, 502);
  assert.match(invalid.body.error, /rejected WEATHER_API_KEY/);
});
