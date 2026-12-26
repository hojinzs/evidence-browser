# @evidence-browser/api

## 0.3.0

### Patch Changes

- 7bbb7bc: Limit anonymous MCP storage information to the backend type in `get_storage_info` and the upload guide. Callers with read access retain the configured storage details.
- c682a71: Clarify which MCP tools allow anonymous access and which API key scopes allow bundle reads and uploads in the integration guide.
- 3174477: Update production dependencies to address security advisories in HTTP handling, MCP requests, schema validation, and serialization.
- f965f19: Serve the plain-text MCP guide at `GET /llm.txt` with the same access checks in production and local development.
- 13cf512: Replace bundles in one upload while keeping existing share links. The CLI explains how to check an unconfirmed replacement and accepts pasted login keys with trailing newlines.
- fc7201c: Run the built API in production mode with `npm run start`. Startup rejects a missing, blank, or default `AUTH_SECRET`, and session cookies carry the `Secure` flag.

  Docker already runs in production mode. If your Docker deployment uses an empty or whitespace-only `AUTH_SECRET`, set a non-blank secret before upgrading or the container will fail to start.

- cd73e0b: Require a one-time token for first-admin setup and at least 12 characters for new local passwords. Use the token from API startup logs or provide `SETUP_TOKEN`. Repeated failed logins now return HTTP 429 with a retry delay.

  Back up SQLite before upgrading. Schema version 4 records used token fingerprints and requires restoring the backup to roll back.

- 22ada83: Prevent concurrent reads of a new or expired bundle from returning incomplete files. Failed extractions now clean up partial files before retrying.
- 9ca2a2c: Report the data directory and server UID when startup fails due to directory permissions. Docker Quick Start and Compose now use named volumes. Existing Compose installations should keep their `./data` bind mount using the README override.
- Updated dependencies [3174477]
  - @evidence-browser/shared@0.3.0

## 0.2.1

### Patch Changes

- f27d3fa: Add OIDC start/callback authentication routes, identity resolution, and the local-login off switch for issue #166.
- c9b7e42: Verify Evidence Browser OIDC login against a containerized Dex provider for issue #168, and update generated auth guidance to describe optional OIDC SSO alongside local sessions and API keys.
- 3f70575: Run the Docker image on Node.js 24 (the active LTS line) instead of end-of-life Node.js 20, so rebuilds pick up Node security releases such as the 2026-10-21 one (24.22.1).
- d6b2727: Harden OIDC verification for issue #164 by asserting failed callbacks clear the signed transaction cookie and documenting the Authentik/Dex sign-off path.
  - @evidence-browser/shared@0.2.1

## 0.2.0

### Minor Changes

- 327c36e: 마지막 이미지 릴리즈(2026-05-25) 이후 누적된 앱 변경분을 릴리즈합니다.

  - MCP: API 키 스코프 적용, 서명된 업로드 URL 발급
  - API: SQLite 마이그레이션 러너 도입, 런타임 라이프사이클 강화, 런타임 상수·인증 스코프 처리 일원화
  - 보안: 번들 조회를 DB 경유로 제한, ZIP 검증 입력 크기 제한, 빈 번들 ID 거부, markdown src 허용 목록 복구
  - Web: SPA 에러 폴백 추가, 번들 업로드 API 통합, 파일 트리 props 정리
  - 빌드: 내부 `@evidence-browser/shared` 의존성을 `file:` 대신 semver 레인지로 표기

### Patch Changes

- Updated dependencies [327c36e]
  - @evidence-browser/shared@0.2.0
