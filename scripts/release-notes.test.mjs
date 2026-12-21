#!/usr/bin/env node
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  buildNotes,
  classify,
  createEnricher,
  findPackageDir,
  loginFromEmail,
  main,
  offlineEnricher,
  packageFromTag,
  parseCommit,
  previousTag,
  readCommits,
  renderNotes,
} from './release-notes.mjs';

const repoUrl = 'https://github.com/o/r';
const tag = '@scope/pkg@1.1.0';
const previous = '@scope/pkg@1.0.0';
const BOT_EMAIL = '49699333+dependabot[bot]@users.noreply.github.com';

const commit = (hash, message, author = 'Renato Rodrigues', email = 'renato@example.com') => ({
  hash: hash.padEnd(40, '0'),
  author,
  email,
  message,
});
const bucket = (message, author) => classify(parseCommit(commit('a1', message, author)));
const render = (commits, previousTagName = previous, enrich) =>
  renderNotes({ commits, repoUrl, tag, previousTag: previousTagName, enrich });

test('parseCommit extracts the conventional parts', () => {
  const parsed = parseCommit(commit('a1', 'feat(cacheiro): add off()'));
  assert.equal(parsed.type, 'feat');
  assert.equal(parsed.scope, 'cacheiro');
  assert.equal(parsed.description, 'add off()');
  assert.equal(parsed.subject, 'feat(cacheiro): add off()');
  assert.equal(parsed.breaking, false);
  assert.equal(parseCommit(commit('a1', 'Merge pull request #1 from x/y')), null);
});

test('parseCommit detects breaking changes by bang and by footer', () => {
  assert.equal(parseCommit(commit('a1', 'feat(cacheiro)!: drop node 20')).breaking, true);
  const parsed = parseCommit(commit('a1', 'fix: rename option\n\nBREAKING CHANGE: option foo is now bar'));
  assert.equal(parsed.breaking, true);
  assert.equal(parsed.breakingNote, 'option foo is now bar');
});

test('classify buckets commits, breaking first', () => {
  assert.equal(bucket('feat(cacheiro): warn at startup'), 'feature');
  assert.equal(bucket('fix(cacheiro): answer 400'), 'fix');
  assert.equal(bucket('perf(cacheiro): cache lookups'), 'fix');
  assert.equal(bucket('feat!: new api'), 'breaking');
  assert.equal(bucket('fix(deps)!: bump major'), 'breaking');
});

test('classify recognizes runtime dependency bumps', () => {
  assert.equal(bucket('fix(deps): bump fastify from 5.12.7 to 5.12.8', 'dependabot[bot]'), 'dependency');
  assert.equal(bucket('fix(deps): bump non-breaking deps'), 'dependency');
  assert.equal(bucket('fix(cacheiro-store-gcs): bump @google-cloud/storage to 9.0.0'), 'dependency');
  assert.equal(bucket('fix(cacheiro): something', 'dependabot[bot]'), 'dependency');
});

test('classify omits non-user-facing commits', () => {
  for (const type of ['chore', 'docs', 'ci', 'build', 'test', 'refactor', 'style']) {
    assert.equal(bucket(`${type}: something`), null);
  }
  assert.equal(bucket('chore(deps-dev): bump the dev-dependencies group', 'dependabot[bot]'), null);
  assert.equal(bucket('chore(release): publish new version [skip ci]'), null);
});

test('loginFromEmail reads noreply emails only', () => {
  assert.equal(loginFromEmail(BOT_EMAIL), 'dependabot[bot]');
  assert.equal(loginFromEmail('rerodrigues@users.noreply.github.com'), 'rerodrigues');
  assert.equal(loginFromEmail('renato@example.com'), null);
  assert.equal(loginFromEmail(undefined), null);
});

test('offlineEnricher never calls the network', () => {
  assert.deepEqual(offlineEnricher({ hash: 'a', email: 'x@users.noreply.github.com' }), {
    hash: 'a',
    email: 'x@users.noreply.github.com',
    login: 'x',
    pull: null,
  });
});

test('createEnricher skips the login lookup for noreply emails', () => {
  const calls = [];
  const lookup = { login: (hash) => calls.push(hash), pullNumber: () => 3 };
  const enriched = createEnricher(lookup)({ hash: 'a', email: 'bot@users.noreply.github.com' });
  assert.equal(enriched.login, 'bot');
  assert.equal(enriched.pull, 3);
  assert.deepEqual(calls, []);
});

