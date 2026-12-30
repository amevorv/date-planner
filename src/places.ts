import type { Idea } from './ideas';

/** 0 = free, 1 = low cost, 2 = mid-range, 3 = splurge */
export type Price = 0 | 1 | 2 | 3;

export interface Location {
  label: string;
  lat: number;
  lon: number;
}

type TownRow = [name: string, region: string, lat: number, lon: number, rank: number];
type PlaceRow = [
  name: string, lat: number, lon: number, area: string,
  /** Repeating groups of three: idea index, price, 1 if only a similar match. */
  links: number[],
  free: number, web: string, phone: string, note: string,
];

export interface Database {
  /** Day the map data was published. */
  date: string;
  ideas: string[];
  places: PlaceRow[];
  towns: TownRow[];
}

export interface Place {
  id: string;
  name: string;
  area: string;
  lat: number;
  lon: number;
  region: string;
  /** Null when no starting point is set. */
  distanceKm: number | null;
  price: Price;
  /** True when the place really offers this, false when it is only a similar kind of place. */
  exact: boolean;
  website: string | null;
  phone: string | null;
  note: string | null;
  mapsUrl: string;
}

export function distanceKm(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((bLat - aLat) * rad) / 2) ** 2 +
    Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(((bLon - aLon) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(Math.min(1, h)));
}

/** Where to look: near the starting point, across one region, or everywhere. */
export type Scope = { kind: 'near'; km: number } | { kind: 'region'; region: string } | { kind: 'ghana' };

export const regionsOf = (db: Database): string[] => [...new Set(db.towns.map((town) => town[1]))].sort();

export function inScope(place: Place, scope: Scope): boolean {
  if (scope.kind === 'ghana') return true;
  if (scope.kind === 'region') return place.region === scope.region;
  return place.distanceKm !== null && place.distanceKm <= scope.km;
}

/** Every place in Ghana for an idea: nearest first, or A to Z without a starting point. */
export function findPlaces(db: Database, idea: Idea, from: Location | null): Place[] {
  const index = db.ideas.indexOf(idea.id);
  const found: Place[] = [];
  for (const [name, lat, lon, area, links, , web, phone, note] of db.places) {
    for (let i = 0; i < links.length; i += 3) {
      if (links[i] !== index) continue;
      found.push({
        id: `${name}|${lat}|${lon}`,
        name,
        area,
        // The builder always ends the area with the region.
        region: area.slice(area.lastIndexOf(', ') + 1).trim(),
        lat,
        lon,
        distanceKm: from && distanceKm(from.lat, from.lon, lat, lon),
        price: links[i + 1] as Price,
        exact: links[i + 2] === 0,
        website: web || null,
        phone: phone || null,
        note: note || null,
        mapsUrl: `https://www.google.com/maps/search/?api=1&query=${lat},${lon}`,
      });
      break;
    }
  }
  return found.sort((a, b) => (a.distanceKm ?? 0) - (b.distanceKm ?? 0) || a.name.localeCompare(b.name));
}

const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Regions matching what was typed, plus the whole country for "Ghana". */
export function searchScopes(db: Database, text: string): { label: string; scope: Scope }[] {
  const wanted = plain(text.trim()).replace(/ region$/, '');
  if (wanted.length < 2) return [];
  const regions = regionsOf(db)
    .filter((region) => plain(region).startsWith(wanted))
    .map((region) => ({ label: `All of ${region} Region`, scope: { kind: 'region', region } satisfies Scope }));
  const country = ['ghana', 'all of ghana'].some((name) => name.startsWith(wanted));
  return country ? [{ label: 'All of Ghana', scope: { kind: 'ghana' } }, ...regions] : regions;
}

/** Towns and neighbourhoods matching what was typed, biggest and closest matches first. */
export function searchTowns(db: Database, text: string, limit = 7): Location[] {
  const wanted = plain(text.trim());
  if (!wanted) return [];
  const hits: { score: number; row: TownRow }[] = [];
  for (const row of db.towns) {
    const name = plain(row[0]);
    const at = name.indexOf(wanted);
    if (at === -1) continue;
    const match = name === wanted ? 0 : at === 0 ? 10 : 20;
    hits.push({ score: match + row[4], row });
  }
  return hits
    .sort((a, b) => a.score - b.score || a.row[0].localeCompare(b.row[0]))
    .slice(0, limit)
    .map(({ row }) => ({ label: `${row[0]}, ${row[1]}`, lat: row[2], lon: row[3] }));
}
