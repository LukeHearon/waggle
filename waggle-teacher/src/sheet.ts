import type { Mark, Run, Site } from '../../shared/types.ts';
import { MARK_COLUMNS } from '../../shared/columns.ts';
import { danceStats, headingOf } from '../../shared/math.ts';

/** One dance as shown on the map: all runs of one dancer in one video. */
export interface MapDance {
  id: string; lat: number; lon: number; section: string; year: string; duration: number; heading: number;
  /** Name on the Hives tab. */
  hive?: string;
  file?: string; dancer?: string;
}
export interface Problem { where: string; text: string }
export interface SheetData { dances: MapDance[]; sites: Site[]; problems: Problem[]; /** Runs taken off the map. */ hidden: number }

const number = (s: string) => { const t = s.trim().replace(/\s*(°|s|deg(rees)?)$/i, ''); return t === '' ? NaN : Number(t); };

function table(cells: string[][], tab: string, need: readonly string[]) {
  const [head = [], ...rows] = cells;
  const at = head.map(h => h.trim());
  const missing = need.filter(n => !at.includes(n));
  if (missing.length) throw new Error(`The ${tab} tab has no column ${missing.map(m => `“${m}”`).join(', ')}.`);
  return rows.map((r, i) => ({ row: i + 2, get: (k: string) => (r[at.indexOf(k)] ?? '').trim() }));
}

/** Turns the three tabs into dances for the map, and says what cannot be used and why. */
export function readRows(videos: string[][], marks: string[][], hives: string[][]): SheetData {
  const sites = table(hives, 'Hives', ['hive', 'lat', 'lon'])
    .map(r => ({ name: r.get('hive'), lat: number(r.get('lat')), lon: number(r.get('lon')) }))
    .filter(s => s.name && Math.abs(s.lat) <= 90 && Math.abs(s.lon) <= 180);
  const out: SheetData = { dances: [], sites, problems: [], hidden: 0 };
  const problem = (where: string, text: string) => { out.problems.push({ where, text }); };

  const info = new Map<string, ReturnType<typeof table>[number][]>();
  for (const v of table(videos, 'Videos', ['file', 'hive', 'azimuth'])) {
    const k = v.get('file').toLowerCase();
    if (k) info.set(k, [...info.get(k) ?? [], v]);
  }

  // file > dancer > run > its clicks
  interface Click extends Mark { tilt: number; off: boolean }
  const files = new Map<string, { file: string; row: number; dancers: Map<string, Map<string, Click[]>> }>();
  const shifted: number[] = [];
  for (const { row, get } of table(marks, 'Marks', MARK_COLUMNS)) {
    if (!MARK_COLUMNS.some(c => get(c))) continue;
    const file = get('file'), dancer = get('dancer'), run = get('run'), off = !!get('exclude');
    const c: Click = { x: number(get('x')), y: number(get('y')), t: number(get('time')), tilt: get('tilt') ? number(get('tilt')) : 0, off };
    // A paste that starts in the wrong column can still look like numbers, but not for all of these.
    if (!file || !(number(dancer) >= 1) || !(number(run) >= 1) || ![c.x, c.y, c.t, c.tilt].every(Number.isFinite)) { if (!off) shifted.push(row); continue; }
    const k = file.toLowerCase();
    if (!files.has(k)) files.set(k, { file, row, dancers: new Map() });
    const dancers = files.get(k)!.dancers;
    if (!dancers.has(dancer)) dancers.set(dancer, new Map());
    const runs = dancers.get(dancer)!, clicks = runs.get(run) ?? [];
    const same = clicks.find(o => o.x === c.x && o.y === c.y && o.t === c.t);   // the same rows pasted twice do no harm
    if (same) same.off ||= off; else clicks.push(c);
    runs.set(run, clicks);
  }
  // Rows in a line have one cause, so they are one problem.
  for (let i = 0; i < shifted.length;) {
    let j = i;
    while (shifted[j + 1] === shifted[j] + 1) j++;
    problem(`Marks, row ${shifted[i]}${j > i ? ` to ${shifted[j]}` : ''}`, 'the values are not in the right columns; paste again, starting in the “file” column');
    i = j + 1;
  }

  for (const [k, { file, row, dancers }] of files) {
    const good: { dancer: string; runs: Run[]; tilt: number }[] = [];
    for (const [dancer, all] of dancers) {
      const runs: Run[] = [], bad: string[] = [];
      let tilt = 0;
      for (const [id, clicks] of all) {
        if (clicks.some(c => c.off)) { out.hidden++; continue; }
        const [start, end] = clicks.sort((a, b) => a.t - b.t);
        if (clicks.length === 2 && end.t > start.t && start.tilt === end.tilt) { runs.push({ id, start, end }); tilt = start.tilt; }
        else bad.push(clicks.length > 2 ? `run ${id} has ${clicks.length} different marks; two people may have used the same file name` : `run ${id} needs a start and an end`);
      }
      if (bad.length) problem(`${file}, dancer ${dancer}`, bad.join('; '));
      else if (runs.length) good.push({ dancer, runs, tilt });
    }
    if (!good.length) continue;
    const rows = info.get(k) ?? [], v = rows[0];
    if (!v) { problem(`Marks, row ${row}`, `the file “${file}” is not on the Videos tab`); continue; }
    const azimuth = number(v.get('azimuth')), site = sites.find(s => s.name.toLowerCase() === v.get('hive').toLowerCase());
    const wrong = [
      rows.length > 1 && `the file “${file}” is also in row ${rows.slice(1).map(r => r.row).join(', ')}`,
      !v.get('azimuth') ? 'no azimuth' : !(azimuth >= 0 && azimuth <= 360) && 'the azimuth is not from 0 to 360',
      !v.get('hive') ? 'no hive' : !site && `the hive “${v.get('hive')}” is not on the Hives tab`,
    ].filter((x): x is string => !!x);
    if (wrong.length || !site) { problem(`Videos, row ${v.row}`, wrong.join('; ')); continue; }
    const y = number(v.get('year')), year = y > 0 ? String(y < 100 ? 2000 + y : y) : '';
    for (const { dancer, runs, tilt } of good) {
      const s = danceStats(runs, tilt)!;
      out.dances.push({ id: `${k}|${dancer}`, file, dancer, lat: site.lat, lon: site.lon, hive: site.name, section: v.get('section'), year, duration: s.mean, heading: headingOf(s.angle, azimuth) });
    }
  }
  return out;
}

