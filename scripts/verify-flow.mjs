import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const target = new URL(process.argv[2] || 'http://127.0.0.1:3000');
if (!['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname)) {
  throw new Error('Use a loopback URL and a disposable demo database. This check writes reservations.');
}

class BrowserSession {
  #cookies = new Map();
  #token;

  async request(path, { method = 'GET', data, status = 200, csrf = true, key } = {}) {
    const headers = new Headers();
    if (this.#cookies.size) {
      headers.set('Cookie', [...this.#cookies].map(([name, value]) => `${name}=${value}`).join('; '));
    }
    if (data !== undefined) headers.set('Content-Type', 'application/json');
    if (method !== 'GET' && csrf && this.#token) headers.set('X-CSRF-Token', this.#token);
    if (key) headers.set('Idempotency-Key', key);

    const response = await fetch(new URL('/api' + path, target), {
      method, headers, body: data === undefined ? undefined : JSON.stringify(data), redirect: 'manual',
      signal: AbortSignal.timeout(12000),
    });
    for (const cookie of response.headers.getSetCookie()) {
      const [pair] = cookie.split(';', 1);
      const separator = pair.indexOf('=');
      this.#cookies.set(pair.slice(0, separator), pair.slice(separator + 1));
    }
    const result = response.status === 204 ? null : await response.json();
    assert.ok([status].flat().includes(response.status), `${method} ${path} -> ${response.status} ${JSON.stringify(result)}`);
    if (typeof result?.csrfToken === 'string') this.#token = result.csrfToken;
    return { status: response.status, data: result };
  }

  async demo(role) {
    const session = await this.request('/auth/session');
    assert.ok(role === 'OPERATOR' ? session.data.demoOperatorEnabled : session.data.demoEnabled, 'Enable the appropriate local demo mode.');
    const login = await this.request('/auth/demo', { method: 'POST', data: { role } });
    assert.equal(login.data.user.role, role);
  }
}

const operator = new BrowserSession();
const audience = [new BrowserSession(), new BrowserSession()];
const anonymous = new BrowserSession();

await anonymous.request('/bookings', { status: 401 });
const { data: shows } = await anonymous.request('/shows');
assert.ok(shows.length >= 6);
await Promise.all([operator.demo('OPERATOR'), ...audience.map(client => client.demo('PATRON'))]);
await audience[0].request('/operator/overview', { status: 403 });

const show = shows[0];
const startsAt = new Date(Date.now() + 1000 * 60 * 60 * 24 * 60 + Math.floor(Math.random() * 20) * 86400000);
const { data: upcoming } = await operator.request('/operator/sessions', {
  method: 'POST', data: { showId: show.id, startsAt: startsAt.toISOString(), price: 28000 }, status: [200, 201],
});

const requested = { sessionId: upcoming.id, seatIds: ['F8'] };
const keys = audience.map(() => randomUUID());
await audience[0].request('/bookings', { method: 'POST', data: requested, key: keys[0], csrf: false, status: 403 });
const attempts = await Promise.all(audience.map((client, index) => client.request('/bookings', {
  method: 'POST', data: requested, key: keys[index], status: [200, 201, 409],
})));
assert.equal(attempts.filter(result => result.status === 409).length, 1);
const winner = attempts.findIndex(result => result.status !== 409);
const booking = attempts[winner].data;
const replay = await audience[winner].request('/bookings', { method: 'POST', data: requested, key: keys[winner], status: [200, 201] });
assert.equal(replay.data.id, booking.id);
await audience[1 - winner].request(`/bookings/${booking.id}/cancel`, { method: 'POST', data: {}, status: [403, 404] });
const seatBefore = await anonymous.request(`/sessions/${upcoming.id}/seats`);
assert.equal(seatBefore.data.seats.find(seat => seat.id === 'F8').status, 'BOOKED');
await audience[winner].request(`/bookings/${booking.id}/cancel`, { method: 'POST', data: {} });
const seatAfter = await anonymous.request(`/sessions/${upcoming.id}/seats`);
assert.equal(seatAfter.data.seats.find(seat => seat.id === 'F8').status, 'AVAILABLE');
const audit = await operator.request('/operator/audit');
assert.ok(audit.data.some(item => item.action === 'BOOKING_CANCELLED'));
await operator.request(`/operator/sessions/${upcoming.id}`, { method: 'PATCH', data: { status: 'CANCELLED' } });
console.log('Verified catalog, session cookies, CSRF, operator role, booking ownership, concurrent seats, replay, cancellation and audit.');
