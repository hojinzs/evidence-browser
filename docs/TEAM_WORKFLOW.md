# Team Workflow

This is the canonical spec for how the Claude Code sub-agent team operates on this project. `AGENTS.md` summarizes this file — if they disagree, this file wins.

## Agent roster

| Agent | File | Skill used | Domain |
|-------|------|------------|--------|
| `tech-lead` | `.claude/agents/tech-lead.md` | — | Triage, decomposition, dispatch, recursive loop coordination |
| `backend-engineer` | `.claude/agents/backend-engineer.md` | `/codex:rescue` | Hono routes, middleware, DB, auth, storage, MCP, bundle pipeline, shared validators, backend CLI helpers |
| `frontend-engineer` | `.claude/agents/frontend-engineer.md` | `/frontend-design` | Vite/TanStack routes, React components, Tailwind, `packages/web/src/styles.css`, Figma integration |
| `code-reviewer` | `.claude/agents/code-reviewer.md` | — | Diff review + security checklist between impl and QA |
| `qa-engineer` | `.claude/agents/qa-engineer.md` | — | TC design, Playwright MCP, evidence bundling, upload, recursive verification |
| `release-notes-writer` | `.claude/agents/release-notes-writer.md` | — | AGENTS.md / README / WORKFLOW docs after a cycle |

## Standard flow

```
┌─────────────────────────────────────────────────────────────────┐
│ user request                                                    │
└─────────────────────────────────┬───────────────────────────────┘
                                  │
                          ┌───────▼────────┐
                          │   tech-lead    │  classify + decompose
                          └───┬────────┬───┘
                              │        │
                ┌─────────────┘        └────────────┐
                │                                   │
        ┌───────▼────────┐                 ┌────────▼─────────┐
        │ backend-       │                 │ frontend-        │
        │ engineer       │                 │ engineer         │
        │ (/codex:rescue)│                 │ (/frontend-design)│
        └───────┬────────┘                 └────────┬─────────┘
                │                                   │
                └───────────────┬───────────────────┘
                                │
                        ┌───────▼────────┐
                        │ code-reviewer  │  diff + security checklist
                        └───┬────────┬───┘
                            │        │
                      PASS  │        │  FAIL
                            │        │
                            │        └──► bounce back to tech-lead
                            │
                    ┌───────▼────────┐
                    │  qa-engineer   │  TCs + browser + evidence + upload + verify
                    └───┬────────┬───┘
                        │        │
                  PASS  │        │  FAIL (attempt N < 3)
                        │        │
                        │        └──► tech-lead → re-dispatch → attempt N+1
                        │
                ┌───────▼────────┐
                │ release-notes- │  AGENTS.md, README, docs
                │ writer         │
                └───────┬────────┘
                        │
                        ▼
                     done
```

## `.evidence/{session}/` layout

Every QA run produces a directory under `.evidence/`. This directory is git-ignored and re-created per attempt.

```
.evidence/{session}/
├── manifest.json          # Evidence Browser bundle manifest (required)
├── index.md               # Landing page with summary + navigation (required)
├── tc/
│   ├── tc-001-happy-path.md
│   ├── tc-002-edge-oversized-zip.md
│   └── ...
├── results/
│   ├── vitest.json        # `vitest run --reporter=json`
│   ├── playwright.json    # `playwright --reporter=json` (if applicable)
│   ├── summary.md         # Pass/fail counts + narrative
│   └── final-status.md    # Only on final attempt after loop stops
├── screenshots/
│   ├── tc-001-before.png
│   ├── tc-001-after.png
│   └── ...
├── logs/
│   ├── server.log
│   └── build.log
└── review.md              # Copy of code-reviewer output
```

### Session ID format

```
{YYYYMMDD-HHmm}-{branch-slug}-attempt{N}
```

- `YYYYMMDD-HHmm`: UTC timestamp when the attempt starts
- `branch-slug`: `git rev-parse --abbrev-ref HEAD` with `/` replaced by `-`
- `attempt{N}`: 1, 2, or 3

Example: `20260410-1430-feat-bundle-upload-attempt1`

**Constraints** — the session ID doubles as the `bundleId` for upload, so it must not contain:
- `/` or `\`
- `..`
- `\0`
- spaces
- uppercase letters
- percent-encoded input such as `%2F`

### `manifest.json` minimum

```json
{
  "version": 1,
  "title": "QA Run: {session}",
  "index": "index.md"
}
```

Schema authority: `packages/shared/src/bundle/validate-zip.ts::validateBundleZip`. Both runtime extractor modules re-export that shared validator, so the schema SSOT lives in `packages/shared`.

## Upload API contract

`POST /api/w/{ws}/bundle` (served by `packages/api/src/routes/bundle.ts`; in local dev this is reached via the web dev proxy at `http://127.0.0.1:3000/api/...`)

