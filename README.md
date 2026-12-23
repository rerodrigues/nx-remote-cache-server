# Cacheiro

> Your own *Nx* and *Lerna* remote cache. Self-hosted, open-source, no strings attached.

📖 **Documentation:** <https://rerodrigues.github.io/nx-remote-cache-server/>

## Why Cacheiro exists

In May 2026, *Nx* deprecated all their official self-hosted cache packages due to [CVE-2025-36852](https://www.cve.org/CVERecord?id=CVE-2025-36852) — a critical cache poisoning vulnerability. *Nx*'s official recommendation? Migrate to Nx Cloud *(paid)* or build your own cache server from scratch.

So I built one — and made it open-source for everyone in the same boat.

*Cacheiro* implements the [Nx remote cache OpenAPI spec](https://nx.dev/recipes/running-tasks/self-hosted-caching) with no vendor lock-in, no proprietary cloud, and no strings attached.

## Works with Nx and Lerna

*Lerna* uses *Nx* under the hood for task orchestration — if you're on *Lerna*, you're already using *Nx* and will benefit from remote caching automatically.

Huge thanks to the brilliant folks at [NRWL](https://nrwl.io) for creating *Nx* and for bringing *Lerna* back to life. 🙏

## Using Cacheiro

There are two ways to run *Cacheiro*:

| | Docker images (*Cacheiro Instants*) | Your own server (`cacheiro-runner`) |
| --- | --- | --- |
| Best for | Just want a cache server | Want to customize or extend it |
| You get | Prebuilt image per store, configured with env variables | Reference implementation you deploy as-is or fork |
| Stores | One image per store: `fs`, `s3`, `gcs`, `azure` | Ships with `fs`; swap in any store package or your own `CacheiroStore` |

### Option 1: Docker images (*Cacheiro Instants*)

Ready-to-use Docker images, one per store flavor, published to GHCR:

```sh
docker run -p 3000:3000 -e CACHEIRO_AUTH_TOKEN=my-secret-token -v cacheiro-cache:/cache \
  ghcr.io/rerodrigues/cacheiro-instants-fs
```

- `ghcr.io/rerodrigues/cacheiro-instants-fs`
- `ghcr.io/rerodrigues/cacheiro-instants-s3`
- `ghcr.io/rerodrigues/cacheiro-instants-gcs`
- `ghcr.io/rerodrigues/cacheiro-instants-azure`

Browse all images and their tags on the [repository's Packages page](https://github.com/rerodrigues/nx-remote-cache-server/packages).

See [`packages/cacheiro-instants`](./packages/cacheiro-instants) for env vars, TLS setup, health check, image signature verification, and per-flavor examples.

### Option 2: Run the runner (`cacheiro-runner`)

`cacheiro-runner` is a reference implementation — a fully working runner you can deploy as-is or use as a starting point. Clone the repository, then:

```sh
npm install
cd packages/cacheiro-runner
cp config/local.jsonc.example config/local.jsonc
npm run dev
```

See [`packages/cacheiro-runner`](./packages/cacheiro-runner) for full configuration and deployment docs.

The runner is built on the core library (`@renatorodrigues/cacheiro`), which is independently usable: wire in your own store, config loader, or middleware. *Cacheiro* is a toolkit, not an opinionated framework. See [`packages/cacheiro`](./packages/cacheiro) for the server core library API.

## Connect Nx and Lerna

Point either tool at your *Cacheiro* instance with two env variables and you're done:

```sh
export NX_SELF_HOSTED_REMOTE_CACHE_SERVER="https://mycache.server"
export NX_SELF_HOSTED_REMOTE_CACHE_ACCESS_TOKEN="your-secure-token-here"  # optional

lerna run build   
# or
nx run-many -t build
```

## Packages

*Cacheiro* is split into focused packages so you only take what you need.

| Package                                                                        | Description                                              |
| ------------------------------------------------------------------------------ | -------------------------------------------------------- |
| [`@renatorodrigues/cacheiro`](./packages/cacheiro)                             | Core cache server library          |
| [`@renatorodrigues/cacheiro-runner`](./packages/cacheiro-runner)               | Reference runner — loads config and starts the server    |
| [`@renatorodrigues/cacheiro-instants`](./packages/cacheiro-instants)           | Store-agnostic runtime behind the ready-to-use Docker images |
| [`@renatorodrigues/cacheiro-store-fs`](./packages/cacheiro-store-fs)           | Filesystem store — sharded layout, atomic writes         |
| [`@renatorodrigues/cacheiro-store-s3`](./packages/cacheiro-store-s3)           | S3 store implementation                                  |
| [`@renatorodrigues/cacheiro-store-gcs`](./packages/cacheiro-store-gcs)         | GCS store implementation                                 |
| [`@renatorodrigues/cacheiro-store-azure`](./packages/cacheiro-store-azure)     | Azure Blob Storage store implementation                  |
| [`@renatorodrigues/cacheiro-types`](./packages/cacheiro-types)                 | Shared TypeScript types                             |
| [`@renatorodrigues/cacheiro-encryption`](./packages/cacheiro-encryption)       | Client-side encryption used by the cloud stores |

## Local emulators

A `docker-compose.yml` at the repo root provides local emulators for the three cloud store backends:

| Service       | Emulates             | Port    |
| ------------- | -------------------- | ------- |
| `local-s3`    | AWS S3               | `4566`  |
| `local-gcs`   | Google Cloud Storage | `4443`  |
| `local-azure` | Azure Blob Storage   | `10000` |

Start all emulators:

```sh
docker compose up
```

Or start a specific one:

```sh
docker compose up local-s3
docker compose up local-gcs
```

Azure requires an extra init step to create the blob container — without it the server will return errors on every request:

```sh
docker compose up local-azure local-azure-init
```

`local-s3` uses the `localstack/localstack:community-archive` image. The current `localstack/localstack:latest` image refuses to start without a `LOCALSTACK_AUTH_TOKEN`, while the community archive runs with no account or token.

Then configure `packages/cacheiro-runner/config/local.json` using the emulator snippets in `local.json.example`.

## Security

Report vulnerabilities privately through the repository's [Security tab](https://github.com/rerodrigues/nx-remote-cache-server/security). See [`SECURITY.md`](./SECURITY.md) for the policy.

## Documentation site

The docs site and blog are built with [VitePress](https://vitepress.dev) and published to GitHub Pages at <https://rerodrigues.github.io/nx-remote-cache-server/>. Their source lives on the `site` branch of this repository, not on `main`, so site changes never touch the Cacheiro code. The `site` branch is a standalone project (not an npm workspace) and shares no history with `main`.

The package pages include each package's `README.md` verbatim, so edit the README on `main`, not the docs page. The Home, Getting started, Architecture, and Security pages are hand-written on the `site` branch.

To work on the site, check the `site` branch out into `docs/` (git-ignored on `main`) with a worktree:

```sh
git worktree add docs site
cd docs
npm ci
npm run dev       # local server with hot reload and search
npm run build     # production build, fails on dead links
npm run preview   # serve the production build
```

The `Docs` workflow lives on `main`. It checks out `main` and the `site` branch together, builds the site, and deploys it. It builds on pull requests that touch package READMEs, and deploys on pushes to `main` that change a README, on every push to `site` (through the `Dispatch docs deploy` workflow on that branch), and after each successful `Release`. One-time setup: in the repository settings, set Pages source to "GitHub Actions".

## Release notes

Each package is versioned and tagged on its own, and the `Release` workflow creates one GitHub release per tag. The notes are built from the Conventional Commits that touched that package, grouped into breaking changes, new features, fixes and dependency updates, with the author of each change. To preview the notes for a tag, run `GITHUB_REPOSITORY=<owner>/<repo> scripts/release-notes.mjs <tag>`. To rewrite the notes of existing releases, run `scripts/backfill-release-notes.mjs`. It only previews the changes until you pass `--apply`.

---

<br/>
<p align="center">Crafted with 🤍 by a 🇧🇷 human in 🇩🇪, for the humans of the 🌐</p>