test('createEnricher looks a login up once per email and tolerates misses', () => {
  const calls = [];
  const lookup = {
    login: (hash) => {
      calls.push(hash);
      return hash === 'a' ? 'rerodrigues' : null;
    },
    pullNumber: () => null,
  };
  const enrich = createEnricher(lookup);
  assert.equal(enrich({ hash: 'a', email: 'renato@example.com' }).login, 'rerodrigues');
  assert.equal(enrich({ hash: 'b', email: 'renato@example.com' }).login, 'rerodrigues');
  assert.equal(enrich({ hash: 'c', email: 'other@example.com' }).login, null);
  assert.deepEqual(calls, ['a', 'c']);
});

test('renderNotes orders sections and skips empty ones', () => {
  const notes = render([
    commit('a1', 'fix(pkg): fix thing'),
    commit('b2', 'feat(pkg): add thing'),
    commit('c3', 'feat(pkg)!: drop old thing\n\nBREAKING CHANGE: old thing removed'),
  ]);
  assert.deepEqual(notes.match(/^## .+$/gm), [
    '## Breaking changes',
    '## New features',
    '## Fixes',
    '## Contributors',
  ]);
  assert.match(
    notes,
    /\* feat\(pkg\)!: drop old thing by Renato Rodrigues in https:\/\/github.com\/o\/r\/commit\/c3000+\n {2}\* old thing removed/,
  );
});

