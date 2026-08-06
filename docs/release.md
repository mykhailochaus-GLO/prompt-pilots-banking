# Release — cutting and publishing a version

Releases are cut from git tags. GitHub Actions does the validation, packaging
and publishing; nothing is built by hand. No Docker, and **no repository secrets
to configure** — the pipeline only needs the automatic `GITHUB_TOKEN`.

Two workflow files drive it:

| File | Purpose |
|---|---|
| `.github/workflows/ci.yml` | Validation. Runs on every PR into `master`, and is reused by the release pipeline. |
| `.github/workflows/release.yml` | Triggered by a version tag. Validates, packages, publishes. |

## 1. What the pipeline does

```
resolve-version ──▶ validate (calls ci.yml)
                        ├─ backend  — uv sync --locked, pytest
                        └─ frontend — npm ci, oxlint, npm run build
                                    │
                                    ▼
                                 package ──▶ publish
                                  (zips)     (GitHub Release)
```

| Job | What it does | Typical duration |
|---|---|---|
| `resolve-version` | Parses the tag, validates semver, decides prerelease | ~10 s |
| `validate / backend` | `uv sync --locked --all-groups`, then `pytest` | ~1 min |
| `validate / frontend` | `npm ci`, `oxlint`, `tsc -b && vite build` | ~1 min |
| `package` | Builds the two zips and `SHA256SUMS.txt` | ~30 s |
| `publish` | Creates or updates the GitHub Release | ~15 s |

Every job declares `needs:` on the ones before it, so Actions **skips** a job
whose dependency failed. A failing test or a broken build means `publish` never
runs and no release is created — there is no way to publish a half-validated
build.

The SPA is built exactly once: `validate` uploads `frontend/dist` as a workflow
artifact and `package` downloads it. The bytes that passed validation are the
bytes that ship.

## 2. Versioning rules

**The git tag is the only source of truth.** Tags are prefixed to say whether a
build is production-ready:

| Tag | Result |
|---|---|
| `stable/v1.2.0` | Full release, marked **Latest** |
| `rc/v1.2.0-rc.1` | **Pre-release**, not marked Latest |

