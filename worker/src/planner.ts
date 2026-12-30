/** The rules for codes and dates. Knows nothing about Cloudflare or GitHub, so it can be tested alone. */

export interface SharedDate {
  id: string;
  ideaName: string;
  placeName: string;
  address: string | null;
  mapsUrl: string;
  date: string;
  time: string;
  /** Null when the owner saved it, otherwise the name on the code that sent it. */
  from: string | null;
}

interface StoredCode {
  id: string;
  label: string;
  hash: string;
  createdAt: string;
}

export interface DataFile {
  codes: StoredCode[];
  dates: SharedDate[];
}

export interface OwnerState {
  codes: Omit<StoredCode, 'hash'>[];
  dates: SharedDate[];
}

export interface Deps {
  masterPassword: string;
  /** Loads the file, lets `change` edit it, and saves it when `change` returns true. */
  withFile(change: (file: DataFile) => boolean): Promise<DataFile>;
  get<T>(key: string): Promise<T | undefined>;
  put<T>(key: string, value: T): Promise<void>;
  now(): number;
}

class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

// No I, L or O, which are easy to misread.
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ';
const CODE = new RegExp(`^[${LETTERS}]{6}$`);
const HOUR = 3_600_000;
const SESSION_MS = 30 * 24 * HOUR;
const MAX_CODES = 20;
const MAX_DATES = 500;
const MIN_PASSWORD = 14;
/** Wrong tries allowed per hour, for one visitor and for everyone together. */
const TRIES_EACH = 8;
const TRIES_ALL = 200;

type Tries = Record<string, [count: number, resetAt: number]>;
type Sessions = Record<string, { expires: number; password: string }>;

const hex = (bytes: ArrayBuffer | Uint8Array) =>
  [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
const randomHex = (length: number) => hex(crypto.getRandomValues(new Uint8Array(length)));

export function newCode(): string {
  let code = '';
  while (code.length < 6) {
    for (const byte of crypto.getRandomValues(new Uint8Array(12))) {
      // Skip the uneven top of the range so every letter is equally likely.
      if (byte < 256 - (256 % LETTERS.length) && code.length < 6) code += LETTERS[byte % LETTERS.length];
    }
  }
  return code;
}

function text(value: unknown, name: string, max: number): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw new HttpError(400, `Check the ${name}.`);
  return value.trim();
}

function readDate(value: unknown): Omit<SharedDate, 'id' | 'from'> & { id: string } {
  if (typeof value !== 'object' || value === null) throw new HttpError(400, 'That date is missing details.');
  const input = value as Record<string, unknown>;
  const date = text(input.date, 'day', 10);
  const time = text(input.time, 'time', 5);
  const mapsUrl = text(input.mapsUrl, 'map link', 500);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) throw new HttpError(400, 'Check the day.');
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new HttpError(400, 'Check the time.');
  if (!mapsUrl.startsWith('https://www.google.com/maps/')) throw new HttpError(400, 'Check the map link.');
  return {
    id: text(input.id, 'date', 300),
    ideaName: text(input.ideaName, 'idea', 100),
    placeName: text(input.placeName, 'place', 200),
    address: typeof input.address === 'string' && input.address ? input.address.slice(0, 300) : null,
    mapsUrl,
    date,
    time,
  };
}

/** One home connection can own a huge block of IPv6 addresses, so count the block as one visitor. */
export function visitorKey(ip: string): string {
  if (!ip.includes(':')) return ip;
  const [head = '', tail] = ip.split('::');
  const start = head.split(':').filter(Boolean);
  const end = tail === undefined ? [] : tail.split(':').filter(Boolean);
  const full = [...start, ...Array<string>(Math.max(0, 8 - start.length - end.length)).fill('0'), ...end];
  return full.slice(0, 4).join(':');
}

const ownerView = (file: DataFile): OwnerState => ({
  codes: file.codes.map(({ id, label, createdAt }) => ({ id, label, createdAt })),
  dates: file.dates,
});

export class Planner {
  constructor(private readonly deps: Deps) {}