- **Auth**: `requireUpload` — API key with scope `upload` or `admin`, or an admin session (`packages/api/src/middleware/auth.ts`)
- **Body**: multipart form data
  - `file` — ZIP file, must end with `.zip`
  - `bundleId` — optional; defaults to filename stem; must match the flat slug rule (`^[a-z0-9][a-z0-9._-]{0,127}$`)
- **Size cap**: `MAX_BUNDLE_SIZE` env (default 500MB)
- **Response**: `{ bundle: { ... } }` on 201, or `{ error: "..." }` on 4xx

### Canonical upload interface: `/evidence-upload` skill

Agents **must** upload through the `/evidence-upload` skill (`.claude/skills/evidence-upload/SKILL.md`), not by calling upload scripts directly. The skill packages `.evidence/{session}/` into a ZIP and invokes the maintained `eb upload` CLI path.

**Why the skill layer**: the `eb` CLI is the upload mechanism, while `/evidence-upload` preserves the agent-facing directory contract:

- Agents keep passing `.evidence/{session}/`
- The skill owns ZIP packaging and bundleId naming
- The CLI owns the HTTP upload

Routing every upload through the skill keeps the agent contracts decoupled from CLI packaging details.

### bundleId convention

The team workflow uses flat, lowercase bundle IDs by default. Recommended formats:

- `{YYYYMMDD-HHmm}-{branch-slug}-attempt{N}`
- `pr-{number}-run-{runNumber}`

Examples:

- `20260410-1430-feat-bundle-upload-attempt1`
- `pr-42-run-17`

## Recursive loop state machine

```
state: attempt = 1

loop:
  qa-engineer.runAttempt(attempt)
    → build .evidence/{session}/ where session includes "attempt{N}"
    → run TCs + edge cases
    → upload via /evidence-upload skill (eb upload under the hood)
    → open uploaded bundle URL via Playwright MCP
    → verify render

  if all verifications pass:
    report success with bundle URL
    exit loop

  if any verification fails:
    if attempt < 3:
      tech-lead.routeFix(failure)   # BE for logic, FE for UI
      code-reviewer.review()
      attempt += 1
      continue loop

    if attempt == 3:
      write .evidence/{session}/results/final-status.md
      upload final bundle
      report failure to user with remaining defects
      exit loop (human judgment required)
```

## Handoff artifacts (per phase)

| Phase | Artifact | Location |
|-------|----------|----------|
| BE impl | commit(s) + file list | git history |
| FE impl | commit(s) + file list + visual screenshots | git + `.evidence/{session}/screenshots/` (if QA running) |
| code-reviewer | review report | `.evidence/{session}/review.md` |
| qa-engineer | evidence bundle | `.evidence/{session}/` + uploaded bundle URL |
| release-notes-writer | doc updates | `AGENTS.md`, `README.md`, `docs/**` edits in git |

## Pre-conditions

Before the team can operate:

1. **Local Evidence Browser runnable**: `npm run dev` succeeds and serves `http://127.0.0.1:3000` (web) with API proxy to `http://127.0.0.1:3001`
2. **Admin account exists**. On first boot, use the configured `SETUP_TOKEN` or the one-time token from the API startup log. Enter it at `/setup` or send `setupToken`, `username` and `password` (at least 12 characters) as JSON to `POST /api/setup/admin`.
3. **Workspace exists**: default slug is `default`; create via setup wizard or admin panel
4. **`.env.local` is configured**:
   - `AUTH_SECRET` — random 32-byte base64
   - `EB_API_KEY` — API key with `upload` or `admin` scope; create it in Admin panel -> API Keys -> Create, or with `eb api-key create --scope upload --workspace default`
   - `QA_WORKSPACE_SLUG` — default `default`
   - `QA_BASE_URL` — default `http://127.0.0.1:3000`
5. **Playwright MCP available**: `mcp__plugin_playwright_playwright__*` tools enabled

If any pre-condition is missing, the agent should fail fast and tell the user rather than attempt to bootstrap.

## References

- `.claude/agents/*.md` — agent specs
- `.claude/skills/evidence-upload/SKILL.md` — high-level evidence upload wrapper around `eb upload`
- `.claude/skills/evidence-browser/SKILL.md` — low-level `eb` CLI reference
- `packages/shared/src/bundle/validate-zip.ts` — manifest schema authority
- `packages/api/src/routes/bundle.ts` — upload API contract for `POST /api/w/{ws}/bundle`
- `packages/api/src/middleware/auth.ts` — `requireUpload` auth scope
- `docs/DESIGN_GUIDE.md` — frontend SSOT
