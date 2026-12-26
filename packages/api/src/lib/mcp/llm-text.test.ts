import { afterEach, describe, expect, it } from "vitest";
import { resetEnv } from "@/config/env";
import type { Bundle } from "@evidence-browser/shared/api/types";
import { generateLlmText, serializeBundleFileRead, serializeBundleOverview } from "./llm-text";

const ORIGINAL_ENV = { ...process.env };

function restoreEnv() {
  process.env = { ...ORIGINAL_ENV };
  resetEnv();
}

describe("generateLlmText", () => {
  afterEach(() => {
    restoreEnv();
  });

  it("serializes deterministic local storage guidance from env", () => {
    process.env.STORAGE_TYPE = "local";
    process.env.STORAGE_LOCAL_PATH = "/tmp/evidence-bundles";
    process.env.MAX_BUNDLE_SIZE = String(64 * 1024 * 1024);
    process.env.MAX_SINGLE_FILE_SIZE = String(8 * 1024 * 1024);
    process.env.MAX_FILE_COUNT = "42";
    delete process.env.MCP_API_KEY;
    resetEnv();

    expect(generateLlmText({ includeStorageDetails: true })).toBe(`# Evidence Browser — LLM Integration Guide

Evidence Browser is a viewer for structured evidence bundles (zip files) organized in workspaces.
AI agents and CI pipelines use it to publish test results, reports, and artifacts.

---

## Bundle Format

A bundle is a .zip file:

  {bundleId}.zip
  ├── manifest.json        (REQUIRED)
  └── {any files/dirs}     (at least the index file is required)

### manifest.json

  {
    "version": 1,          // number, required
    "title": "string",     // string, required — displayed as page title
    "index": "index.md"    // string, required — path to landing file
  }

---

## Workspaces

Bundles are organized into workspaces (logical groups).
Each workspace has a slug used in URLs and storage keys.

  New uploads use {workspace-slug}/{bundleId}~{uuid}.zip. Use the bundle ID for API requests.

---

## Storage

Storage Type: local
Local Path: /tmp/evidence-bundles

---

## How to Upload

### API Upload (recommended for CI/agents)

  POST /api/w/{workspace-slug}/bundle
  Content-Type: multipart/form-data
  Authorization: Bearer eb_...

  Form fields:
    file:     .zip file (required)
    bundleId: custom ID (optional, defaults to filename without .zip)

  Example (curl with EB_API_KEY set to an upload-scoped key):
    curl -X POST http://localhost:3000/api/w/my-workspace/bundle \\
      -H "Authorization: Bearer $EB_API_KEY" \\
      -F "file=@bundle.zip" \\
      -F "bundleId=pr-42-run-1"

### Manual Upload

Use the web UI at /w/{workspace-slug} — drag and drop a .zip file.

---

## Authentication

Evidence Browser uses local password auth and optional OIDC SSO.
Password login: POST /api/auth/login with { "username", "password" }
OIDC login: GET /api/auth/oidc/start, then provider callback.
Both paths set an evidence_session cookie. API keys remain valid for automation.

---

## Size Limits

  Max bundle size:      64 MB
  Max single file:      8 MB
  Max files per bundle: 42

---

## URLs

  Dashboard:      GET /
  Workspace:      GET /w/{workspace-slug}
  Bundle:         GET /w/{workspace-slug}/b/{bundleId}
  File:           GET /w/{workspace-slug}/b/{bundleId}/f?path={filePath}

---

## REST API

  GET  /api/w                                         List workspaces
  POST /api/w                                         Create workspace (admin)
  GET  /api/w/{ws}/bundle                             List bundles
  POST /api/w/{ws}/bundle                             Upload bundle (upload or admin API key, or admin session)
  GET  /api/w/{ws}/bundles/{bundleId}/meta            Manifest + tree
  GET  /api/w/{ws}/bundles/{bundleId}/tree            File tree
  GET  /api/w/{ws}/bundles/{bundleId}/file?path=      Raw file

---

## MCP Endpoint

  POST /api/mcp
  Protocol: MCP Streamable HTTP (stateless)
  Auth: Anonymous access is limited to the discovery tools and guide below.
  Send keys as Authorization: Bearer <key>. Auth bypass grants access to all tools.

  Discovery tools and guide:
    evidence://llm.txt       — This guide (MCP resource)
    get_bundle_schema        — Manifest schema + zip structure
    get_storage_info         — Storage type only for anonymous callers; read access adds the local path or S3 bucket, region, endpoint and path style
    get_upload_instructions  — This guide

  Read tools (read, upload, or admin eb_ API key or the configured MCP_API_KEY):
    list_workspaces          — All workspaces
    list_bundles             — Bundles in a workspace; optional uploadedBy/since/until/limit filters
    get_bundle_overview      — Manifest, upload metadata, file tree, and inline index file content
    get_bundle_tree          — File tree for one bundle
    read_bundle_file         — Inline text file read up to 256 KB; binary/oversized files return metadata + URL

  Upload tool (upload or admin eb_ API key):
    create_upload_url        — Short-lived signed multipart upload URL
`);
  });

  it("serializes s3 guidance without leaking storage credentials", () => {
    process.env.STORAGE_TYPE = "s3";
    process.env.S3_BUCKET = "evidence-ci";
    process.env.S3_REGION = "us-west-2";
    process.env.S3_ENDPOINT = "https://s3.example.test";
    process.env.S3_FORCE_PATH_STYLE = "true";
    process.env.S3_ACCESS_KEY_ID = "AKIA_TEST_SHOULD_NOT_LEAK";
    process.env.S3_SECRET_ACCESS_KEY = "secret-should-not-leak";
    process.env.MCP_API_KEY = "mcp-secret";
    process.env.MAX_BUNDLE_SIZE = String(500 * 1024 * 1024);
    process.env.MAX_SINGLE_FILE_SIZE = String(100 * 1024 * 1024);
    process.env.MAX_FILE_COUNT = "10000";
    resetEnv();

    const text = generateLlmText({ includeStorageDetails: true });

    expect(text).toContain(`Storage Type: s3
S3 Bucket: evidence-ci
S3 Region: us-west-2
S3 Endpoint: https://s3.example.test
S3 Force Path Style: true`);
    expect(text).toContain("  Auth: Every request requires MCP_API_KEY or a valid eb_ API key.");
    expect(text).toContain("Max files per bundle: 10,000");
    expect(text).not.toContain("AKIA_TEST_SHOULD_NOT_LEAK");
    expect(text).not.toContain("secret-should-not-leak");
    expect(text).not.toContain("mcp-secret");
  });
});

