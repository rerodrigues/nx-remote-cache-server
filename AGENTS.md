# NX Remote Cache Server Monorepo rules for agents

## Versioning

- Use Atomic Commits for all commits to the monorepo.
- Use [Conventional Commits](https://www.conventionalcommits.org/) for commit messages to automate versioning and changelog generation.
- Use [Lerna](https://lerna.js.org/) to manage versioning and publishing of packages in the monorepo. Lerna owns all version bumps and publish steps — do not introduce Semantic Release or any other release automation tool.
- Use [Semantic Versioning](https://semver.org/) for all packages in the monorepo.

## Commits

### Before You Commit

1. Separate auto-generated files (dist, build output) into their own commit or exclude them.
2. Commit `package-lock.json` changes together with the `package.json` change that caused them. When `package.json` changes are split across several commits, include in each commit only the lock file changes related to it, whenever possible.
3. Bundle README/doc updates with the related code change in the same commit. A `docs:` commit is only for standalone documentation fixes (typos, wording) with no related code change.
4. Add `BREAKING CHANGE:` footer in the commit body if applicable.
5. Scope the message to the affected package(s) (e.g. `fix(cacheiro): ...`).

## Pull Requests

- Write PR titles as short, human-readable sentences (e.g. `Add config validation tests to the runner`). Do not use the Conventional Commits format (`type(scope): ...`) in PR titles; it applies to commit messages only.

## Code

- Do not write comments in code, in any file type, including JSDoc and short why-comments.

## Packages

- `packages/cacheiro/swagger.json` is the verbatim Nx remote cache OpenAPI spec and must never be modified. It defines the NX-mandated contract. Extra routes must be registered directly on the Fastify instance in `server.ts`, not added to the spec. Extra routes registered in `server.ts` must still be documented in the package README and covered by unit or integration tests, even though they are absent from `swagger.json`.
- Always update the README files, including the one in the root of the monorepo to reflect any changes to the packages or their usage.
- Each package must have its own README.md file with usage instructions, API documentation, and examples.

## Documentation site

- The docs site lives on the `site` branch (VitePress, deployed to GitHub Pages by `.github/workflows/docs.yml` on `main`). It is checked out at `docs/` through a git worktree (`git worktree add docs site`); `docs/` is git-ignored on `main`. It is a standalone project, not an npm workspace. The branch has its own `AGENTS.md` with the site rules.
- Package pages under `docs/packages/` include the package `README.md` verbatim. Never copy README content into them. Edit the README instead.
- The hand-written pages (`docs/index.md` and `docs/guide/*`) repeat facts from the packages: env var names, Docker image names, auth and token behavior, the package list, and public API (methods, events, hooks, config options) together with the behavior and limitations the guide pages describe for them. When a change on `main` touches any of these, make a companion commit on the `site` branch. Commit it inside the `docs/` worktree and leave pushing to the user.
- Before concluding that a change needs no site update, grep `docs/guide` and `docs/index.md` for the changed names and for the old behavior. A package page including the README does not cover the guide pages. When a change removes a limitation, also grep for wording such as "only", "no way", "unlike" and "not supported" near the feature. Check the current state of the `docs/` worktree (`git -C docs log`, `git -C docs status`), because pages can be added there between sessions. Blog posts under `docs/blog` are dated announcements: never update them for later changes.
- When adding or removing a package, update `docs/.vitepress/config.mts` (sidebar), add or remove its page under `docs/packages/`, and update `docs/guide/architecture.md`, all on the `site` branch.
- Do not hard-code versions or tags in the docs pages. Link to the changelog or the registry instead.
- `npm run build` in `docs/` must pass before changes are considered complete. It fails on dead links.
- Remove or rewrite stale content instead of leaving it in place.

## Testing

- All packages must pass their test suite before changes are considered complete.
- Any function, class, or type that is exported from a package's main entry point (i.e., listed in the package's `exports` or `index.ts`) must include unit tests.
- All changes must be reflected in the tests to ensure coverage and prevent regressions. If no tests exist for the affected code, new tests must be added.
