import fs from "fs";
import { createRequire } from "module";
import path from "path";
import { formatZipError } from "./output";
import type { ApiKeyScope, Manifest, TreeNode } from "../vendor/shared";

export type { ApiKeyScope, Manifest, TreeNode } from "../vendor/shared";

export interface ServerRequestOptions {
  url: string;
  apiKey: string;
}

export interface BundleSummary {
  id: string;
  bundle_id: string;
  workspace_id: string;
  title: string | null;
  storage_key: string;
  size_bytes: number | null;
  uploaded_by: string;
  created_at: string;
  uploader_username: string;
}

export interface WorkspaceSummary {
  id: string;
  slug: string;
  name: string;
  description: string;
  created_by: string;
  created_at: string;
  updated_at: string;
  bundle_count?: number;
}

export interface ApiKeySummary {
  id: string;
  name: string;
  key_prefix: string;
  user_id: string;
  scope: ApiKeyScope;
  expires_at: string | null;
  last_used_at: string | null;
  created_at: string;
}

export interface AdminApiKeySummary extends ApiKeySummary {
  username: string;
}

export interface BundleMeta {
  manifest: Manifest;
  tree: TreeNode[];
}

export interface UploadOptions {
  filePath: string;
  workspace: string;
  bundleId?: string;
  replace?: boolean;
  url: string;
  apiKey: string;
}

export interface UploadResult {
  bundleId: string;
}

export interface BundleRequestOptions extends ServerRequestOptions {
  workspace: string;
  bundleId: string;
}

export interface BundleFileRequestOptions extends BundleRequestOptions {
  filePath: string;
}

export interface WorkspaceCreateOptions extends ServerRequestOptions {
  slug: string;
  name: string;
  description?: string;
}

export interface WorkspaceDeleteOptions extends ServerRequestOptions {
  slug: string;
}

export interface WorkspaceUpdateOptions extends ServerRequestOptions {
  slug: string;
  name?: string;
  description?: string;
}

export interface ApiKeyCreateOptions extends ServerRequestOptions {
  name: string;
  scope: ApiKeyScope;
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = "ApiError";
  }
}

interface SharedHelpers {
  isValidBundleId(id: string): boolean;
  apiBundleUrl(
    workspace: string,
    bundleId: string,
    endpoint: "meta" | "tree" | "file" | "preview"
  ): string;
}

const nodeRequire = createRequire(__filename);

function loadSharedHelpers(): SharedHelpers {
  const candidates = ["../vendor/shared", "@evidence-browser/shared"];

  for (const candidate of candidates) {
    try {
      const shared = nodeRequire(candidate) as Partial<SharedHelpers>;
      if (typeof shared.apiBundleUrl === "function" && typeof shared.isValidBundleId === "function") {
        return { apiBundleUrl: shared.apiBundleUrl, isValidBundleId: shared.isValidBundleId };
      }
    } catch (err) {
      const code = typeof err === "object" && err !== null && "code" in err ? err.code : undefined;
      if (code !== "MODULE_NOT_FOUND") {
        throw err;
      }
    }
  }

  throw new Error("Shared bundle module is not available");
}

let sharedHelpers: SharedHelpers | null = null;

function getSharedHelpers(): SharedHelpers {
  sharedHelpers ??= loadSharedHelpers();
  return sharedHelpers;
}

function buildEndpoint(baseUrl: string, apiPath: string): string {
  return `${baseUrl.replace(/\/$/, "")}${apiPath}`;
}

function bundleApiPath(
  opts: BundleRequestOptions,
  endpoint: "meta" | "tree" | "file" | "preview"
): string {
  return getSharedHelpers().apiBundleUrl(
    encodeURIComponent(opts.workspace),
    encodeURIComponent(opts.bundleId),
    endpoint
  );
}

async function parseErrorResponse(res: Response): Promise<{ message: string; structured: boolean }> {
  const text = await res.text().catch(() => "");
  if (!text) {
    return { message: res.statusText, structured: false };
  }

  try {
    const json = JSON.parse(text) as { error?: string } | null;
    if (typeof json?.error === "string" && json.error) {
      return { message: json.error, structured: true };
    }
  } catch {
    // Fall through to the raw body text below.
  }

  return { message: text, structured: false };
}