describe("bundle MCP serializers", () => {
  it("serializes bundle metadata timestamps as UTC ISO-8601", () => {
    const bundle = {
      bundle_id: "run-1",
      title: "Run 1",
      uploader_username: "qa-agent",
      created_at: "2026-08-10 00:00:00",
      size_bytes: 512,
    } as Bundle;

    const text = serializeBundleOverview({
      workspace: "qa",
      bundle,
      manifest: { version: 1, title: "Run 1", index: "index.md" },
      tree: [{ name: "index.md", path: "index.md", type: "file" }],
      indexFile: {
        inline: true,
        path: "index.md",
        sizeBytes: 7,
        detectedType: "markdown",
        mimeType: "text/markdown",
        content: "# Run 1",
      },
    });

    expect(text).toContain('"createdAt": "2026-08-10T00:00:00.000Z"');
  });

  it("uses a longer fence when inline file content contains triple backticks", () => {
    const text = serializeBundleFileRead({
      workspace: "qa",
      bundleId: "run-1",
      file: {
        inline: true,
        path: "index.md",
        sizeBytes: 30,
        detectedType: "markdown",
        mimeType: "text/markdown",
        content: "before\n```ts\nconst ok = true;\n```\nafter",
      },
    });

    expect(text).toContain("````\nbefore\n```ts\nconst ok = true;\n```\nafter\n````");
  });
});