  async handle(request: Request): Promise<Response> {
    try {
      return Response.json(await this.route(request));
    } catch (error) {
      if (error instanceof HttpError) return Response.json({ error: error.message }, { status: error.status });
      console.error(error);
      return Response.json({ error: 'Something went wrong on our side. Try again in a minute.' }, { status: 502 });
    }
  }

  private async route(request: Request): Promise<unknown> {
    const path = new URL(request.url).pathname;
    const visitor = visitorKey(request.headers.get('cf-connecting-ip') ?? 'unknown');
    const action = `${request.method} ${path}`;

    if (action === 'POST /guest/check') {
      const body = await this.body(request);
      await this.checkCode(body.code, visitor);
      return { ok: true };
    }
    if (action === 'POST /guest/pick') {
      const body = await this.body(request);
      const picked = readDate(body.date);
      const code = await this.checkCode(body.code, visitor);
      await this.deps.withFile((file) => {
        // The code may have been cancelled a moment ago.
        if (!file.codes.some((item) => item.id === code.id)) throw new HttpError(401, 'This code doesn’t work. Ask for a new one.');
        const same = file.dates.some((d) => d.from === code.label && d.mapsUrl === picked.mapsUrl && d.date === picked.date && d.time === picked.time);
        if (same) return false;
        if (file.dates.length >= MAX_DATES) throw new HttpError(409, 'The list of dates is full.');
        file.dates.push({ ...picked, id: crypto.randomUUID(), from: code.label });
        return true;
      });
      return { ok: true };
    }
    if (action === 'POST /owner/login') {
      const body = await this.body(request);
      return { session: await this.login(body.password, visitor) };
    }

    if (!path.startsWith('/owner/')) throw new HttpError(404, 'Not found.');
    const session = await this.requireOwner(request);

    if (action === 'POST /owner/logout') {
      const sessions = (await this.deps.get<Sessions>('sessions')) ?? {};
      delete sessions[session];
      await this.deps.put('sessions', sessions);
      return { ok: true };
    }
    if (action === 'GET /owner/state') return ownerView(await this.deps.withFile(() => false));
    if (action === 'POST /owner/codes') {
      const body = await this.body(request);
      const label = text(body.label, 'name', 40);
      const code = newCode();
      const hash = await this.hash(`code:${code}`);
      const file = await this.deps.withFile((current) => {
        if (current.codes.length >= MAX_CODES) throw new HttpError(409, 'Cancel an old code first.');
        current.codes.push({ id: crypto.randomUUID(), label, hash, createdAt: new Date(this.deps.now()).toISOString() });
        return true;
      });
      return { code, state: ownerView(file) };
    }
    if (action === 'POST /owner/dates') {
      const body = await this.body(request);
      if (!Array.isArray(body.dates) || body.dates.length > 100) throw new HttpError(400, 'Too many dates at once.');
      const incoming = body.dates.map(readDate);
      return ownerView(await this.deps.withFile((file) => {
        const known = new Set(file.dates.map((date) => date.id));
        const added = incoming.filter((date) => !known.has(date.id));
        if (file.dates.length + added.length > MAX_DATES) throw new HttpError(409, 'The list of dates is full.');
        file.dates.push(...added.map((date) => ({ ...date, from: null })));
        return added.length > 0;
      }));
    }
    const item = /^DELETE \/owner\/(codes|dates)\/(.+)$/.exec(action);
    if (item?.[2]) {
      const list = item[1];
      const id = decodeURIComponent(item[2]);
      return ownerView(await this.deps.withFile((file) => {
        const before = file.codes.length + file.dates.length;
        if (list === 'codes') file.codes = file.codes.filter((code) => code.id !== id);
        else file.dates = file.dates.filter((date) => date.id !== id);
        return file.codes.length + file.dates.length !== before;
      }));
    }
    throw new HttpError(404, 'Not found.');
  }