function networkReason(error: unknown, depth = 0): string | undefined {
  if (!error || typeof error !== "object" || depth > 5) return;
  const code = "code" in error ? error.code : error instanceof Error ? error.message : undefined;
  switch (code) {
    case "ECONNREFUSED": return "connection refused";
    case "ECONNRESET": return "connection reset";
    case "ENOTFOUND":
    case "EAI_AGAIN": return "could not resolve hostname";
    case "ETIMEDOUT":
    case "UND_ERR_CONNECT_TIMEOUT": return "connection timed out";
    case "ENETUNREACH":
    case "EHOSTUNREACH": return "host unreachable";
  }
  // Node may aggregate failed IPv4 and IPv6 connection attempts.
  if ("errors" in error && Array.isArray(error.errors)) {
    for (const child of error.errors) {
      const reason = networkReason(child, depth + 1);
      if (reason) return reason;
    }
  }
  if ("cause" in error) return networkReason(error.cause, depth + 1);
}

async function fetchServer(endpoint: string, init: RequestInit): Promise<Response> {
  let server: URL;
  try {
    server = new URL(endpoint);
  } catch {
    throw new Error("Invalid server URL. Provide an HTTP or HTTPS URL.");
  }
  if (server.protocol !== "http:" && server.protocol !== "https:") {
    throw new Error("Invalid server URL. Provide an HTTP or HTTPS URL.");
  }
  try {
    return await fetch(endpoint, init);
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new Error(`Cannot reach ${server.origin}: ${networkReason(error) ?? "network request failed"}`);
  }
}

async function request(
  apiPath: string,
  opts: ServerRequestOptions,
  init?: RequestInit
): Promise<Response> {
  const headers = new Headers(init?.headers);
  headers.set("Authorization", `Bearer ${opts.apiKey}`);

  const res = await fetchServer(buildEndpoint(opts.url, apiPath), {
    ...init,
    headers,
  });

  if (!res.ok) {
    const { message } = await parseErrorResponse(res);
    throw new ApiError(res.status, `Request failed (${res.status}): ${message}`);
  }

  return res;
}

async function requestJson<T>(
  apiPath: string,
  opts: ServerRequestOptions,
  init?: RequestInit
): Promise<T> {
  const res = await request(apiPath, opts, init);
  return res.json() as Promise<T>;
}

async function requestBuffer(apiPath: string, opts: ServerRequestOptions): Promise<Buffer> {
  const res = await request(apiPath, opts);
  return Buffer.from(await res.arrayBuffer());
}

async function requestVoid(
  apiPath: string,
  opts: ServerRequestOptions,
  init?: RequestInit
): Promise<void> {
  await request(apiPath, opts, init);
}