test('renderNotes credits names, noreply logins and enriched logins', () => {
  const byName = render([commit('a1', 'feat(pkg): add thing', 'Ada Lovelace')]);
  assert.match(byName, /\* feat\(pkg\): add thing by Ada Lovelace in https:\/\/github.com\/o\/r\/commit\/a1/);

  const byEmail = render([commit('a1', 'fix(deps): bump x from 1 to 2', 'dependabot[bot]', BOT_EMAIL)]);
  assert.match(byEmail, /by @dependabot\[bot\] in /);

  const enrich = (c) => ({ ...c, login: 'rerodrigues', pull: 66 });
  const enriched = render([commit('a1', 'feat(pkg): add thing')], previous, enrich);
  assert.match(enriched, /by @rerodrigues in https:\/\/github.com\/o\/r\/pull\/66\n/);
  assert.match(enriched, /## Contributors\n\n\* @rerodrigues\n/);
});

test('renderNotes lists unique contributors sorted, bots included', () => {
  const notes = render([
    commit('a1', 'feat(pkg): one'),
    commit('b2', 'fix(pkg): two'),
    commit('c3', 'fix(deps): bump x from 1 to 2', 'dependabot[bot]'),
    commit('d4', 'docs: ignored', 'Someone Else'),
  ]);
  assert.match(notes, /## Contributors\n\n\* dependabot\[bot\]\n\* Renato Rodrigues\n\n\*\*Full Changelog\*\*/);
  assert.doesNotMatch(notes, /Someone Else/);
});

test('renderNotes collapses dependency updates with a count', () => {
  const two = render([
    commit('a1', 'fix(deps): bump fastify from 1 to 2', 'dependabot[bot]'),
    commit('b2', 'fix(deps): bump non-breaking deps'),
  ]);
  assert.match(two, /## Dependency updates\n\n<details>\n<summary>2 updates<\/summary>/);
  assert.match(two, /<\/details>/);
  assert.doesNotMatch(two, /## Fixes/);

  const one = render([commit('a1', 'fix(deps): bump fastify from 1 to 2', 'dependabot[bot]')]);
  assert.match(one, /<summary>1 update<\/summary>/);
});

test('renderNotes handles releases without user-facing commits', () => {
  const notes = render([
    commit('a1', 'docs: tweak'),
    commit('b2', 'chore(release): publish new version [skip ci]'),
    commit('c3', 'Merge pull request #1'),
  ]);
  assert.doesNotMatch(notes, /^## /m);
  assert.match(notes, /Version bump only\. No user-facing changes\./);
  assert.doesNotMatch(notes, /Contributors/);
});

test('renderNotes links the compare range, or the tag commits without a previous tag', () => {
  assert.match(
    render([commit('a1', 'fix: x')]),
    /\*\*Full Changelog\*\*: https:\/\/github.com\/o\/r\/compare\/%40scope%2Fpkg%401\.0\.0\.\.\.%40scope%2Fpkg%401\.1\.0\n$/,
  );
  assert.match(
    render([commit('a1', 'fix: x')], null),
    /\*\*Full Changelog\*\*: https:\/\/github.com\/o\/r\/commits\/%40scope%2Fpkg%401\.1\.0\n$/,
  );
});

let cwd;

function git(...args) {
  return execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=t@example.com', ...args], {
    cwd,
    encoding: 'utf8',
  });
}

function commitFile(file, message) {
  mkdirSync(join(cwd, file, '..'), { recursive: true });
  writeFileSync(join(cwd, file), `${message}\n${Math.random()}`);
  git('add', '.');
  git('commit', '-m', message);
}

before(() => {
  cwd = mkdtempSync(join(tmpdir(), 'release-notes-'));
  git('init', '-q', '-b', 'main');
  for (const [dir, name] of [
    ['a', '@scope/a'],
    ['b', '@scope/b'],
  ]) {
    mkdirSync(join(cwd, 'packages', dir), { recursive: true });
    writeFileSync(join(cwd, 'packages', dir, 'package.json'), JSON.stringify({ name }));
  }
  commitFile('packages/a/x.txt', 'feat(a): first feature');
  git('tag', '@scope/a@1.0.0');
  commitFile('packages/a/x.txt', 'fix(a): fix in a');
  commitFile('packages/b/x.txt', 'fix(b): fix in b');
  commitFile('README.md', 'docs: root change');
  commitFile('packages/a/x.txt', 'feat(a)!: breaking in a');
  git('tag', '@scope/a@2.0.0');
  git('tag', '@scope/b@1.0.0');
});

after(() => {
  rmSync(cwd, { recursive: true, force: true });
});

test('packageFromTag strips the version', () => {
  assert.equal(packageFromTag('@scope/a@1.2.3'), '@scope/a');
  assert.equal(packageFromTag('plain@1.0.0'), 'plain');
  assert.throws(() => packageFromTag('nope'));
});

test('findPackageDir resolves a package name to its directory', () => {
  assert.equal(findPackageDir('@scope/b', cwd), 'packages/b');
  assert.throws(() => findPackageDir('@scope/missing', cwd));
});

test('previousTag finds the previous tag of the same package only', () => {
  assert.equal(previousTag('@scope/a@2.0.0', cwd), '@scope/a@1.0.0');
  assert.equal(previousTag('@scope/a@1.0.0', cwd), null);
  assert.equal(previousTag('@scope/b@1.0.0', cwd), null);
});

test('readCommits limits the range and the path to the package', () => {
  const commits = readCommits({
    tag: '@scope/a@2.0.0',
    previous: '@scope/a@1.0.0',
    packageDir: 'packages/a',
    cwd,
  });
  assert.deepEqual(
    commits.map((c) => c.message.trim()),
    ['feat(a)!: breaking in a', 'fix(a): fix in a'],
  );
  assert.equal(commits[0].author, 'Test');
  assert.equal(commits[0].email, 't@example.com');
});

test('readCommits without a previous tag returns the whole package history', () => {
  const commits = readCommits({ tag: '@scope/b@1.0.0', previous: null, packageDir: 'packages/b', cwd });
  assert.deepEqual(
    commits.map((c) => c.message.trim()),
    ['fix(b): fix in b', 'feat(a): first feature'],
  );
});

test('buildNotes renders notes scoped to one package', () => {
  const notes = buildNotes({ tag: '@scope/a@2.0.0', repoUrl, cwd });
  assert.match(notes, /## Breaking changes\n\n\* feat\(a\)!: breaking in a by Test in /);
  assert.match(notes, /## Fixes\n\n\* fix\(a\): fix in a by Test in /);
  assert.match(notes, /## Contributors\n\n\* Test\n/);
  assert.doesNotMatch(notes, /fix in b|root change|first feature/);
});

test('main validates its input and uses the lookup', () => {
  assert.throws(() => main([], {}, cwd), /Usage/);
  assert.throws(() => main(['@scope/a@2.0.0'], {}, cwd), /Usage/);
  const lookup = { login: () => 'rerodrigues', pullNumber: () => 7 };
  const notes = main(['@scope/a@2.0.0'], { GITHUB_REPOSITORY: 'o/r' }, cwd, lookup);
  assert.match(notes, /by @rerodrigues in https:\/\/github.com\/o\/r\/pull\/7/);
  assert.match(notes, /https:\/\/github.com\/o\/r\/compare\//);
});
