# Evidence Browser CLI (`eb`)

## 개요

`eb`는 Evidence Browser 서버와 통신하는 커맨드라인 도구입니다.
CI 파이프라인과 AI 에이전트가 evidence bundle을 만들고, 검증하고,
업로드하고, 이후 필요한 파일을 다시 조회할 수 있게 합니다.

현재 CLI는 서버 API만 사용합니다. 인증은 브라우저 세션 쿠키가 아니라
Evidence Browser API key로 처리합니다.

---

## 설치

```bash
npm install -g evidence-browser-cli
```

개발 체크아웃에서는 workspace 스크립트로 빌드하거나 실행할 수 있습니다.

```bash
npm install
npm run build:cli
node packages/cli/dist/bin.js --help
```

---

## 인증과 설정

### API key

1. 브라우저에서 Evidence Browser에 로그인합니다.
2. Settings/API Keys 화면에서 API key를 생성합니다.
3. CLI에서 `eb login <url>`을 실행하고 API key를 입력합니다.

```bash
eb login https://evidence.example.com
# API key: eb_...
```

`eb login`은 입력한 key를 검증한 뒤 로컬 설정 파일에 저장합니다.

### 설정 파일

기본 저장 위치:

```text
~/.config/evidence-browser/config.json
```

내용:

```json
{
  "url": "https://evidence.example.com",
  "apiKey": "eb_..."
}
```

`XDG_CONFIG_HOME`이 설정되어 있으면
`$XDG_CONFIG_HOME/evidence-browser/config.json`을 사용합니다.

### 우선순위

서버 URL과 API key는 다음 순서로 결정됩니다. 앞의 값이 뒤의 값을
덮어씁니다.

1. 명령 플래그: `--url`, `--api-key`
2. 환경변수: `EB_URL`, `EB_API_KEY`
3. 로컬 설정 파일: `config.json`

### CI 환경변수

| 변수 | 설명 |
|------|------|
| `EB_URL` | Evidence Browser 서버 URL |
| `EB_API_KEY` | `read`, `upload`, 또는 `admin` scope를 가진 API key |

예시:

```bash
EB_URL=https://evidence.example.com \
EB_API_KEY=$EVIDENCE_BROWSER_API_KEY \
eb upload dist/evidence.zip --workspace ci-results --bundle-id "pr-42-run-1"
```

---

## 빠른 시작

```bash
eb login https://evidence.example.com
eb bundle create ./evidence --output dist/evidence.zip
eb bundle validate dist/evidence.zip
eb upload dist/evidence.zip --workspace ci-results --bundle-id "pr-42-run-1"
```

서버에 이미 ZIP bundle이 있으면 생성 단계 없이 바로 업로드할 수 있습니다.

```bash
eb upload report.zip --workspace default
```

---

## 명령 레퍼런스

### `eb login [url] [--api-key-stdin]`

서버 URL과 API key를 저장합니다. `url`을 생략하면 프롬프트로 입력받습니다.

```bash
eb login https://evidence.example.com
```

The hidden prompt trims trailing newlines from pasted keys. For a non-interactive login,
pass the server URL and pipe one key to `--api-key-stdin`. Both modes validate and
save the key locally. Piped login omits the key from the output.

```bash
printf '%s' "$EB_API_KEY" | eb login https://evidence.example.com --api-key-stdin
```

### `eb logout`

저장된 로컬 설정 파일을 삭제합니다.

```bash
eb logout
```

### `eb whoami`

현재 설정된 서버 URL, masked API key, 설정 파일 경로, 인증 상태를 출력합니다.
서버에 연결해 key가 유효한지도 확인합니다.

```bash
eb whoami [--url <url>] [--api-key <key>]
```

---

## Upload

### `eb upload <file>`

ZIP bundle을 워크스페이스에 업로드합니다. 이것이 구현된 업로드 명령입니다.
`eb bundle upload` 하위 명령은 없습니다.

```bash
eb upload <file> --workspace <slug> [--bundle-id <id>] [--replace] [--url <url>] [--api-key <key>]
```

