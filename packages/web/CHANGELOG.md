# @evidence-browser/web

## 0.3.0

### Minor Changes

- 05900eb: Search workspaces by name or slug and bundles by title or ID. The home header now shows Workspaces once and omits the inactive Bundles label.

### Patch Changes

- 420b49a: Keep admin content near the top of small screens with a compact navigation selector. Enlarge touch targets for icon buttons and Quick Links, and make small labels easier to read.
- a186145: Show bundle IDs, sizes and upload dates on mobile workspace rows and allow titles to wrap to two lines.
- 3174477: Update production dependencies to address security advisories in HTTP handling, MCP requests, schema validation, and serialization.
- f965f19: Serve the plain-text MCP guide at `GET /llm.txt` with the same access checks in production and local development.
- e2df943: Match composed and decomposed Korean text in workspace and bundle searches. Show bundle IDs on desktop and workspace slugs on cards, and wrap long slugs in the admin table.
- 71ae19f: Remove the floating TanStack Router devtools button and its JavaScript from production builds while keeping it available in development.
- f626fd0: Keep names readable in settings and admin tables and allow horizontal scrolling to reach row actions on narrow screens.
- cd73e0b: Require a one-time token for first-admin setup and at least 12 characters for new local passwords. Use the token from API startup logs or provide `SETUP_TOKEN`. Repeated failed logins now return HTTP 429 with a retry delay.

  Back up SQLite before upgrading. Schema version 4 records used token fingerprints and requires restoring the backup to roll back.

- 41f24f8: Keep row actions visible without horizontal scrolling on desktop settings and admin pages.
- 13a9c8c: Keep workspace links open on reload and after sign-in. Show a clear message when the requested workspace does not exist.
- Updated dependencies [3174477]
  - @evidence-browser/shared@0.3.0

## 0.2.1

### Patch Changes

- 3e2606d: Add config-driven login rendering for issue #167 so deployments can expose OIDC SSO, local login, or both from `/api/auth/config`.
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
