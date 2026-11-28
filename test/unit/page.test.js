// The built page follows the Artifact rules: one fragment with its own title,
// fonts from Google only, no external scripts, a safe inline script, and the
// Validation results inside.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const html = await readFile(join(root, 'dist/index.html'), 'utf8');
const results = JSON.parse(await readFile(join(root, 'dist/validation.json'), 'utf8'));

test('the page is a fragment with a short title in its first 8 KB', () => {
  assert.ok(!/<!doctype|<(html|head|body)[\s>]/i.test(html), 'no document skeleton');
  const m = html.slice(0, 8192).match(/<title>([^<]+)<\/title>/);
  assert.ok(m, 'title present');
  assert.ok(m[1].split(/\s+/).length <= 4, 'title is a name');
  assert.ok(html.includes('name="claude:viewport-fit-sides"'), 'side gutter promise');
});

test('only Google Fonts is loaded from outside', () => {
  const urls = [...html.matchAll(/(?:src|href)="(https?:[^"]+)"/g)].map((m) => m[1]);
  for (const u of urls) assert.ok(/^https:\/\/fonts\.(googleapis|gstatic)\.com(\/|$)/.test(u), u);
  assert.ok(!/<script[^>]+src=/i.test(html), 'no external scripts');
});

test('the inline script cannot close itself early', () => {
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length, 1);
  assert.ok(!scripts[0][1].includes('<!--'));
});

test('the page stays small', () => {
  assert.ok(html.length < 1024 * 1024, `${html.length} bytes`);
});

test('every Validation check passed when the page was built', () => {
  assert.ok(results.total >= 25, `${results.total} checks`);
  const failed = results.checks.filter((c) => !c.pass).map((c) => `${c.id}=${c.value}`);
  assert.deepEqual(failed, []);
  assert.ok(html.includes(JSON.stringify(results.checks[0].name).slice(1, -1)), 'results embedded in the page');
});