| 옵션 | 설명 |
|------|------|
| `--workspace <slug>` | 업로드 대상 워크스페이스 slug |
| `--bundle-id <id>` | 번들 ID를 파일명 대신 명시 |
| `--url <url>` | 서버 URL override |
| `--api-key <key>` | API key override |

```bash
eb upload report.zip --workspace ci-results
eb upload report.zip --workspace ci-results --bundle-id "pr-42-run-1" --replace
```

By default, uploading an existing ID fails. With `--replace`, the server validates and
stores the ZIP before switching the existing bundle to the new content. Anyone with
an active share link can see the new content. A failed replacement leaves the old
content available. A missing ID creates a bundle as usual.

If the response is lost, the switch may already have happened. Check
`eb bundle info ci-results pr-42-run-1` on the same server and inspect the viewer
before retrying.

업로드 성공 시 bundle ID와 viewer URL을 출력합니다.

---

## Bundle

### `eb bundle create <dir>`

디렉터리를 bundle ZIP으로 패키징합니다.

```bash
eb bundle create <dir> [--output <file>] [--title <title>] [--index <path>]
```

| 옵션 | 설명 |
|------|------|
| `--output`, `-o` | 출력 ZIP 경로 |
| `--title <title>` | 생성할 `manifest.json`의 title |
| `--index <path>` | 생성할 `manifest.json`의 index 파일 |

디렉터리에 `manifest.json`이 이미 있으면 그대로 사용합니다. 없으면 CLI가
`version`, `title`, `index`를 가진 manifest를 생성합니다. `--index`가 없으면
루트 `index.md`, 그 다음 첫 번째 Markdown 파일을 찾습니다.

```bash
eb bundle create ./report --output dist/report.zip --title "PR #42 evidence"
```

### `eb bundle validate <file>`

서버 연결 없이 로컬 bundle ZIP을 검증합니다.

```bash
eb bundle validate report.zip
```

검증 항목:

- ZIP 파일 존재와 확장자
- `manifest.json` 존재와 JSON 파싱
- `version`, `title`, `index` 필수 필드
- `index`가 가리키는 파일 존재

### `eb bundle list <workspace>`

워크스페이스의 bundle 목록을 JSON으로 출력합니다.

```bash
eb bundle list ci-results
```

### `eb bundle info <workspace> <bundleId>`

bundle manifest와 파일 트리 metadata를 JSON으로 출력합니다.

```bash
eb bundle info ci-results pr-42-run-1
```

### `eb bundle tree <workspace> <bundleId>`

bundle 파일 트리를 터미널 tree 형식으로 출력합니다.

```bash
eb bundle tree ci-results pr-42-run-1
```

### `eb bundle download <workspace> <bundleId>`

bundle 내부 파일 하나를 stdout으로 출력합니다.

```bash
eb bundle download ci-results pr-42-run-1 --file logs/app.log > app.log
```

| 옵션 | 설명 |
|------|------|
| `--file <path>` | bundle 내부 파일 경로 |

### `eb bundle delete <workspace> <bundleId>`

bundle을 삭제합니다. 기본적으로 확인 프롬프트를 띄웁니다.

```bash
eb bundle delete ci-results pr-42-run-1
eb bundle delete ci-results pr-42-run-1 --force
```

---

## Workspace

### `eb workspace list`

워크스페이스 목록을 JSON으로 출력합니다.

```bash
eb workspace list
```

### `eb workspace create <slug> <name>`

워크스페이스를 생성합니다.

```bash
eb workspace create ci-results "CI Results" --description "Pull request evidence"
```

### `eb workspace update <slug>`

워크스페이스 이름이나 설명을 수정합니다. `--name` 또는 `--description` 중
하나는 필요합니다.

```bash
eb workspace update ci-results --name "CI Evidence"
eb workspace update ci-results --description "Nightly and PR runs"
```

### `eb workspace delete <slug>`

워크스페이스와 그 bundle을 삭제합니다. 기본적으로 확인 프롬프트를 띄웁니다.

