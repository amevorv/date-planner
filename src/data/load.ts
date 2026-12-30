import url from './ghana.json?url';
import type { Database } from '../places';

export async function loadDatabase(): Promise<Database> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Places file returned ${res.status}`);
  return (await res.json()) as Database;
}
