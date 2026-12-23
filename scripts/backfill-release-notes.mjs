#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { buildNotes, createEnricher, createLookup } from './release-notes.mjs';

export function parseArgs(argv) {
  const options = { apply: false, show: false, only: null };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--apply') {
      options.apply = true;
    } else if (arg === '--show') {
      options.show = true;
    } else if (arg === '--only') {
      i += 1;
      if (!argv[i]) {
        throw new Error('--only needs a tag');
      }
      options.only = argv[i];
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return options;
}

export function updateReleases({ tags, build, edit, apply, show, log }) {
  const summary = { updated: 0, failed: 0 };
  for (const tag of tags) {
    try {
      const notes = build(tag);
      if (show) {
        log(`\n${notes}`);
      }
      if (apply) {
        edit(tag, notes);
      }
      log(`${apply ? 'updated' : 'would update'} ${tag}`);
      summary.updated += 1;
    } catch (error) {
      log(`failed ${tag}: ${error.message}`);
      summary.failed += 1;
    }
  }
  return summary;
}

function gh(args, input) {
  return execFileSync('gh', args, {
    encoding: 'utf8',
    input,
    stdio: ['pipe', 'pipe', 'inherit'],
  }).trim();
}

export function main(argv, env, cwd, log = console.log) {
  const options = parseArgs(argv);
  const repository =
    env.GITHUB_REPOSITORY ?? gh(['repo', 'view', '--json', 'nameWithOwner', '--jq', '.nameWithOwner']);
  const server = env.GITHUB_SERVER_URL ?? 'https://github.com';
  execFileSync('git', ['fetch', '--tags', '--quiet'], { cwd, stdio: 'inherit' });

  const tags = options.only
    ? [options.only]
    : JSON.parse(gh(['release', 'list', '--limit', '1000', '--json', 'tagName'])).map((r) => r.tagName);
  const enrich = createEnricher(createLookup(repository));
  log(options.apply ? `Updating ${tags.length} releases` : 'Dry run, pass --apply to edit releases');

  const summary = updateReleases({
    tags,
    build: (tag) => buildNotes({ tag, repoUrl: `${server}/${repository}`, cwd, enrich }),
    edit: (tag, notes) => gh(['release', 'edit', tag, '--notes-file', '-'], notes),
    apply: options.apply,
    show: options.show,
    log,
  });
  log(`${summary.updated} updated, ${summary.failed} failed`);
  return summary.failed === 0 ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main(process.argv.slice(2), process.env, process.cwd());
}