Versions follow [semantic versioning](https://semver.org). The tag pattern is
enforced twice: by the trigger globs in `release.yml`, and by a semver regex in
the `resolve-version` job.

**Never move or reuse a tag.** Consumers may already hold artifacts built from
it, and the generated release notes would silently stop matching. To fix a bad
release, cut the next patch version.

> **In-repo version strings are deliberately not kept in sync.** The `version`
> fields in `backend/pyproject.toml`, `backend/app/main.py` and
> `frontend/package.json` are never read, checked or updated by the pipeline.
> A backend released as `1.2.0` will still report `0.1.0` from
> `GET /api/health` and `/openapi.json`. That is expected, not a bug — the
> released version is the tag and the artifact filename.

## 3. Cut a release

```powershell
git checkout master
git pull
git tag -a stable/v0.2.0 -m "Release 0.2.0"
git push origin stable/v0.2.0
```

```bash
git checkout master
git pull
git tag -a stable/v0.2.0 -m "Release 0.2.0"
git push origin stable/v0.2.0
```

Then watch **Actions → Release**. When it goes green the GitHub Release exists
with three assets and auto-generated notes.

Release notes come from GitHub's native generator, which summarises the merged
pull requests and commits since the previous tag. Nothing needs to be written by
hand and commit messages need no special format.

> The very first release has no previous tag, so its notes list the entire
> history. That is expected.

## 4. Prereleases

Same flow, `rc/` prefix and an `-rc.N` suffix:

```powershell
git tag -a rc/v0.2.0-rc.1 -m "Release candidate 0.2.0-rc.1"
git push origin rc/v0.2.0-rc.1
```

```bash
git tag -a rc/v0.2.0-rc.1 -m "Release candidate 0.2.0-rc.1"
git push origin rc/v0.2.0-rc.1
```

The release is flagged **Pre-release** and does not become "Latest", so anyone
downloading the newest stable build is unaffected.

## 5. Release artifacts

| Asset | Contents |
|---|---|
| `backend-<version>.zip` | `app/`, `tests/`, `pyproject.toml`, `uv.lock`, `.env.example` under a `bank-ledger-backend-<version>/` directory |
| `frontend-dist-<version>.zip` | The built SPA — the contents of `frontend/dist` |
| `SHA256SUMS.txt` | SHA-256 of both zips |

The backend zip is produced with `git archive`, which emits **only tracked
files**. `backend/.env`, `backend/bank.db`, `backend/.venv/` and `__pycache__/`
are therefore excluded by construction — no exclude list to maintain and no way
for a local database or secret to leak into a release.

Because `git archive` stamps every entry with the commit date and the zips are
built with `zip -X`, re-packaging the same tag produces identical archives.

Verify a download:

```powershell
Get-FileHash .\backend-0.2.0.zip -Algorithm SHA256   # compare with SHA256SUMS.txt
```

```bash
sha256sum -c SHA256SUMS.txt
```

To run a released backend, unzip it and use the shipped lockfile:

```bash
cd bank-ledger-backend-0.2.0
uv sync --locked
cp .env.example .env        # then edit it
uv run uvicorn app.main:app
```

The SPA zip contains static files that expect the API on the **same origin** at
`/api` — `frontend/vite.config.ts` sets no `base` and only proxies `/api` in
development. Serve it behind a reverse proxy that forwards `/api` to the
backend.

## 6. Re-running a failed release

Publishing is idempotent. The `publish` job checks whether a release already
exists for the tag and replaces its assets instead of failing.

- **Actions → the failed run → Re-run failed jobs** — the normal case. Resolved
  version outputs and the packaged assets are preserved from the successful
  jobs.
- **Re-run all jobs** — needed if the run is more than **7 days** old. Workflow
  artifacts expire after 7 days, so a partial re-run would fail while
  downloading them. A full re-run rebuilds everything from the tag.

Either way an interrupted release repairs itself; it never produces a second,
conflicting release.

## 7. Dry runs

`release.yml` can also be started by hand to exercise everything except
publishing:

**Actions → Release → Run workflow**, set `version` (e.g. `0.2.0`) and leave
`dry_run` checked. Validation and packaging run, the artifacts appear in the run
summary, and `publish` is skipped.

> The **Run workflow** button only appears for workflows that exist on the
> default branch. Until `release.yml` is merged into `master`, test with tags
> instead — a tag runs the workflow file as it exists at the tagged commit.

## 8. One-time repository configuration

1. **Settings → Actions → General → Workflow permissions** must be
   **"Read and write permissions"**. This setting is a *cap*: if it is left on
   read-only, the `permissions: contents: write` block in `release.yml` cannot
   elevate past it and `publish` fails with
   `403 Resource not accessible by integration`.
2. No repository secrets are required. `ANTHROPIC_API_KEY` is **not** needed —
   the tests stub it, and every backend environment variable has a code-side
   default.
3. Optional — **Settings → Environments**: add required reviewers to the
   `release` environment for a manual approval gate before assets go out.
4. Optional — **Settings → Rules → Rulesets**: target `refs/tags/stable/*` with
   *Restrict updates* and *Restrict deletions* to enforce tag immutability.
5. Optional — branch protection on `master` requiring the two `CI` checks.

## 9. Extending with a deploy stage

`release.yml` ends with a commented-out `deploy-staging` skeleton. The job graph
already supports it: `resolve-version` exposes `version`, `tag` and
`is_prerelease`, and `publish` exposes `release_url`, so a deploy job is a pure
`needs: publish` addition. Put credentials in a GitHub **Environment**, not in
repository secrets, so they are scoped to the job that needs them.

> **Do not** put deployment in a separate workflow triggered by
> `on: release: types: [published]`. Releases created with `GITHUB_TOKEN` do not
> fire `release` events — that is GitHub's deliberate recursion guard — so such a
> workflow would silently never run. Keep deploy jobs inside `release.yml`.

## Troubleshooting

- **Workflow didn't run after pushing a tag** — the tag must match
  `stable/v1.2.3` or `rc/v1.2.3-<suffix>` exactly, and must point at a commit
  that already contains `.github/workflows/release.yml`.
- **`403 Resource not accessible by integration` on publish** — Settings →
  Actions → General → Workflow permissions is still read-only. See §8.
- **"Run workflow" button is missing** — `workflow_dispatch` only appears for
  workflows present on the default branch (`master`).
- **`uv sync --locked` fails: the lockfile is out of date** — someone edited
  `backend/pyproject.toml` without re-locking. Run `uv lock` in `backend/` and
  commit `backend/uv.lock`.
- **`npm ci` fails: lock file out of sync** — run `npm install` in `frontend/`
  and commit `frontend/package-lock.json`.
- **Frontend builds in CI but fails locally** — CI uses Node 22. Vite 8 and
  TypeScript 6 need Node ≥ 20.19 or ≥ 22.12; upgrade if you are on an older LTS
  patch.
- **`resolve-version` says "is not a valid semantic version"** — a manual
  dispatch was given something like `1.2` or `v1.2.0`. Enter the bare semver
  (`1.2.0`) with no `v` and no prefix.
- **Re-running a week-old release fails downloading artifacts** — workflow
  artifacts expire after 7 days. Use **Re-run all jobs**. See §6.
- **Released a bad build** — do not move the tag. Fix on `master` and cut the
  next patch version. To retire the bad one, mark its GitHub Release as a
  pre-release or delete it, but leave the tag in place.