export async function uploadBundle(opts: UploadOptions): Promise<UploadResult> {
  const endpoint = buildEndpoint(opts.url, `/api/w/${encodeURIComponent(opts.workspace)}/bundle`);

  const filename = path.basename(opts.filePath);
  const candidate = opts.bundleId ?? filename.replace(/\.zip$/, "");
  const { isValidBundleId } = getSharedHelpers();
  if (!isValidBundleId(candidate)) {
    const lower = candidate.toLowerCase();
    const hint = lower !== candidate && isValidBundleId(lower) ? ` Try --bundle-id ${lower}` : "";
    throw new Error(
      "Invalid bundle ID. Use 1–128 characters, starting with a lowercase letter or digit. " +
      "Allowed characters are lowercase letters, digits, dot (.), underscore (_) and hyphen (-). " +
      "No slashes (/) or consecutive dots (..)." + hint
    );
  }

  const fileBuffer = fs.readFileSync(opts.filePath);

  const form = new FormData();
  form.append("file", new Blob([fileBuffer], { type: "application/zip" }), filename);
  if (opts.bundleId || opts.replace) {
    form.append("bundleId", candidate);
  }

  const post = () => fetchServer(endpoint, {
    method: "POST",
    headers: { Authorization: `Bearer ${opts.apiKey}` },
    body: form,
  });

  const first = await post();
  if (first.ok) return readUploadResult(first);

  // Only the API's duplicate response confirms the ZIP passed upload validation.
  const { message, structured } = await parseErrorResponse(first);
  const duplicate = first.status === 409 && structured && message === "Bundle already exists";
  if (!opts.replace || !duplicate) {
    const detail = first.status === 400 ? formatZipError(message, filename) : message;
    const hint = duplicate ? ". Use --replace to delete the existing bundle and retry." : "";
    throw new ApiError(first.status, `Upload failed (${first.status}): ${detail}${hint}`);
  }

  await deleteBundle({ ...opts, bundleId: candidate });
  try {
    const retry = await post();
    if (!retry.ok) {
      const failure = await parseErrorResponse(retry);
      throw new ApiError(retry.status, `Upload failed (${retry.status}): ${failure.message}`);
    }
    return await readUploadResult(retry);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Original bundle "${candidate}" was deleted. Could not confirm replacement. ${reason}`);
  }
}

async function readUploadResult(res: Response): Promise<UploadResult> {
  const data = await res.json() as {
    bundle?: { bundleId?: string; bundle_id?: string };
    bundleId?: string;
    bundle_id?: string;
  };
  // API may return camelCase or DB-shaped snake_case depending on version.
  const bundleId = data.bundle?.bundleId ?? data.bundle?.bundle_id ?? data.bundleId ?? data.bundle_id;
  if (!bundleId) {
    throw new Error("Upload succeeded but server did not return a bundleId");
  }
  return { bundleId };
}

export async function listBundles(
  opts: ServerRequestOptions & { workspace: string }
): Promise<{ bundles: BundleSummary[] }> {
  return requestJson(`/api/w/${encodeURIComponent(opts.workspace)}/bundle`, opts);
}

export async function listWorkspaces(
  opts: ServerRequestOptions
): Promise<{ workspaces: WorkspaceSummary[] }> {
  return requestJson("/api/w", opts);
}

export async function createWorkspace(
  opts: WorkspaceCreateOptions
): Promise<{ workspace: WorkspaceSummary }> {
  const body: { slug: string; name: string; description?: string } = {
    slug: opts.slug,
    name: opts.name,
  };
  if (opts.description !== undefined) {
    body.description = opts.description;
  }

  return requestJson("/api/w", opts, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

export async function deleteWorkspace(
  opts: WorkspaceDeleteOptions
): Promise<{ success: true }> {
  return requestJson(`/api/w/${encodeURIComponent(opts.slug)}`, opts, {
    method: "DELETE",
  });
}

export async function updateWorkspace(
  opts: WorkspaceUpdateOptions
): Promise<{ workspace: WorkspaceSummary }> {
  const body: { name?: string; description?: string } = {};
  if (opts.name !== undefined) {
    body.name = opts.name;
  }
  if (opts.description !== undefined) {
    body.description = opts.description;
  }

  return requestJson(`/api/w/${encodeURIComponent(opts.slug)}`, opts, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

export async function listApiKeys(
  opts: ServerRequestOptions
): Promise<{ keys: ApiKeySummary[] }> {
  return requestJson("/api/api-keys", opts);
}

export async function listAdminApiKeys(
  opts: ServerRequestOptions
): Promise<{ keys: AdminApiKeySummary[] }> {
  return requestJson("/api/admin/api-keys", opts);
}

export async function createApiKey(
  opts: ApiKeyCreateOptions
): Promise<{ key: string; record: ApiKeySummary }> {
  return requestJson("/api/api-keys", opts, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      name: opts.name,
      scope: opts.scope,
    }),
  });
}

export async function deleteApiKey(
  opts: ServerRequestOptions & { keyId: string }
): Promise<void> {
  await requestVoid(`/api/api-keys/${encodeURIComponent(opts.keyId)}`, opts, {
    method: "DELETE",
  });
}

export async function getBundleMeta(opts: BundleRequestOptions): Promise<BundleMeta> {
  return requestJson(bundleApiPath(opts, "meta"), opts);
}

export async function getBundleTree(opts: BundleRequestOptions): Promise<{ tree: TreeNode[] }> {
  return requestJson(bundleApiPath(opts, "tree"), opts);
}

export async function deleteBundle(opts: BundleRequestOptions): Promise<void> {
  await requestVoid(
    `/api/w/${encodeURIComponent(opts.workspace)}/bundles/${encodeURIComponent(opts.bundleId)}`,
    opts,
    { method: "DELETE" }
  );
}

export async function downloadBundleFile(
  opts: BundleFileRequestOptions
): Promise<{ content: Buffer }> {
  const content = await requestBuffer(
    `${bundleApiPath(opts, "file")}?path=${encodeURIComponent(opts.filePath)}`,
    opts
  );
  return { content };
}
