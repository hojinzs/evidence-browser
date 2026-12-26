# Evidence Browser

[![CI](https://github.com/hojinzs/evidence-browser/actions/workflows/ci.yml/badge.svg)](https://github.com/hojinzs/evidence-browser/actions/workflows/ci.yml)
[![Docker](https://github.com/hojinzs/evidence-browser/actions/workflows/docker.yml/badge.svg)](https://github.com/hojinzs/evidence-browser/actions/workflows/docker.yml)
[![GHCR](https://img.shields.io/badge/GHCR-evidence--browser-0f6fff?logo=github)](https://github.com/hojinzs/evidence-browser/pkgs/container/evidence-browser)
[![npm](https://img.shields.io/npm/v/evidence-browser-cli?label=eb%20CLI)](https://www.npmjs.com/package/evidence-browser-cli)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

Stop dumping CI and agent test results into public HTML reports. Evidence Browser renders zip evidence bundles in an auth-gated, VS Code-like browser for teams reviewing logs, screenshots, reports, and run artifacts.

![Evidence Browser bundle viewer with file tree](docs/assets/bundle-viewer.png)

<p align="center">
  <img src="docs/assets/evidence-browser-demo.gif" alt="Short Evidence Browser walkthrough showing workspaces, bundle list, bundle viewer, and admin screens" width="720">
</p>

## Features

- **Bundle viewer** — Browse zip bundles with file tree navigation
- **Rich rendering** — Markdown (with embedded images), syntax-highlighted code, image preview
- **Pluggable storage** — Local filesystem or S3/R2-compatible object storage
- **Authentication** — Built-in username/password auth, API keys, and optional OIDC SSO
- **AI Agent integration** — `/llm.txt` endpoint and MCP server for programmatic access
- **Custom bundle IDs** — identify a CI run with a name like `org-repo-pr-42-run-1`
- **First-run setup** — `/setup` guides the initial admin, storage check, and workspace creation
- **`eb` CLI** — Log in with an API key, create/validate bundles, upload evidence, and manage workspaces

## Quick Start

### Docker

Run the published image with a random session secret and local bundle storage:

```bash
docker run -p 3000:3000 \
  -e AUTH_SECRET="$(openssl rand -base64 32)" \
  -v evidence-browser-data:/data \
  ghcr.io/hojinzs/evidence-browser:latest
```

Open [http://localhost:3000](http://localhost:3000) for the web app.

Docker creates the named volume `evidence-browser-data` on first use. Reuse
that name when recreating the container to keep the SQLite database and bundles.
If you already use `-v "$PWD/data:/data"`, keep that mount and check the
[Docker storage instructions](#docker-storage) before upgrading.

`AUTH_SECRET` signs admin sessions and must be a real random value for any
shared or production instance.

On a new instance, the app redirects to `/setup` until the first admin account
and workspace exist. Copy the setup token from the API startup output
(`docker logs <container>` or `docker compose logs app`). If you supplied
`SETUP_TOKEN`, use that value instead.

### Local development

```bash
# Install dependencies
npm install

# Copy and configure environment
cp .env.example .env.local

# Start API + web development servers
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) for the web app.
In a workspace, click **Load demo bundle** or run `eb upload examples/sample.zip --workspace default` to render the bundled sample immediately.

- Web dev server: `http://localhost:3000` (Vite)
- API dev server: `http://localhost:3001` (proxied as `/api` from the web app)

### First-run setup wizard

The `/setup` wizard appears automatically when an instance has no real admin
or no workspace. It walks through:

1. **Admin** — enter the setup token, username and a password of at least 12 characters.
2. **Storage** — verify the configured local or S3/R2 storage adapter can be read.
3. **Workspace** — create the first workspace slug, name, and optional description.

When an instance has no administrator, the API generates a random token on
startup. Restarting before setup replaces the generated token. Restrict startup
log access or supply a private `SETUP_TOKEN` through the deployment environment
(for example, generate it with `openssl rand -hex 32`). A configured token
stays out of the startup log. Remove it from the deployment after setup.
For automated installs, send `setupToken`, `username` and `password` in the JSON
body of `POST /api/setup/admin`. The first successful registration closes this
endpoint. The database records a fingerprint of the used token so it cannot
be reused after a restart. If no admins remain, remove or rotate the configured
token and restart the API. Use HTTPS for remote setup.

**Upgrade note.** Back up the SQLite database before upgrading. Startup migrates
the schema to version 4 to track used setup tokens. Older server versions reject
this schema, so rolling back also requires restoring the pre-upgrade backup.

The same 12-character minimum applies when admins create local users. Existing
passwords still work. After five failed local logins for one username, the API
returns HTTP 429 with `Retry-After` in seconds. The delay starts at 30 seconds
and doubles after each further failure up to five minutes. Success or 15 minutes
without a failure clears the count.

Anyone who knows a username can keep that account in cooldown by submitting
another wrong password each time the delay expires. Existing sessions keep
working. Each API process tracks failures in memory, so restarting it clears
its counters.

After setup, sign in with the admin account, open **Settings** to create an API
key, then use that key with the `eb` CLI.

### `eb` CLI quickstart

Install the CLI:

```bash
npm install -g evidence-browser-cli
```

Save your server URL and API key locally:

```bash
eb login http://localhost:3000
# API key: eb_...
```

Create and upload a bundle:

```bash
eb bundle create examples/sample-bundle --output /tmp/sample.zip
eb bundle validate /tmp/sample.zip
eb upload /tmp/sample.zip --workspace default --bundle-id sample
```

For CI, skip the local config file and pass credentials through environment
variables:

```bash
EB_URL=https://evidence.example.com \
EB_API_KEY=$EVIDENCE_BROWSER_API_KEY \
eb upload dist/evidence.zip --workspace ci-results --bundle-id "pr-42-run-1"
```

## Environment Variables

### Auth

| Variable | Default | Description |
|----------|---------|-------------|
| `AUTH_SECRET` | `evidence-browser-default-secret-change-me` | Session signing secret (must be explicitly set in production) |
| `SETUP_TOKEN` | generated | One-time credential for the first admin. Leave unset to print a random token in the API startup log. |
| `AUTH_BYPASS` | `false` | Set to `true` only for trusted local or intranet deployments. All requests run as an admin user, `/setup` is skipped, and no login/API key is required. Do not expose an instance with this enabled to an untrusted network. |
| `AUTH_LOCAL_ENABLED` | `true` | Enables built-in username/password login. Set to `false` only when `OIDC_ENABLED=true`; API keys and active OIDC sessions still work. |
| `OIDC_ENABLED` | `false` | Enables OIDC authorization-code login. Requires issuer, client ID, client secret, and redirect URI. |
| `OIDC_ISSUER` | — | OIDC issuer URL used for discovery, for example `https://auth.example.com/application/o/evidence-browser/` for Authentik. |
| `OIDC_CLIENT_ID` | — | Client ID from the OIDC provider. |
| `OIDC_CLIENT_SECRET` | — | Client secret from the OIDC provider. |
| `OIDC_REDIRECT_URI` | — | Public callback URL, for example `https://evidence.example.com/api/auth/oidc/callback`. |
| `OIDC_SCOPES` | `openid profile email` | Space-separated scopes requested during authorization. Include a provider-specific groups scope only when required. |
| `OIDC_GROUPS_CLAIM` | `groups` | Claim name read as the group list. |
| `OIDC_ADMIN_GROUP` | — | Group whose members are synced as Evidence Browser admins. Other OIDC users are synced as `user`. |
| `OIDC_ALLOWED_GROUPS` | — | Optional comma-separated allowlist. When set, users outside every listed group are rejected. |
| `OIDC_AUTO_PROVISION` | `true` | Creates a passwordless local user on first successful OIDC login. |
| `OIDC_LINK_BY_VERIFIED_EMAIL` | `false` | Links a verified OIDC email to an existing local user when no provider identity exists. |
| `OIDC_BUTTON_LABEL` | `Sign in with SSO` | Login page label for the OIDC button. |

### Authentik OIDC setup

Manual sign-off path recorded for issue `#164` against Authentik `2026.8.0`.
The automated CI-compatible OIDC flow uses Dex in
`packages/web/e2e-oidc/oidc-flow.spec.ts`; Authentik remains the first target
IdP for operator setup and manual provider sign-off.

1. In Authentik, create a Property Mapping for the admin group claim if the default `groups` claim is not already suitable:
   - Scope name: `groups`
   - Expression:
     ```python
     return [group.name for group in request.user.ak_groups.all()]
     ```
2. Create an OAuth2/OpenID Provider:
   - Authorization flow: the instance default explicit or implicit consent flow.
   - Client type: Confidential.
   - Redirect URI: `https://<evidence-browser-host>/api/auth/oidc/callback`.
   - Signing key: select the instance default.
   - Scopes: include `openid`, `profile`, `email`, and the `groups` mapping.
3. Create an Application and attach the provider.
4. Assign the Application to the users or groups allowed to sign in.
5. Configure Evidence Browser:
   ```bash
   AUTH_SECRET="$(openssl rand -base64 32)"
   AUTH_LOCAL_ENABLED=false
   OIDC_ENABLED=true
   OIDC_ISSUER=https://<authentik-host>/application/o/<slug>/
   OIDC_CLIENT_ID=<provider-client-id>
   OIDC_CLIENT_SECRET=<provider-client-secret>
   OIDC_REDIRECT_URI=https://<evidence-browser-host>/api/auth/oidc/callback
   OIDC_GROUPS_CLAIM=groups
   OIDC_ADMIN_GROUP=evidence-browser-admins
   OIDC_ALLOWED_GROUPS=evidence-browser-users,evidence-browser-admins
   ```
6. Verify that an `evidence-browser-admins` member lands in `/admin`, and that a user outside `OIDC_ALLOWED_GROUPS` is rejected with the safe login error.

The regression suite also covers the local-login off switch: with
`AUTH_LOCAL_ENABLED=false`, `POST /api/auth/login` returns `403`, the login page
hides username/password fields, OIDC can still issue the normal
`evidence_session` cookie, and API keys remain valid.

Upgrade note: migration v1 rebuilds the `users` table. Back up `evidence.db` before upgrading an existing instance.

### Storage

| Variable | Default | Description |
|----------|---------|-------------|
| `STORAGE_TYPE` | `local` | `local` or `s3` |
| `STORAGE_LOCAL_PATH` | — | Directory path (required when `local`) |
| `S3_BUCKET` | — | Bucket name (required when `s3`) |
| `S3_REGION` | `auto` | AWS region or `auto` for R2 |
| `S3_ENDPOINT` | — | Custom endpoint (e.g. R2: `https://<account>.r2.cloudflarestorage.com`) |
| `S3_ACCESS_KEY_ID` | — | S3 access key |
| `S3_SECRET_ACCESS_KEY` | — | S3 secret key |
| `S3_FORCE_PATH_STYLE` | `false` | Use path-style URLs (for MinIO, etc.) |

### Limits & Cache

| Variable | Default | Description |
|----------|---------|-------------|
| `MAX_BUNDLE_SIZE` | `524288000` (500 MB) | Maximum zip file size |
| `MAX_FILE_COUNT` | `10000` | Maximum files per bundle |
| `MAX_SINGLE_FILE_SIZE` | `104857600` (100 MB) | Maximum single file size |
| `CACHE_TTL_MS` | `1800000` (30 min) | In-memory cache TTL |
| `CACHE_MAX_ENTRIES` | `50` | LRU cache capacity |

### MCP

| Variable | Default | Description |
|----------|---------|-------------|
| `MCP_API_KEY` | — | Optional read-only Bearer token for `/api/mcp` instance auth. Scoped `eb_` API keys are also accepted. If unset, only informational tools are public unless `AUTH_BYPASS=true`. |

## Bundle Format

A bundle is a zip file with a required `manifest.json`:

```
my-bundle.zip
├── manifest.json
├── index.md          # landing page (referenced by manifest)
├── logs/
│   └── output.log
└── screenshots/
    └── step-1.png
```

### manifest.json

```json
{
  "version": 1,
  "title": "PR #42 — Test Results",
  "index": "index.md"
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `version` | number | yes | Bundle format version (use `1`) |
| `title` | string | yes | Displayed as the page title |
| `index` | string | yes | Relative path to the landing file |

Additional fields are allowed and passed through.

### Bundle ID

By default, the server uses the filename without `.zip`. Use `--bundle-id` to
override it. Both forms follow the same rules.

Use 1–128 characters. Start with a lowercase ASCII letter (`a`–`z`) or digit (`0`–`9`).
After that, use only those letters and digits or `.`, `_` and `-`. The server rejects
consecutive dots (`..`), slashes (`/`), backslashes (`\`), NUL bytes and percent-encoded characters.

For example, `org-repo-pr-42-run-1` in workspace `ci-results` opens at
`/w/ci-results/b/org-repo-pr-42-run-1`.

## Storage

### Local Filesystem

```env
STORAGE_TYPE=local
STORAGE_LOCAL_PATH=./data/bundles
```

Place bundles at `{STORAGE_LOCAL_PATH}/{bundleId}.zip`.

### S3 / Cloudflare R2

```env
STORAGE_TYPE=s3
S3_BUCKET=evidence-bundles
S3_REGION=auto
S3_ENDPOINT=https://<account>.r2.cloudflarestorage.com
S3_ACCESS_KEY_ID=...
S3_SECRET_ACCESS_KEY=...
```

Upload bundles with key `{bundleId}.zip`.

## AI Agent Integration

### llm.txt

```
GET /llm.txt
```

Returns the same plain-text guide as the MCP resource `evidence://llm.txt`. It describes the bundle format, storage configuration, upload instructions, size limits, and available API endpoints.

The guide is public by default. Anonymous callers see the storage type. Only callers with MCP read access see the local path or S3 configuration. When `MCP_API_KEY` is set, send `Authorization: Bearer <token>` with the instance key or a valid scoped `eb_` API key. `AUTH_BYPASS=true` disables this check.

### MCP Server

Evidence Browser exposes an [MCP](https://modelcontextprotocol.io) server via Streamable HTTP:

```
POST /api/mcp
Accept: application/json, text/event-stream
Authorization: Bearer <MCP_API_KEY>   # only if MCP_API_KEY is set
```

The endpoint also accepts `Authorization: Bearer <eb_...>` scoped API keys. Read tools
require a `read`, `upload`, or `admin` scoped API key; `create_upload_url` requires
`upload` or `admin`. `MCP_API_KEY` is read-only instance access and cannot mint upload
URLs. If `MCP_API_KEY` is unset, unauthenticated callers can use informational tools only.

Available tools:

| Tool | Description |
|------|-------------|
| `get_bundle_schema` | Returns manifest.json schema and zip structure |
| `get_storage_info` | Anonymous callers receive only the storage type. Read access adds the local path or S3 bucket, region, endpoint and path style. |
| `get_upload_instructions` | Step-by-step upload instructions for the current storage |
| `list_workspaces` | Lists available workspaces |
| `list_bundles` | Lists bundles in a workspace, optionally filtered by uploader, time range, and limit |
| `create_upload_url` | Mints a short-lived signed multipart upload URL for upload/admin scoped callers |
| `get_bundle_overview` | Returns bundle metadata, manifest, file tree, and inline index file content |
| `get_bundle_tree` | Returns the file tree for one bundle |
| `read_bundle_file` | Reads one text file up to 256 KB; binary or oversized files return metadata plus a web URL |

Test with MCP Inspector:

```bash
npx @modelcontextprotocol/inspector http://localhost:3000/api/mcp
```

## API Reference

All endpoints require authentication unless `AUTH_BYPASS=true` is explicitly enabled. `AUTH_BYPASS=true` is intended only for trusted local or intranet deployments: it skips `/setup`, treats every request as admin, and logs a startup warning. Do not expose a bypass-enabled instance to an untrusted network.
Use the workspace slug for `{ws}` and a valid [bundle ID](#bundle-id) for `{bundleId}`. Each occupies one URL path segment.

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/w/{ws}` | Workspace bundle list page |
| `GET` | `/w/{ws}/b/{bundleId}` | Bundle landing page |
| `GET` | `/w/{ws}/b/{bundleId}/f?path={filePath}` | File viewer |
| `GET` | `/api/w` | List workspaces (JSON) |
| `GET` | `/api/w/{ws}` | Workspace details (JSON) |
| `GET` | `/api/w/{ws}/bundle` | List workspace bundles (JSON) |
| `POST` | `/api/w/{ws}/bundle` | Upload a bundle |
| `GET` | `/api/w/{ws}/bundles/{bundleId}/meta` | Bundle manifest + file tree (JSON) |
| `GET` | `/api/w/{ws}/bundles/{bundleId}/tree` | File tree only (JSON) |
| `GET` | `/api/w/{ws}/bundles/{bundleId}/file?path={filePath}` | Raw file content |
| `GET` | `/api/w/{ws}/bundles/{bundleId}/preview?path={htmlFilePath}` | Sandboxed HTML preview |
| `GET` | `/llm.txt` | LLM integration guide (plain text) |
| `POST` | `/api/mcp` | MCP Streamable HTTP endpoint |

## Deployment

### Docker

If you previously mounted `./data`, [keep your existing mount](#docker-storage)
before starting Compose to avoid seeing a fresh setup screen.

```bash
AUTH_SECRET="$(openssl rand -base64 32)" docker compose up
```

Compose builds the local image and maps port 3000. Keep the same random
`AUTH_SECRET` across restarts to preserve signed sessions.

#### Avoiding 503s during replacement

Compose publishes a single backend on port 3000. When it is replaced, the old
server stops accepting connections on SIGTERM. Its successor opens the port
after cache cleanup, database migrations and setup initialization. A proxy
with no available backend can return 503 during this gap. A proxy that waits
for Docker health can also keep traffic out until the next successful probe.

In a local replacement, the listener gap was about 0.6 s. Waiting for
Docker health extended it to about 5.6 s with the default startup interval.
The image now checks every second during the 10 s startup period
([Docker Engine 25+](https://docs.docker.com/reference/dockerfile/#healthcheck)).
Docker reported healthy after 1.53 s in the repeat test. The normal interval
remains 30 s. If brief failures are acceptable, a single backend may suffice.

**Keep one owner of `/data` during replacement.** Overlapping versions are
not verified as safe. SQLite WAL supports multiple processes on one host,
but the migration version is read before the transaction and the running
server may still expect the old schema. Database updates and ZIP writes
are separate operations. [Coolify rolling updates](https://coolify.io/docs/applications/deployments/rolling-updates)
overlap containers. They do not document a queue for a stop-first rollout.

If requests must wait through the gap, keep the proxy running separately.
For example, this [Caddy](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy)
snippet retries connections to the Compose service on a shared Docker network:

```caddyfile
reverse_proxy app:3000 {
    lb_try_duration 8s
    lb_try_interval 100ms
}
```

With Caddy 2.11.9 connecting directly to `app:3000`, all 38 health probes
sent 100 ms apart returned 200 during the repeat test (626 ms maximum
latency). This covers connection failures. An intermediate proxy returning
HTTP 503, a longer outage or a client timeout can still cause failures.

Build or pull first. Pause new uploads and drain active requests before
SIGTERM because the server allows 10 s for shutdown. Stop the old container,
then start its replacement with the same volume and secret. If uploads
must continue arriving, use an ingress that can hold new requests before
forwarding until the replacement is reachable and `GET /api/health` returns
200. Size the queue for peak arrivals and stay within client deadlines.
Never replay an upload that may already have reached the old server.

To verify in staging, send `GET /api/health` through ingress every second or
faster, even while earlier requests are pending. Record status, connection
errors and latency from before shutdown through recovery. Compare failures
with the old server's `server_shutdown`, the new `server_start`, Docker
health history and proxy backend changes. All probes should return 200.

#### Docker storage

Compose stores the SQLite database and bundles in the project’s `evidence-data`
volume. This is separate from the Quick Start volume. Reuse the same Compose
project name and avoid `docker compose down -v`, which deletes the volume.

**Upgrading from `./data`?** The new volume starts empty. Docker leaves your
existing files in place. To keep using them, add this to
`docker-compose.override.yml` beside `docker-compose.yml` before starting Compose:

```yaml
services:
  app:
    volumes:
      - ./data:/data
```

For a new bind mount on Linux, create the directory before starting Docker:

```bash
mkdir data
sudo chown 1001 data
```

Docker can otherwise create a root-owned directory. The container runs as
`appuser` (UID 1001), which needs write access to the directory, database
and bundles. Check permissions on existing files before restarting.

### Node.js

For a local Node production build without Docker:

```bash
npm run build
export AUTH_SECRET="$(openssl rand -base64 32)"
npm run start
```

`npm run start` runs the API in production mode and refuses to start with a
missing, blank, or default `AUTH_SECRET`. Generate the secret once and store it
securely for reuse across restarts. Changing it invalidates existing sessions.
Session cookies carry the `Secure` flag, so use HTTPS for remote access.
For local development, use `npm run dev`.

`npm run build` compiles:

- `packages/shared` (shared types/utilities)
- `packages/api` (Hono API server)
- `packages/web` (Vite SPA)

The API serves `packages/web/dist` by default. To serve the SPA from another directory, set `STATIC_ROOT` to its absolute path. With `npm run start`, relative paths resolve from `packages/api`.

## Tech Stack

- [Hono](https://hono.dev) (Node server + API routes)
- [React 19](https://react.dev)
- [Vite 8](https://vite.dev) (web app build/dev server)
- [Tailwind CSS 4](https://tailwindcss.com)
- [Shiki](https://shiki.style) (Syntax highlighting)
- [MCP SDK](https://github.com/modelcontextprotocol/typescript-sdk) (AI agent integration)

## License

![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)

This project is licensed under the MIT License. See [LICENSE](LICENSE) for details.
