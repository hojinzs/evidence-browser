import fs from "fs";
import path from "path";
import os from "os";
import crypto from "crypto";
import { Readable } from "stream";
import { pipeline } from "stream/promises";
import type { ReadableStream as WebReadableStream } from "node:stream/web";
import * as yauzl from "yauzl-promise";
import { validateBundleZip } from "@evidence-browser/shared/bundle/validate-zip";
import { getStorageAdapter, type StorageAdapter } from "@/lib/storage";
import { getEnv } from "@/config/env";
import { parseManifest } from "./manifest";
import { validatePathSafety, ensureWithinRoot } from "./security";
import type { CacheEntry, TreeNode } from "./types";
import {
  BundleNotFoundError,
  BundleSizeLimitError,
  FileCountLimitError,
} from "./types";

const CACHE_BASE = path.join(os.tmpdir(), "evidence-bundles");
const cache = new Map<string, CacheEntry>();
const inFlight = new Map<string, Promise<CacheEntry>>();

export async function clearBundleCache(): Promise<void> {
  cache.clear();
  await fs.promises.rm(CACHE_BASE, { recursive: true, force: true });
}

function computeCacheKey(bundleId: string, etag?: string): string {
  return crypto
    .createHash("sha256")
    .update(`${bundleId}:${etag ?? ""}`)
    .digest("hex")
    .slice(0, 16);
}

function isExpired(entry: CacheEntry): boolean {
  const env = getEnv();
  return Date.now() - entry.lastAccessed > env.CACHE_TTL_MS;
}

function evictExpired(): void {
  for (const [key, entry] of cache) {
    if (isExpired(entry)) {
      cache.delete(key);
      fs.promises.rm(entry.cacheDir, { recursive: true, force: true }).catch(() => {});
    }
  }

  const env = getEnv();
  if (cache.size > env.CACHE_MAX_ENTRIES) {
    const sorted = [...cache.entries()].sort((a, b) => a[1].lastAccessed - b[1].lastAccessed);
    const toEvict = sorted.slice(0, cache.size - env.CACHE_MAX_ENTRIES);
    for (const [key, entry] of toEvict) {
      cache.delete(key);
      fs.promises.rm(entry.cacheDir, { recursive: true, force: true }).catch(() => {});
    }
  }
}

export async function extractBundle(bundleId: string): Promise<CacheEntry> {
  const storage = getStorageAdapter();
  const env = getEnv();
  const info = await storage.getBundleInfo(bundleId);

  if (!info.exists) throw new BundleNotFoundError(bundleId);
  if (info.size && info.size > env.MAX_BUNDLE_SIZE) {
    throw new BundleSizeLimitError(info.size, env.MAX_BUNDLE_SIZE);
  }

  const cacheKey = computeCacheKey(bundleId, info.etag);
  const existing = cache.get(cacheKey);
  if (existing && !isExpired(existing)) {
    existing.lastAccessed = Date.now();
    return existing;
  }

  const pending = inFlight.get(cacheKey);
  if (pending) return pending;

  evictExpired();
  const extraction = extractAndCache(bundleId, cacheKey, storage).finally(() => {
    inFlight.delete(cacheKey);
  });
  inFlight.set(cacheKey, extraction);
  return extraction;
}

async function extractAndCache(
  bundleId: string,
  cacheKey: string,
  storage: StorageAdapter,
): Promise<CacheEntry> {
  // A delayed eviction must only remove its own generation of this key.
  const cacheDir = path.join(CACHE_BASE, `${cacheKey}.${crypto.randomUUID()}`);
  const stagingDir = `${cacheDir}.tmp`;
  await fs.promises.mkdir(CACHE_BASE, { recursive: true });
  await fs.promises.mkdir(stagingDir);
  try {
    const stream = await storage.getBundleStream(bundleId);
    await unpackBundle(stream, stagingDir);
    const manifest = await parseManifest(stagingDir);
    const fileTree = setTreePaths(await buildFileTree(stagingDir));
    await fs.promises.rename(stagingDir, cacheDir);

    const now = Date.now();
    const entry = { cacheDir, createdAt: now, lastAccessed: now, manifest, fileTree };
    cache.set(cacheKey, entry);
    return entry;
  } catch (error) {
    await fs.promises.rm(stagingDir, { recursive: true, force: true });
    throw error;
  }
}

async function unpackBundle(stream: ReadableStream<Uint8Array>, cacheDir: string): Promise<void> {
  const env = getEnv();
  const tmpZip = path.join(cacheDir, "__bundle.zip");
  const nodeStream = Readable.fromWeb(stream as WebReadableStream<Uint8Array>);
  await pipeline(nodeStream, fs.createWriteStream(tmpZip));

  let entryCount = 0;
  const zipFile = await yauzl.open(tmpZip, { validateFilenames: false });
  try {
    for await (const entry of zipFile) {
      entryCount++;
      if (entryCount > env.MAX_FILE_COUNT) {
        throw new FileCountLimitError(entryCount, env.MAX_FILE_COUNT);
      }

      if (entry.filename.endsWith("/")) continue;
      if (!entry.filename) continue;
      if (!validatePathSafety(entry.filename)) continue;

      const targetPath = path.join(cacheDir, entry.filename);
      if (!ensureWithinRoot(cacheDir, targetPath)) continue;

      if (entry.uncompressedSize > env.MAX_SINGLE_FILE_SIZE) continue;

      await fs.promises.mkdir(path.dirname(targetPath), { recursive: true });
      const readStream = await entry.openReadStream();
      await pipeline(readStream, fs.createWriteStream(targetPath));
    }
  } finally {
    await zipFile.close();
  }

  await fs.promises.unlink(tmpZip);
}

export async function buildFileTree(dir: string): Promise<TreeNode[]> {
  const entries = await fs.promises.readdir(dir, { withFileTypes: true });
  const nodes: TreeNode[] = [];

  for (const entry of entries) {
    if (entry.name.startsWith(".") || entry.name === "__bundle.zip") continue;
    if (entry.isDirectory()) {
      const children = await buildFileTree(path.join(dir, entry.name));
      nodes.push({ name: entry.name, type: "directory", path: "", children });
    } else {
      nodes.push({ name: entry.name, type: "file", path: "" });
    }
  }

  nodes.sort((a, b) => {
    if (a.type !== b.type) return a.type === "directory" ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  return nodes;
}

export function setTreePaths(nodes: TreeNode[], prefix = ""): TreeNode[] {
  return nodes.map((node) => {
    const nodePath = prefix ? `${prefix}/${node.name}` : node.name;
    return {
      ...node,
      path: nodePath,
      children: node.children ? setTreePaths(node.children, nodePath) : undefined,
    };
  });
}

export async function getFileContent(cacheDir: string, filePath: string): Promise<Buffer> {
  const fullPath = path.join(cacheDir, filePath);
  if (!validatePathSafety(filePath) || !ensureWithinRoot(cacheDir, fullPath)) {
    throw new Error("Invalid file path");
  }
  return fs.promises.readFile(fullPath);
}

export { validateBundleZip };
