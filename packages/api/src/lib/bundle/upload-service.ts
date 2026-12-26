import { randomUUID } from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import type { Workspace } from "@evidence-browser/shared/api/types";
import { getEnv } from "@/config/env";
import { extractBundle, validateBundleZip } from "@/lib/bundle/extractor";
import {
  deriveAndValidateBundleId,
  validateBundleId,
  validateBundleSize,
  validateUploadedFile,
} from "@/lib/bundle/upload-validation";
import { createBundle, findBundle, findBundleByStorageKey, replaceBundle, type BundleRow } from "@/lib/db/bundles";
import { findUserPublicById } from "@/lib/db/users";
import { getStorageAdapter } from "@/lib/storage";
import { storageKey } from "@/lib/url";

export type MultipartBundleUploadOptions = {
  request: Request;
  workspace: Workspace;
  uploadedBy: string;
  pinnedBundleId?: string;
  replace?: boolean;
};

export type MultipartBundleUploadResult =
  | { ok: true; status: 201; bundle: BundleRow }
  | { ok: false; status: 400 | 409 | 413 | 501; error: string };

function isFile(value: FormDataEntryValue | null): value is File {
  return typeof File !== "undefined" && value instanceof File;
}

function isSqliteConstraint(error: unknown, constraint: "UNIQUE" | "FOREIGNKEY"): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === `SQLITE_CONSTRAINT_${constraint}`
  );
}

export async function uploadBundleFromMultipart(
  options: MultipartBundleUploadOptions
): Promise<MultipartBundleUploadResult> {
  const formData = await options.request.formData().catch(() => null);
  if (!formData) return { ok: false, status: 400, error: "Invalid form data" };

  const rawFile = formData.get("file");
  const fileResult = validateUploadedFile(isFile(rawFile) ? rawFile : null);
  if (!fileResult.ok) {
    return { ok: false, status: fileResult.error.status, error: fileResult.error.message };
  }
  const file = fileResult.value;

  const rawBundleId = formData.get("bundleId");
  if (rawBundleId !== null && typeof rawBundleId !== "string") {
    return { ok: false, status: 400, error: "Invalid bundleId" };
  }
  const bundleIdResult = options.pinnedBundleId
    ? validateBundleId(options.pinnedBundleId)
    : deriveAndValidateBundleId(rawBundleId, file.name);
  if (!bundleIdResult.ok) {
    return { ok: false, status: bundleIdResult.error.status, error: bundleIdResult.error.message };
  }
  const bundleId = bundleIdResult.value;

  if (options.pinnedBundleId && rawBundleId !== null && rawBundleId !== bundleId) {
    return { ok: false, status: 400, error: "bundleId does not match signed upload URL" };
  }

  const env = getEnv();
  const buffer = Buffer.from(await file.arrayBuffer());
  const sizeResult = validateBundleSize(buffer.byteLength, env.MAX_BUNDLE_SIZE);
  if (!sizeResult.ok) {
    return { ok: false, status: sizeResult.error.status, error: sizeResult.error.message };
  }

  let title: string | null;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "evidence-upload-"));
  const tmpZip = path.join(tmpDir, "upload.zip");

  try {
    fs.writeFileSync(tmpZip, buffer);

    try {
      title = (await validateBundleZip(tmpZip, {
        maxEntries: env.MAX_FILE_COUNT,
        maxTotalUncompressedBytes: env.MAX_BUNDLE_SIZE,
        maxEntryBytes: env.MAX_SINGLE_FILE_SIZE,
        maxManifestBytes: env.MAX_SINGLE_FILE_SIZE,
      })).title;
    } catch (error) {
      return {
        ok: false,
        status: 400,
        error: error instanceof Error ? error.message : "Bundle validation failed",
      };
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  return storeValidatedBundle({
    workspace: options.workspace,
    uploadedBy: options.uploadedBy,
    replace: options.replace,
    bundleId,
    buffer,
    title,
  });
}

export async function storeValidatedBundle(options: {
  workspace: Workspace;
  uploadedBy: string;
  replace?: boolean;
  bundleId: string;
  buffer: Buffer;
  title: string | null;
}): Promise<MultipartBundleUploadResult> {
  const { workspace, uploadedBy, bundleId, buffer, title } = options;
  const storage = getStorageAdapter();
  if (!storage.putBundle) {
    return { ok: false, status: 501, error: "Storage adapter does not support upload" };
  }

  const previous = findBundle(workspace.id, bundleId);
  if (previous && !options.replace) {
    return { ok: false, status: 409, error: "Bundle already exists" };
  }
  if (!findUserPublicById(uploadedBy)) {
    return { ok: false, status: 400, error: "Invalid uploader" };
  }

  // Never reuse an object key, even after delete/re-create. The separator is
  // outside the bundle ID alphabet, so legacy objects cannot collide either.
  const key = `${storageKey(workspace.slug, bundleId)}~${randomUUID()}`;
  const data = {
    bundleId,
    workspaceId: workspace.id,
    title,
    storageKey: key,
    sizeBytes: buffer.byteLength,
    uploadedBy,
  };
  let cleanupKey: string | undefined = key;
  try {
    await storage.putBundle(key, buffer);
    // Exercise the same read and extraction path as a share link before switching.
    if (previous) await extractBundle(key);
    const bundle = previous ? replaceBundle(previous, data) : createBundle(data);
    if (!bundle) {
      return { ok: false, status: 409, error: "Bundle changed during upload" };
    }
    cleanupKey = previous?.storage_key;
    return { ok: true, status: 201, bundle };
  } catch (error) {
    if (isSqliteConstraint(error, "UNIQUE")) {
      return { ok: false, status: 409, error: "Bundle already exists" };
    }
    if (isSqliteConstraint(error, "FOREIGNKEY")) {
      return { ok: false, status: 400, error: "Invalid uploader" };
    }
    throw error;
  } finally {
    // If the database outcome is uncertain, leave the object alone. Cleanup
    // must never turn a committed replacement into an apparent failure.
    if (cleanupKey && storage.deleteBundle) {
      try {
        if (!findBundleByStorageKey(cleanupKey)) await storage.deleteBundle(cleanupKey);
      } catch (error) {
        console.warn("Could not clean up bundle storage", cleanupKey, error);
      }
    }
  }
}
