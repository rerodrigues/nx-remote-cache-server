#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const HEADER = /^(\w+)(?:\(([^)]+)\))?(!)?: (.+)$/;
const BREAKING_FOOTER = /^BREAKING[ -]CHANGE: ([\s\S]*?)(?:\n\n|\n?$)/m;
const NOREPLY = /^(?:\d+\+)?(.+)@users\.noreply\.github\.com$/;
const FIELD = '\x1f';
const RECORD = '\x1e';
const SECTIONS = [
  ['breaking', 'Breaking changes'],
  ['feature', 'New features'],
  ['fix', 'Fixes'],
];

export function parseCommit({ hash, author, email, message }) {
  const [header, ...rest] = message.trim().split('\n');
  const match = HEADER.exec(header);
  if (!match) {
    return null;
  }
  const [, type, scope = null, bang, description] = match;
  const footer = BREAKING_FOOTER.exec(rest.join('\n'));
  return {
    hash,
    author,
    email,
    subject: header,
    type,
    scope,
    description,
    breaking: Boolean(bang) || footer !== null,
    breakingNote: footer ? footer[1].trim() : null,
  };
}

export function classify(commit) {
  if (commit.breaking) {
    return 'breaking';
  }
  if (commit.type === 'feat') {
    return 'feature';
  }
  if (commit.type === 'fix') {
    const isDependency =
      commit.scope === 'deps' ||
      /^bump\b/i.test(commit.description) ||
      commit.author === 'dependabot[bot]';
    return isDependency ? 'dependency' : 'fix';
  }
  if (commit.type === 'perf') {
    return 'fix';
  }
  return null;
}

function git(args, cwd) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

export function packageFromTag(tag) {
  const at = tag.lastIndexOf('@');
  if (at <= 0) {
    throw new Error(`Not a package tag: ${tag}`);
  }
  return tag.slice(0, at);
}

export function findPackageDir(name, cwd) {
  const packagesDir = join(cwd, 'packages');
  for (const dir of readdirSync(packagesDir)) {
    try {
      const manifest = JSON.parse(readFileSync(join(packagesDir, dir, 'package.json'), 'utf8'));
      if (manifest.name === name) {
        return `packages/${dir}`;
      }
    } catch {
      continue;
    }
  }
  throw new Error(`No package named ${name}`);
}

export function previousTag(tag, cwd) {
  const name = packageFromTag(tag);
  try {
    return git(['describe', '--tags', '--abbrev=0', '--match', `${name}@*`, `${tag}^`], cwd).trim();
  } catch {
    return null;
  }
}

export function readCommits({ tag, previous, packageDir, cwd }) {
  const range = previous ? `${previous}..${tag}` : tag;
  const format = `%H${FIELD}%an${FIELD}%ae${FIELD}%B${RECORD}`;
  const output = git(['log', '--no-merges', `--format=${format}`, range, '--', packageDir], cwd);
  return output
    .split(RECORD)
    .map((record) => record.trim())
    .filter(Boolean)
    .map((record) => {
      const [hash, author, email, message] = record.split(FIELD);
      return { hash, author, email, message };
    });
}

function api(path, filter) {
  try {
    const output = execFileSync('gh', ['api', path, '--jq', filter], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    return output && output !== 'null' ? output : null;
  } catch {
    return null;
  }
}

export function loginFromEmail(email) {
  const match = NOREPLY.exec(email ?? '');
  return match ? match[1] : null;
}

export function createLookup(repository) {
  return {
    login: (hash) => api(`repos/${repository}/commits/${hash}`, '.author.login'),
    pullNumber: (hash) => api(`repos/${repository}/commits/${hash}/pulls`, '.[0].number'),
  };
}

export function createEnricher(lookup) {
  const logins = new Map();
  return (commit) => {
    let login = loginFromEmail(commit.email);
    if (!login) {
      if (!logins.has(commit.email)) {
        logins.set(commit.email, lookup.login(commit.hash));
      }
      login = logins.get(commit.email);
    }
    return { ...commit, login, pull: lookup.pullNumber(commit.hash) };
  };
}

export function offlineEnricher(commit) {
  return { ...commit, login: loginFromEmail(commit.email), pull: null };
}

function credit(commit) {
  return commit.login ? `@${commit.login}` : commit.author;
}

function entry(commit, repoUrl) {
  const where = commit.pull ? `${repoUrl}/pull/${commit.pull}` : `${repoUrl}/commit/${commit.hash}`;
  const line = `* ${commit.subject} by ${credit(commit)} in ${where}`;
  return commit.breaking && commit.breakingNote ? `${line}\n  * ${commit.breakingNote}` : line;
}

function compareLink(repoUrl, previous, tag) {
  if (previous) {
    return `${repoUrl}/compare/${encodeURIComponent(previous)}...${encodeURIComponent(tag)}`;
  }
  return `${repoUrl}/commits/${encodeURIComponent(tag)}`;
}

export function renderNotes({ commits, repoUrl, tag, previousTag: previous, enrich = offlineEnricher }) {
  const buckets = { breaking: [], feature: [], fix: [], dependency: [] };
  const contributors = new Set();
  for (const raw of commits) {
    const parsed = parseCommit(raw);
    const bucket = parsed && classify(parsed);
    if (bucket) {
      const commit = enrich(parsed);
      buckets[bucket].push(commit);
      contributors.add(credit(commit));
    }
  }

  const blocks = [];
  for (const [bucket, title] of SECTIONS) {
    if (buckets[bucket].length > 0) {
      blocks.push(`## ${title}\n\n${buckets[bucket].map((c) => entry(c, repoUrl)).join('\n')}`);
    }
  }
  if (buckets.dependency.length > 0) {
    const count = buckets.dependency.length;
    const items = buckets.dependency.map((c) => entry(c, repoUrl)).join('\n');
    blocks.push(
      `## Dependency updates\n\n<details>\n<summary>${count} ${count === 1 ? 'update' : 'updates'}</summary>\n\n${items}\n\n</details>`,
    );
  }
  if (blocks.length === 0) {
    blocks.push('Version bump only. No user-facing changes.');
  } else {
    const names = [...contributors].sort((a, b) => a.localeCompare(b));
    blocks.push(`## Contributors\n\n${names.map((name) => `* ${name}`).join('\n')}`);
  }

  blocks.push(`**Full Changelog**: ${compareLink(repoUrl, previous, tag)}`);
  return `${blocks.join('\n\n')}\n`;
}

export function buildNotes({ tag, repoUrl, cwd, enrich }) {
  const packageDir = findPackageDir(packageFromTag(tag), cwd);
  const previous = previousTag(tag, cwd);
  const commits = readCommits({ tag, previous, packageDir, cwd });
  return renderNotes({ commits, repoUrl, tag, previousTag: previous, enrich });
}

export function main(argv, env, cwd, lookup) {
  const tag = argv[0];
  const repository = env.GITHUB_REPOSITORY;
  if (!tag || !repository) {
    throw new Error('Usage: GITHUB_REPOSITORY=owner/repo scripts/release-notes.mjs <tag>');
  }
  const server = env.GITHUB_SERVER_URL ?? 'https://github.com';
  const enrich = createEnricher(lookup ?? createLookup(repository));
  return buildNotes({ tag, repoUrl: `${server}/${repository}`, cwd, enrich });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.stdout.write(main(process.argv.slice(2), process.env, process.cwd()));
}
