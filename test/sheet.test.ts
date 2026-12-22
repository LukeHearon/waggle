import test from 'node:test';
import assert from 'node:assert/strict';
import { readRows, sheetIdOf } from '../waggle-teacher/src/sheet.ts';
import { markRows, toTsv } from '../waggle-student/src/results.ts';
import { holdRate } from '../waggle-student/src/scrub.ts';
import readExcel from 'read-excel-file/node';
import { MARK_COLUMNS, VIDEO_COLUMNS } from '../shared/columns.ts';

const HIVES = [['hive', 'lat', 'lon', 'notes'], ['The Shoe', '40.0017', '-83.0197', ''], ['', '', '', '']];
const run = (t: number, len: number) => ({ id: 'r', start: { x: 0, y: 20, t }, end: { x: 10, y: 10, t: t + len } });
/** What a student copies, as cells. */
const paste = (file: string, runs: ReturnType<typeof run>[][], tilt = 0) => toTsv(markRows(file, runs.map((r, i) => ({ id: String(i), runs: r })), tilt)).split('\n').map(r => r.split('\t'));
const video = (file: string, hive: string, azimuth: string, year = '2024') => [file, 'Doe, J', 'Lab 1:50', hive, year, azimuth];
const read = (videos: string[][], marks: string[][]) => readRows([[...VIDEO_COLUMNS], ...videos], [[...MARK_COLUMNS, 'exclude'], ...marks], HIVES);

test('each run is copied as two rows that fit the columns; empty dancers are skipped', () => {
  const p = paste('=my\tvideo.mov', [[run(1, 1), run(4, 1.5)], [], [run(9, 1)]], 5);
  assert.equal(p.length, 6); assert.ok(p.every(r => r.length === MARK_COLUMNS.length));
  assert.deepEqual(p[0], ['my video.mov', '1', '1', '0.0', '20.0', '1.0000', '5.00']);
  assert.deepEqual(p[3], ['my video.mov', '1', '2', '10.0', '10.0', '5.5000', '5.00']); assert.equal(p[5][1], '3');
});
test('marks and videos are joined by file; duration and heading are worked out', () => {
  const d = read([video('A.MP4', 'the shoe', '200')], paste('a.mp4', [[run(1, 1), run(4, 1.5)]], 5));
  assert.deepEqual(d.problems, []); assert.equal(d.dances.length, 1);
  const { heading, ...rest } = d.dances[0];
  assert.ok(Math.abs(heading - 240) < 1e-6);   // 45 on the comb - tilt 5 + azimuth 200
  assert.deepEqual(rest, { id: 'a.mp4|1', file: 'a.mp4', dancer: '1', lat: 40.0017, lon: -83.0197, hive: 'The Shoe', section: 'Lab 1:50', year: '2024', duration: 1.25 });
  assert.ok(!JSON.stringify(d).includes('Doe'));
});
test('excluded runs do not count; the same rows pasted twice do no harm; the order of rows does not matter', () => {
  const p = paste('a.mp4', [[run(1, 1), run(4, 2)], [run(8, 1)]]), v = [video('a.mp4', 'The Shoe', '200')];
  const d = read(v, [...p.map((r, i) => i === 2 || i > 3 ? [...r, 'x'] : r)]);
  assert.equal(d.hidden, 2); assert.deepEqual(d.dances.map(x => x.duration), [1]); assert.deepEqual(d.problems, []);
  const twice = read(v, [...p, ...p].reverse());
  assert.deepEqual(twice.problems, []); assert.deepEqual(twice.dances.map(x => x.duration).sort(), [1, 1.5]);
});
test('what cannot be used is explained once', () => {
  const p = paste('a.mp4', [[run(1, 1)], [run(3, 1)]]);
  const why = (v: string[][], m: string[][]) => { const d = read(v, m); return [d.dances.length, ...d.problems.map(x => `${x.where}: ${x.text}`)]; };
  assert.deepEqual(why([video('a.mp4', 'The Shoe', '')], p), [0, 'Videos, row 2: no azimuth']);
  assert.deepEqual(why([video('a.mp4', 'Elsewhere', '400')], p), [0, 'Videos, row 2: the azimuth is not from 0 to 360; the hive “Elsewhere” is not on the Hives tab']);
  assert.deepEqual(why([video('b.mp4', 'The Shoe', '1')], p), [0, 'Marks, row 2: the file “a.mp4” is not on the Videos tab']);
  assert.match(String(why([video('a.mp4', 'The Shoe', '1'), video('a.mp4', 'The Shoe', '2')], p)[1]), /Videos, row 2: .*also in row 3/);
  assert.deepEqual(why([video('a.mp4', 'The Shoe', '1')], p.map(r => ['', ...r.slice(0, 6)])), [0, 'Marks, row 2 to 5: the values are not in the right columns; paste again, starting in the “file” column']);
  assert.deepEqual(why([video('a.mp4', 'The Shoe', '1')], p.slice(1)), [1, 'a.mp4, dancer 1: run 1 needs a start and an end']);
  assert.match(String(why([video('a.mp4', 'The Shoe', '1')], [...p, ...paste('a.mp4', [[run(1.5, 1)]])])[1]), /dancer 1: run 1 has 4 different marks/);
  assert.deepEqual(why([], [['', '', '', '', '', '', '']]), [0]);
});
test('a missing column is named', () => assert.throws(() => readRows([['a']], [['b']], HIVES), /Videos tab has no column “file”/));
test('a hold waits, then speeds up gently', () => {
  assert.equal(holdRate(0.2), 0); assert.ok(holdRate(0.31) >= 8 && holdRate(0.31) < 9); assert.equal(holdRate(1.3), 16); assert.equal(holdRate(10), 24);
});
test('sheet links', () => {
  const id = '1AbC_dEf-1234567890abcdefghijKLMN';
  for (const t of [id, `https://docs.google.com/spreadsheets/d/${id}/edit?gid=0#gid=0`, ` https://docs.google.com/spreadsheets/u/1/d/${id}/edit `]) assert.equal(sheetIdOf(t), id);
  for (const t of ['', 'hello', 'https://docs.google.com/document/d/' + id, 'https://docs.google.com/spreadsheets/d/e/2PACX-1vQabcdefghijklmnopqrstuv/pubhtml']) assert.equal(sheetIdOf(t), null);
});
test('the template has the right columns, and its example stays off the map', async () => {
  const tabs = await readExcel(new URL('../waggle-teacher/public/class-sheet-template.xlsx', import.meta.url).pathname);
  assert.deepEqual(tabs.map(t => t.sheet), ['Videos', 'Marks', 'Hives']);
  assert.deepEqual(tabs[0].data[0], [...VIDEO_COLUMNS]); assert.deepEqual(tabs[1].data[0], [...MARK_COLUMNS, 'exclude']);
  const cells = tabs.map(t => t.data.map(r => r.map(c => c === null ? '' : String(c)))), out = readRows(cells[0], cells[1], cells[2]);
  assert.deepEqual([out.dances.length, out.problems.length, out.hidden, out.sites.length], [0, 0, 2, 1]);
  const on = readRows(cells[0], cells[1].map((r, i) => i ? r.slice(0, 7) : r), cells[2]);   // it is a valid dance
  assert.deepEqual([on.dances.length, on.problems.length], [1, 0]);
});