  private async body(request: Request): Promise<Record<string, unknown>> {
    const raw = await request.text();
    if (raw.length > 100_000) throw new HttpError(413, 'That’s too much at once.');
    try {
      const value: unknown = JSON.parse(raw);
      if (typeof value === 'object' && value !== null) return value as Record<string, unknown>;
    } catch {
      // Falls through to the error below.
    }
    throw new HttpError(400, 'That request wasn’t readable.');
  }

  /** Keyed with a secret that never leaves the service, so the saved file can't be used to work out codes. */
  private async hash(value: string): Promise<string> {
    let secret = await this.deps.get<string>('secret');
    if (!secret) {
      secret = randomHex(32);
      await this.deps.put('secret', secret);
    }
    const bytes = new TextEncoder();
    const key = await crypto.subtle.importKey('raw', bytes.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    return hex(await crypto.subtle.sign('HMAC', key, bytes.encode(value)));
  }

  private async checkCode(value: unknown, visitor: string): Promise<StoredCode> {
    const code = typeof value === 'string' ? value.trim().toUpperCase() : '';
    if (!CODE.test(code)) throw new HttpError(400, 'Codes are six letters. They never use I, L or O.');
    await this.allowTry('code', visitor);
    const hash = await this.hash(`code:${code}`);
    const file = await this.deps.withFile(() => false);
    const found = file.codes.find((item) => item.hash === hash);
    if (!found) {
      await this.countWrong('code', visitor);
      throw new HttpError(401, 'This code doesn’t work. Ask for a new one.');
    }
    return found;
  }

  private async login(value: unknown, visitor: string): Promise<string> {
    const master = this.deps.masterPassword;
    if (master.length < MIN_PASSWORD) throw new HttpError(503, 'The master password isn’t set up yet.');
    await this.allowTry('password', visitor);
    const expected = await this.hash(`password:${master}`);
    // Comparing keyed hashes gives nothing away through timing.
    if (typeof value !== 'string' || (await this.hash(`password:${value}`)) !== expected) {
      await this.countWrong('password', visitor);
      throw new HttpError(401, 'That password isn’t right.');
    }
    const session = randomHex(32);
    const now = this.deps.now();
    const sessions = Object.fromEntries(
      Object.entries((await this.deps.get<Sessions>('sessions')) ?? {}).filter(([, item]) => item.expires > now).slice(-9),
    );
    sessions[await this.hash(`session:${session}`)] = { expires: now + SESSION_MS, password: expected };
    await this.deps.put('sessions', sessions);
    return session;
  }

  private async requireOwner(request: Request): Promise<string> {
    const token = /^Bearer ([0-9a-f]{64})$/.exec(request.headers.get('authorization') ?? '')?.[1];
    if (token) {
      const key = await this.hash(`session:${token}`);
      const session = ((await this.deps.get<Sessions>('sessions')) ?? {})[key];
      // Changing the master password signs every device out.
      if (session && session.expires > this.deps.now() && session.password === (await this.hash(`password:${this.deps.masterPassword}`))) return key;
    }
    throw new HttpError(401, 'Sign in again.');
  }

  private async allowTry(kind: string, visitor: string): Promise<void> {
    const tries = (await this.deps.get<Tries>('tries')) ?? {};
    const count = (key: string) => {
      const entry = tries[key];
      return entry && entry[1] > this.deps.now() ? entry[0] : 0;
    };
    if (count(`${kind}|${visitor}`) >= TRIES_EACH || count(`${kind}|*`) >= TRIES_ALL) {
      throw new HttpError(429, 'Too many wrong tries. Wait an hour, then try again.');
    }
  }

  private async countWrong(kind: string, visitor: string): Promise<void> {
    const now = this.deps.now();
    const tries: Tries = Object.fromEntries(
      Object.entries((await this.deps.get<Tries>('tries')) ?? {}).filter(([, [, resetAt]]) => resetAt > now),
    );
    for (const key of [`${kind}|${visitor}`, `${kind}|*`]) {
      const entry = tries[key];
      tries[key] = entry ? [entry[0] + 1, entry[1]] : [1, now + HOUR];
    }
    await this.deps.put('tries', tries);
  }
}
