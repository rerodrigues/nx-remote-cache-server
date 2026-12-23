#!/usr/bin/env node
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseArgs, updateReleases } from './backfill-release-notes.mjs';

const WITH_SECTIONS = '## Fixes\n\n* fix: x by @a in https://example.com\n';
const EMPTY = 'Version bump only. No user-facing changes.\n';

function run(overrides) {
  const logs = [];
  const edits = [];
  const summary = updateReleases({
    tags: ['a@1.0.0', 'b@1.0.0'],
    build: () => WITH_SECTIONS,
    edit: (tag, notes) => edits.push([tag, notes]),
    apply: false,
    show: false,
    log: (line) => logs.push(line),
    ...overrides,
  });
  return { summary, logs, edits };
}

test('parseArgs defaults to a dry run', () => {
  assert.deepEqual(parseArgs([]), { apply: false, show: false, only: null });
});

test('parseArgs reads the flags', () => {
  assert.deepEqual(parseArgs(['--apply', '--show', '--only', 'a@1.0.0']), {
    apply: true,
    show: true,
    only: 'a@1.0.0',
  });
});

test('parseArgs rejects unknown arguments and a missing tag', () => {
  assert.throws(() => parseArgs(['--nope']), /Unknown argument/);
  assert.throws(() => parseArgs(['--only']), /needs a tag/);
});

test('updateReleases edits nothing in a dry run', () => {
  const { summary, logs, edits } = run({});
  assert.deepEqual(summary, { updated: 2, failed: 0 });
  assert.deepEqual(edits, []);
  assert.deepEqual(logs, ['would update a@1.0.0', 'would update b@1.0.0']);
});

test('updateReleases edits every release with --apply', () => {
  const { summary, logs, edits } = run({ apply: true });
  assert.equal(summary.updated, 2);
  assert.deepEqual(edits, [
    ['a@1.0.0', WITH_SECTIONS],
    ['b@1.0.0', WITH_SECTIONS],
  ]);
  assert.deepEqual(logs, ['updated a@1.0.0', 'updated b@1.0.0']);
});

test('updateReleases prints the notes with --show', () => {
  const { logs } = run({ tags: ['a@1.0.0'], show: true });
  assert.deepEqual(logs, [`\n${WITH_SECTIONS}`, 'would update a@1.0.0']);
});

test('updateReleases also rewrites releases without user-facing changes', () => {
  const { summary, edits } = run({ apply: true, build: () => EMPTY, tags: ['a@1.0.0'] });
  assert.deepEqual(summary, { updated: 1, failed: 0 });
  assert.deepEqual(edits, [['a@1.0.0', EMPTY]]);
});

test('updateReleases counts failures and keeps going', () => {
  const build = (tag) => {
    if (tag === 'a@1.0.0') {
      throw new Error('No package named a');
    }
    return WITH_SECTIONS;
  };
  const { summary, logs } = run({ build });
  assert.deepEqual(summary, { updated: 1, failed: 1 });
  assert.equal(logs[0], 'failed a@1.0.0: No package named a');
});

test('updateReleases counts a failed edit as a failure', () => {
  const edit = () => {
    throw new Error('HTTP 403');
  };
  const { summary, logs } = run({ apply: true, edit, tags: ['a@1.0.0'] });
  assert.deepEqual(summary, { updated: 0, failed: 1 });
  assert.equal(logs[0], 'failed a@1.0.0: HTTP 403');
});
