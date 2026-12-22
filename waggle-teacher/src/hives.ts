import type { Calibration, Site } from '../../shared/types.ts';
import { buildGrid, distanceOf, toMetres, type Grid } from '../../shared/math.ts';
import type { MapDance } from './sheet.ts';

/** The hive of a dance: by name, or else the nearest one (the example data has no names). */
export function hiveOf(d: MapDance, sites: Site[]): Site | undefined {
  const far = (s: Site) => { const m = toMetres(s, d.lat, d.lon); return Math.hypot(m.east, m.north); };
  return (d.hive ? sites.find(s => s.name === d.hive) : undefined) ?? [...sites].sort((a, b) => far(a) - far(b))[0];
}

/** The dances of one hive in one year. `year` is empty for dances without a year. */
export interface Group { key: string; site: Site; year: string; dances: MapDance[] }
/** In the order of the hives, newest year first. */
export function groupsOf(dances: MapDance[], sites: Site[]): Group[] {
  const groups = new Map<string, Group>();
  for (const d of dances) {
    const site = hiveOf(d, sites);
    if (!site) continue;
    const year = d.year, key = `${site.name} ${year}`;
    if (!groups.has(key)) groups.set(key, { key, site, year, dances: [] });
    groups.get(key)!.dances.push(d);
  }
  return [...groups.values()].sort((a, b) => sites.indexOf(a.site) - sites.indexOf(b.site) || b.year.localeCompare(a.year));
}

/** How far around a hive to show, in metres: enough for nine in ten of its dances. */
export function rangeOf(dances: MapDance[], c: Calibration, extentM: number): number {
  const d = dances.map(x => distanceOf(x.duration, c)).sort((a, b) => a - b);
  return d.length ? Math.min(extentM, Math.max(1000, 1.3 * d[Math.floor((d.length - 1) * 0.9)])) : 2500;
}

type Part = Pick<Group, 'site' | 'dances'>;
/** Hives whose maps would overlap, drawn as one grid so that their dances combine correctly. The grid is in metres from `origin`. */
export interface Region { origin: Site; grid: Grid }

export function regionsOf(groups: Part[], c: Calibration, extentM: number, cell: number): Region[] {
  const touch = (a: Part, b: Part) => { const m = toMetres(a.site, b.site.lat, b.site.lon); return Math.abs(m.east) < 2 * extentM && Math.abs(m.north) < 2 * extentM; };
  let sets: Part[][] = [];
  for (const g of groups.filter(x => x.dances.length)) {
    const joined = sets.filter(s => s.some(x => touch(x, g)));
    sets = [...sets.filter(s => !joined.includes(s)), [...joined.flat(), g]];
  }
  return sets.map(set => {
    const origin = set[0].site, place = (s: Site) => toMetres(origin, s.lat, s.lon);
    const dances = set.flatMap(g => g.dances.map(d => ({ duration: d.duration, heading: d.heading, ...place(g.site) })));
    return { origin, grid: buildGrid(dances, c, extentM, cell, set.map(g => place(g.site))) };
  });
}

/**
 * The selection after a click on `id`, like in a file list: a click selects one row (or none, if it was the only one),
 * Ctrl or ⌘ adds or removes a row, and Shift selects from the last clicked row (`anchor`) to this one.
 */
export function select(picked: ReadonlySet<string>, id: string, order: string[], anchor: string | null, k: { add: boolean; range: boolean }): Set<string> {
  const from = anchor === null ? -1 : order.indexOf(anchor), to = order.indexOf(id);
  if (k.range && from >= 0 && to >= 0) return new Set([...(k.add ? picked : []), ...order.slice(Math.min(from, to), Math.max(from, to) + 1)]);
  if (k.add) { const s = new Set(picked); if (!s.delete(id)) s.add(id); return s; }
  return picked.size === 1 && picked.has(id) ? new Set() : new Set([id]);
}
