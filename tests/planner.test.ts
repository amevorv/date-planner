import { beforeEach, describe, expect, it } from 'vitest';
import { newCode, Planner, visitorKey, type DataFile, type OwnerState } from '../worker/src/planner';

const PASSWORD = 'correct horse battery staple';
const date = { id: 'a', ideaName: 'Hiking date', placeName: 'Aburi', address: null, mapsUrl: 'https://www.google.com/maps/search/?q=1', date: '2027-01-02', time: '19:00' };

let file: DataFile;
let store: Map<string, unknown>;
let clock: number;
let password: string;

function planner(): Planner {
  return new Planner({
    masterPassword: password,
    withFile: async (change) => {
      const copy = structuredClone(file);
      if (change(copy)) file = copy;
      return structuredClone(file);
    },
    get: async <T>(key: string) => structuredClone(store.get(key)) as T | undefined,
    put: async (key, value) => void store.set(key, structuredClone(value)),
    now: () => clock,
  });
}

async function call<T = { error?: string }>(method: string, path: string, body?: unknown, options: { session?: string; ip?: string } = {}) {
  const res = await planner().handle(new Request(`https://x${path}`, {
    method,
    headers: { 'cf-connecting-ip': options.ip ?? '1.1.1.1', ...(options.session ? { authorization: `Bearer ${options.session}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  }));
  return { status: res.status, body: (await res.json()) as T };
}
const signIn = async () => (await call<{ session: string }>('POST', '/owner/login', { password: PASSWORD })).body.session;
const makeCode = async (session: string) =>
  (await call<{ code: string; state: OwnerState }>('POST', '/owner/codes', { label: 'Ama' }, { session })).body;

beforeEach(() => {
  file = { codes: [], dates: [] };
  store = new Map();
  clock = Date.parse('2026-12-30T12:00:00Z');
  password = PASSWORD;
});

describe('codes', () => {
  it('are six easy-to-read letters', () => {
    for (let i = 0; i < 300; i++) expect(newCode()).toMatch(/^[A-HJKMNP-Z]{6}$/);
  });

  it('let a guest send a date, which only the owner can see', async () => {
    const session = await signIn();
    const { code } = await makeCode(session);
    expect((await call('POST', '/guest/check', { code: code.toLowerCase() })).status).toBe(200);
    const sent = await call('POST', '/guest/pick', { code, date });
    expect(sent.body).toEqual({ ok: true });
    await call('POST', '/guest/pick', { code, date });
    const state = await call<OwnerState>('GET', '/owner/state', undefined, { session });
    expect(state.body.dates).toHaveLength(1);
    expect(state.body.dates[0]).toMatchObject({ placeName: 'Aburi', from: 'Ama' });
    expect((await call('GET', '/owner/state')).status).toBe(401);
    expect((await call('GET', '/owner/state', undefined, { session: code })).status).toBe(401);
  });

  it('stop working as soon as they are cancelled, but keep dates already sent', async () => {
    const session = await signIn();
    const { code, state } = await makeCode(session);
    await call('POST', '/guest/pick', { code, date });
    const after = await call<OwnerState>('DELETE', `/owner/codes/${state.codes[0]?.id}`, undefined, { session });
    expect(after.body.codes).toEqual([]);
    expect(after.body.dates).toHaveLength(1);
    expect((await call('POST', '/guest/pick', { code, date: { ...date, time: '20:00' } })).status).toBe(401);
  });

  it('are never saved or returned in readable form', async () => {
    const { code, state } = await makeCode(await signIn());
    expect(JSON.stringify(file)).not.toContain(code);
    expect(JSON.stringify(state)).not.toContain('hash');
  });

  it('block a visitor after repeated wrong guesses, then recover', async () => {
    const { code } = await makeCode(await signIn());
    const wrong = code === 'AAAAAA' ? 'BBBBBB' : 'AAAAAA';
    for (let i = 0; i < 8; i++) expect((await call('POST', '/guest/check', { code: wrong }, { ip: '9.9.9.9' })).status).toBe(401);
    expect((await call('POST', '/guest/check', { code }, { ip: '9.9.9.9' })).status).toBe(429);
    expect((await call('POST', '/guest/check', { code }, { ip: '8.8.8.8' })).status).toBe(200);
    clock += 3_600_001;
    expect((await call('POST', '/guest/check', { code }, { ip: '9.9.9.9' })).status).toBe(200);
  });

  it('block everyone when guesses come from many places', async () => {
    const wrong = 'ZZZZZZ';
    for (let i = 0; i < 200; i++) await call('POST', '/guest/check', { code: wrong }, { ip: `10.0.0.${i}` });
    expect((await call('POST', '/guest/check', { code: wrong }, { ip: '7.7.7.7' })).status).toBe(429);
    // Code guessing must not lock the owner out.
    expect(await signIn()).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('owner', () => {
  it('needs the right password, and limits wrong ones', async () => {
    for (let i = 0; i < 8; i++) expect((await call('POST', '/owner/login', { password: 'nope' })).status).toBe(401);
    expect((await call('POST', '/owner/login', { password: PASSWORD })).status).toBe(429);
  });

  it('cannot sign in while the password is missing or short', async () => {
    password = '';
    expect((await call('POST', '/owner/login', { password: '' })).status).toBe(503);
    password = 'short';
    expect((await call('POST', '/owner/login', { password: 'short' })).status).toBe(503);
  });

  it('is signed out by logging out, by time, and by a new password', async () => {
    const first = await signIn();
    await call('POST', '/owner/logout', {}, { session: first });
    expect((await call('GET', '/owner/state', undefined, { session: first })).status).toBe(401);
    const second = await signIn();
    password = 'a completely new password';
    expect((await call('GET', '/owner/state', undefined, { session: second })).status).toBe(401);
    password = PASSWORD;
    expect((await call('GET', '/owner/state', undefined, { session: second })).status).toBe(200);
    clock += 31 * 24 * 3_600_000;
    expect((await call('GET', '/owner/state', undefined, { session: second })).status).toBe(401);
  });

  it('can save dates twice without duplicates, and remove them', async () => {
    const session = await signIn();
    const odd = { ...date, id: '1767-Joe’s|5.6,-0.1/x' };
    await call('POST', '/owner/dates', { dates: [odd] }, { session });
    const twice = await call<OwnerState>('POST', '/owner/dates', { dates: [odd] }, { session });
    expect(twice.body.dates).toHaveLength(1);
    const gone = await call<OwnerState>('DELETE', `/owner/dates/${encodeURIComponent(odd.id)}`, undefined, { session });
    expect(gone.body.dates).toEqual([]);
  });
});

describe('checks', () => {
  it('reject bad details', async () => {
    const { code } = await makeCode(await signIn());
    for (const bad of [{ mapsUrl: 'javascript:alert(1)' }, { date: '2027-13-45' }, { time: '25:00' }, { placeName: 'x'.repeat(201) }]) {
      expect((await call('POST', '/guest/pick', { code, date: { ...date, ...bad } })).status).toBe(400);
    }
    expect(file.dates).toEqual([]);
  });

  it('count one IPv6 network as one visitor', () => {
    expect(visitorKey('2001:db8:1:2:aaaa::1')).toBe(visitorKey('2001:db8:1:2:bbbb:1:2:3'));
    expect(visitorKey('1.2.3.4')).toBe('1.2.3.4');
  });
});
