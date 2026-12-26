import type Database from "better-sqlite3";
import type { Bundle } from "@evidence-browser/shared/api/types";
import { getDb } from "./index";

export interface BundleRow {
  id: string;
  bundle_id: string;
  workspace_id: string;
  title: string | null;
  storage_key: string;
  size_bytes: number | null;
  uploaded_by: string;
  created_at: string;
}

export type BundleWithUploader = Bundle;

export type ListBundlesOptions = {
  uploadedBy?: string;
  since?: string;
  until?: string;
  limit?: number;
};

function db(): Database.Database {
  return getDb();
}

type BundleData = {
  bundleId: string;
  workspaceId: string;
  title: string | null;
  storageKey: string;
  sizeBytes: number | null;
  uploadedBy: string;
};

export function createBundle(data: BundleData): BundleRow {
  const stmt = db().prepare(
    `INSERT INTO bundles (bundle_id, workspace_id, title, storage_key, size_bytes, uploaded_by)
     VALUES (?, ?, ?, ?, ?, ?)
     RETURNING *`
  );
  return stmt.get(
    data.bundleId,
    data.workspaceId,
    data.title,
    data.storageKey,
    data.sizeBytes,
    data.uploadedBy
  ) as BundleRow;
}

// Keep the row referenced by share tokens. A concurrent replacement or
// delete/re-create must not be overwritten by a slower upload.
export function replaceBundle(previous: BundleRow, data: BundleData): BundleRow | undefined {
  return db().prepare(
    `UPDATE bundles
     SET title = ?, storage_key = ?, size_bytes = ?, uploaded_by = ?, created_at = datetime('now')
     WHERE id = ? AND storage_key = ?
     RETURNING *`
  ).get(
    data.title,
    data.storageKey,
    data.sizeBytes,
    data.uploadedBy,
    previous.id,
    previous.storage_key
  ) as BundleRow | undefined;
}

export function findBundle(
  workspaceId: string,
  bundleId: string
): BundleRow | undefined {
  const stmt = db().prepare(
    `SELECT * FROM bundles WHERE workspace_id = ? AND bundle_id = ?`
  );
  return stmt.get(workspaceId, bundleId) as BundleRow | undefined;
}

export function findBundleWithUploader(
  workspaceId: string,
  bundleId: string
): BundleWithUploader | undefined {
  const stmt = db().prepare(`
    SELECT b.*, u.username as uploader_username
    FROM bundles b
    JOIN users u ON b.uploaded_by = u.id
    WHERE b.workspace_id = ? AND b.bundle_id = ?
  `);
  return stmt.get(workspaceId, bundleId) as BundleWithUploader | undefined;
}

export function findBundleByStorageKey(
  storageKey: string
): BundleRow | undefined {
  const stmt = db().prepare(`SELECT * FROM bundles WHERE storage_key = ?`);
  return stmt.get(storageKey) as BundleRow | undefined;
}

function bundleListWhere(workspaceId: string, options: Omit<ListBundlesOptions, "limit"> = {}) {
  const where = ["b.workspace_id = ?"];
  const params: Array<string | number> = [workspaceId];

  if (options.uploadedBy) {
    where.push("u.username = ?");
    params.push(options.uploadedBy);
  }

  if (options.since) {
    where.push("b.created_at >= datetime(?)");
    params.push(options.since);
  }

  if (options.until) {
    where.push("b.created_at <= datetime(?)");
    params.push(options.until);
  }

  return { where, params };
}

export function listBundles(
  workspaceId: string,
  options: ListBundlesOptions = {}
): BundleWithUploader[] {
  const { where, params } = bundleListWhere(workspaceId, options);
  const limitClause = options.limit === undefined ? "" : "LIMIT ?";
  if (options.limit !== undefined) {
    params.push(options.limit);
  }

  const stmt = db().prepare(`
    SELECT b.*, u.username as uploader_username
    FROM bundles b
    JOIN users u ON b.uploaded_by = u.id
    WHERE ${where.join(" AND ")}
    ORDER BY b.created_at DESC
    ${limitClause}
  `);
  return stmt.all(...params) as BundleWithUploader[];
}

export function countBundles(
  workspaceId: string,
  options: Omit<ListBundlesOptions, "limit"> = {}
): number {
  const { where, params } = bundleListWhere(workspaceId, options);
  const stmt = db().prepare(`
    SELECT COUNT(*) as count
    FROM bundles b
    JOIN users u ON b.uploaded_by = u.id
    WHERE ${where.join(" AND ")}
  `);
  const row = stmt.get(...params) as { count: number };
  return row.count;
}

export function deleteBundle(id: string): boolean {
  const stmt = db().prepare(`DELETE FROM bundles WHERE id = ?`);
  const result = stmt.run(id);
  return result.changes > 0;
}

export function deleteBundleByKey(
  workspaceId: string,
  bundleId: string
): boolean {
  const stmt = db().prepare(
    `DELETE FROM bundles WHERE workspace_id = ? AND bundle_id = ?`
  );
  const result = stmt.run(workspaceId, bundleId);
  return result.changes > 0;
}