/** Accepts the address of a Google Sheet, or only its ID. */
export function sheetIdOf(text: string): string | null {
  const t = text.trim();
  return /\/spreadsheets\/(?:u\/\d+\/)?d\/(?!e\/)([\w-]{20,})/.exec(t)?.[1] ?? (/^[\w-]{20,}$/.test(t) ? t : null);
}

/** Reads the sheet through its link. This works only if “Anyone with the link” may view it. */
export async function loadSheet(id: string): Promise<SheetData> {
  // As an Excel file, because that holds all tabs at once, and the CSV addresses leave out cells or need the number of each tab.
  const r = await fetch(`https://docs.google.com/spreadsheets/d/${id}/export?format=xlsx`, { cache: 'no-store', credentials: 'omit' });
  // A private sheet answers with an error or with a sign-in page.
  if (!r.ok || !r.headers.get('content-type')?.includes('spreadsheetml')) throw new TypeError('not readable');
  return readExcel(await r.blob(), 'sheet');
}

/** Reads an Excel file that was made from the template, or downloaded from Google Sheets. */
export const loadExcel = (file: File) => readExcel(file, 'file');

async function readExcel(data: Blob, what: 'sheet' | 'file'): Promise<SheetData> {
  const { default: read } = await import('read-excel-file/browser');
  const tabs = await read(data).catch(() => { throw new Error(what === 'file' ? 'This file could not be read. It must be an Excel file that ends in .xlsx.' : 'The class sheet could not be read.'); });
  const tab = (name: string) => {
    const t = tabs.find(x => x.sheet.trim() === name);
    if (!t) throw new Error(`The ${what} has no tab named “${name}”.`);
    return t.data.map(r => r.map(c => (c === null ? '' : String(c))));
  };
  return readRows(tab('Videos'), tab('Marks'), tab('Hives'));
}
