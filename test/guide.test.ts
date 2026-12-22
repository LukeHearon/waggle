import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import type { Page } from '../shared/Help.tsx';
import { GUIDE } from '../waggle-student/src/guide.ts';
import { makeGuide } from '../waggle-teacher/src/guide.ts';

const root = new URL('..', import.meta.url);
const teacher = makeGuide(JSON.parse(readFileSync(new URL('waggle-teacher/public/config.json', root), 'utf8')));

for (const [app, guide] of [['waggle-student', GUIDE], ['waggle-teacher', teacher]] as [string, Page[]][]) {
  test(`${app}: every link in the guide leads somewhere`, () => {
    const dir = new URL(`${app}/src/`, root);
    const code = readdirSync(dir).filter(f => f.endsWith('.tsx')).map(f => readFileSync(new URL(f, dir), 'utf8')).join('\n');
    const pages = guide.map(p => p.id);
    assert.equal(new Set(pages).size, pages.length);
    // Also the pages that the app itself opens.
    for (const [, id] of code.matchAll(/setHelpPage\('(\w+)'\)/g)) assert.ok(pages.includes(id), `page ${id}`);
    for (const [, to] of (JSON.stringify(guide) + code).matchAll(/\[[^\]\n]+\]\(([!@\w]+)\)/g)) {
      if (to.startsWith('!')) { assert.match(code, new RegExp(`(?:links|LINKS) = \\{.*\\b${to.slice(1)}:`), `link ${to}`); continue; }
      const [target, page] = to.split('@');
      if (target) assert.ok(code.includes(`data-help="${target}"`), `control ${target}`);
      if (page) assert.ok(pages.includes(page), `page ${page}`);
    }
  });
}