```bash
eb workspace delete ci-results
eb workspace delete ci-results --force
```

---

## API key

### `eb api-key list`

현재 사용자 API key 목록을 JSON으로 출력합니다.

```bash
eb api-key list
```

Admin key로 모든 사용자의 key를 보려면 `--admin`을 사용합니다.

```bash
eb api-key list --admin
```

### `eb api-key create <name>`

API key를 생성합니다. scope는 `read`, `upload`, `admin` 중 하나입니다.

```bash
eb api-key create ci-uploader --scope upload
eb api-key create automation-admin --scope admin
```

응답에는 다시 볼 수 없는 원문 key와 저장된 record가 포함됩니다.

### `eb api-key delete <keyId>`

API key를 삭제합니다.

```bash
eb api-key delete key_123
```

---

## Bundle ID와 URL

If you omit `--bundle-id`, the server uses the filename without `.zip`.
The same rules apply to both explicit and filename-derived IDs.

Use 1–128 characters. Start with a lowercase ASCII letter (`a`–`z`) or digit (`0`–`9`).
After that, use only those letters and digits or `.`, `_` and `-`. The server rejects
consecutive dots (`..`), slashes (`/`), backslashes (`\`), NUL bytes and percent-encoded characters.

Use hyphens to separate the organization, repository, pull request and run number.

```bash
eb upload report.zip --workspace ci-results --bundle-id "org-repo-pr-42-run-1"
```

---

## GitHub Actions 예시

```yaml
- name: Upload evidence bundle
  env:
    EB_URL: ${{ secrets.EVIDENCE_BROWSER_URL }}
    EB_API_KEY: ${{ secrets.EVIDENCE_BROWSER_API_KEY }}
  run: |
    eb bundle create .evidence/current --output dist/evidence.zip
    eb bundle validate dist/evidence.zip
    eb upload dist/evidence.zip \
      --workspace ci-results \
      --bundle-id "pr-${{ github.event.pull_request.number }}-run-${{ github.run_number }}"
```

---

## curl 대비

```bash
curl -X POST "$EB_URL/api/w/ci-results/bundle" \
  -H "Authorization: Bearer $EB_API_KEY" \
  -F "file=@report.zip" \
  -F "bundleId=pr-42-run-1"
```

동일한 업로드를 CLI로 실행하면 다음과 같습니다.

```bash
eb upload report.zip --workspace ci-results --bundle-id pr-42-run-1
```

---

## MCP endpoint와의 관계

CLI는 로컬 파일 시스템을 직접 다루는 자동화 표면입니다. 원격 에이전트가
쉘이나 로컬 파일 접근 없이 Evidence Browser와 통신해야 하면 서버의
Streamable HTTP MCP endpoint를 사용할 수 있습니다.

```text
POST /api/mcp
```

MCP endpoint는 다음 기능을 제공합니다.

- scope별 tool 접근 제어: read tool은 `read`, `upload`, `admin` API key에서
  동작하고, `create_upload_url`은 `upload` 또는 `admin` scope가 필요합니다.
- `MCP_API_KEY`는 read-only instance access입니다. `MCP_API_KEY`가 설정되지 않은
  instance에서는 인증 없는 caller도 informational tool만 사용할 수 있습니다.
- `create_upload_url`: 짧게 만료되는 signed capability URL을 발급해 기존
  multipart upload pipeline으로 bundle을 업로드합니다.
- `get_bundle_overview`, `get_bundle_tree`, `read_bundle_file`: 에이전트가
  이전 bundle의 metadata, file tree, text file 내용을 MCP만으로 조회합니다.
- `list_bundles`: uploader, ISO-8601 시간 범위, limit filter를 지원합니다.

MCP guide는 서버의 `GET /llm.txt` 또는 MCP resource `evidence://llm.txt`에서
확인할 수 있습니다.

---

## 종료 코드

현재 구현은 실패 시 `stderr`에 오류를 출력하고 `1`로 종료합니다. 성공 시
`0`으로 종료합니다.
