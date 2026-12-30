import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { IDEAS, ideaById, type Idea } from '../src/ideas';
import { distanceKm, findPlaces, inScope, regionsOf, searchScopes, searchTowns, type Database, type Location } from '../src/places';

const db = JSON.parse(readFileSync('src/data/ghana.json', 'utf8')) as Database;

function idea(id: string): Idea {
  const found = ideaById(id);
  if (!found) throw new Error(`No idea ${id}`);
  return found;
}
function town(name: string): Location {
  const [best] = searchTowns(db, name);
  if (!best) throw new Error(`No town ${name}`);
  return best;
}
const names = (id: string, from: string, km: number) =>
  findPlaces(db, idea(id), town(from)).filter((p) => p.exact && inScope(p, { kind: 'near', km })).map((p) => p.name);

describe('data file', () => {
  it('matches the idea list and covers A to Z', () => {
    expect(db.ideas).toEqual(IDEAS.map((i) => i.id));
    expect(new Set(IDEAS.map((i) => i.letter)).size).toBe(26);
  });

  it('has something to show for every idea', () => {
    for (const item of IDEAS) expect(findPlaces(db, item, town('Accra')).length, item.id).toBeGreaterThan(0);
  });

  it('stays inside Ghana, with valid prices and safe links', () => {
    for (const [name, lat, lon, , links, , web] of db.places) {
      expect(lat > 4.5 && lat < 11.3 && lon > -3.4 && lon < 1.4, name).toBe(true);
      expect(web === '' || /^https?:\/\//.test(web), name).toBe(true);
      for (let i = 0; i < links.length; i += 3) expect([0, 1, 2, 3]).toContain(links[i + 1]);
    }
  });

  it('covers all 16 regions', () => {
    expect(new Set(db.towns.map((t) => t[1])).size).toBe(16);
  });
});

describe('finding places', () => {
  it('finds known places around the country', () => {
    expect(names('museum', 'Cape Coast', 5)).toContain('Cape Coast Castle');
    expect(names('zoo', 'Kumasi', 10)).toContain('Kumasi Zoological Gardens');
    expect(names('hiking', 'Madina', 20).join()).toContain('Ayi Mensah to Peduase');
    expect(names('castles', 'Elmina', 5).join()).toMatch(/Elmina|George/);
    expect(names('waterfall', 'Hohoe', 30).join()).toContain('Wli');
    expect(names('dance-class', 'Accra', 15)).toContain('Paloma Hotel');
    expect(names('jazz', 'Accra', 10)).toContain('+233 Jazz Bar and Grill');
    expect(names('xtreme', 'Cape Coast', 40).join()).toContain('Kakum');
  });

  it('leaves out known bad matches', () => {
    const exact = (id: string) => names(id, 'Accra', 1000).join('|');
    expect(exact('castles')).not.toMatch(/palace/i);
    expect(exact('theatre')).not.toMatch(/surgical/i);
    expect(exact('lakeside')).not.toMatch(/korle/i);
    expect(exact('golf')).not.toMatch(/No ?\d/);
  });

  it('sorts nearest first', () => {
    const distances = findPlaces(db, idea('dinner'), town('Tamale')).map((p) => p.distanceKm ?? NaN);
    expect(distances).not.toContain(NaN);
    expect(distances).toEqual([...distances].sort((a, b) => a - b));
  });

  it('measures distance', () => {
    expect(distanceKm(51.5074, -0.1278, 48.8566, 2.3522)).toBeCloseTo(343.5, 0);
  });
});

describe('region and country search', () => {
  it('gives every place one of the 16 regions', () => {
    const regions = new Set(regionsOf(db));
    for (const item of IDEAS) for (const p of findPlaces(db, item, null)) expect(regions, p.name).toContain(p.region);
  });

  it('works without a starting point, in A to Z order', () => {
    const all = findPlaces(db, idea('castles'), null);
    const central = all.filter((p) => inScope(p, { kind: 'region', region: 'Central' }));
    expect(central.map((p) => p.name)).toContain('Cape Coast Castle');
    expect(central.every((p) => p.region === 'Central' && p.distanceKm === null)).toBe(true);
    expect(all.filter((p) => inScope(p, { kind: 'ghana' }))).toHaveLength(all.length);
    expect(all.filter((p) => inScope(p, { kind: 'near', km: 250 }))).toEqual([]);
    expect(all.map((p) => p.name)).toEqual(all.map((p) => p.name).sort((a, b) => a.localeCompare(b)));
  });

  it('finds regions and the country by name', () => {
    expect(searchScopes(db, 'ashanti region')[0]?.scope).toEqual({ kind: 'region', region: 'Ashanti' });
    expect(searchScopes(db, 'Ghana')[0]?.scope).toEqual({ kind: 'ghana' });
    expect(searchScopes(db, 'osu')).toEqual([]);
  });
});

describe('town search', () => {
  it('puts the main city first and ignores case', () => {
    expect(searchTowns(db, 'kumasi')[0]?.label).toBe('Kumasi, Ashanti');
    expect(searchTowns(db, 'OSU')[0]?.label).toBe('Osu, Greater Accra');
  });
  it('handles no match and empty text', () => {
    expect(searchTowns(db, 'zzzz')).toEqual([]);
    expect(searchTowns(db, '  ')).toEqual([]);
  });
});
