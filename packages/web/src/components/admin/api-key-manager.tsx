import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, Copy, KeyRound, Plus, Trash2 } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import type { ApiKeyScope, ApiKeyWithUser, UserPublic } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

interface ApiKeyManagerProps {
  initialKeys: ApiKeyWithUser[];
  users: UserPublic[];
}

const selectClassName =
  "h-9 rounded-lg border border-input bg-black/30 px-3 text-[13px] text-foreground outline-none transition-colors duration-150 focus:border-primary focus:ring-3 focus:ring-ring";

function ScopeBadge({ scope }: { scope: ApiKeyScope }) {
  if (scope === "admin") {
    return <Badge className="border border-red-400/30 bg-red-400/10 text-red-400">admin</Badge>;
  }
  if (scope === "upload") {
    return <Badge className="border border-blue-400/30 bg-blue-400/10 text-blue-400">upload</Badge>;
  }
  return <Badge className="border border-border text-muted-foreground">read</Badge>;
}

function formatDate(value: string | null): string {
  if (!value) return "—";
  return new Date(value).toLocaleDateString("en-US", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
}

export function ApiKeyManager({ initialKeys, users }: ApiKeyManagerProps) {
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [scope, setScope] = useState<ApiKeyScope>("read");
  const [userId, setUserId] = useState(users[0]?.id ?? "");
  const [expiresAt, setExpiresAt] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [newKey, setNewKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function refreshKeys() {
    await queryClient.invalidateQueries({ queryKey: ["admin", "api-keys"] });
  }

  async function handleCreate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const response = await api.createApiKey({
        name,
        scope,
        userId,
        expiresAt: expiresAt || undefined,
      });
      setNewKey(response.key);
      setName("");
      setScope("read");
      setUserId(users[0]?.id ?? "");
      setExpiresAt("");
      setShowForm(false);
      await refreshKeys();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Network error");
    } finally {
      setLoading(false);
    }
  }

  async function handleDelete(id: string) {
    if (!window.confirm("Delete this API key?")) return;
    try {
      await api.deleteApiKey(id);
      await refreshKeys();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Network error");
    }
  }

  async function handleCopy(key: string) {
    await navigator.clipboard.writeText(key);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="space-y-3">
      {newKey && (
        <Card className="space-y-2 border-primary/30 bg-primary/5 p-4">
          <div className="flex items-start gap-3">
            <KeyRound className="mt-0.5 size-4 shrink-0 text-primary" />
            <div className="min-w-0 flex-1 space-y-2">
              <p className="text-[13px] font-medium text-foreground">API key created</p>
              <div className="flex items-center gap-2">
                <code className="min-w-0 flex-1 truncate rounded-md border border-border bg-background px-3 py-1.5 font-mono text-[13px] text-foreground">
                  {newKey}
                </code>
                <Button variant="outline" size="sm" onClick={() => handleCopy(newKey)}>
                  {copied ? <Check className="size-3.5 text-success" /> : <Copy className="size-3.5" />}
                  {copied ? "Copied" : "Copy"}
                </Button>
              </div>
              <p className="text-[12px] text-destructive">You cannot view this key again after closing this panel. Save it now.</p>
            </div>
          </div>
          <div className="flex justify-end">
            <Button variant="ghost" size="sm" onClick={() => setNewKey(null)}>
              Close
            </Button>
          </div>
        </Card>
      )}

      <Card className="overflow-x-auto p-0">
        <div className="grid min-w-min grid-cols-[minmax(10rem,1fr)_140px_120px_80px_110px_110px_110px_56px] border-b border-border bg-white/3 px-4 py-3 text-xs lg:text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
          <span>Owner</span>
          <span>Name</span>
          <span>Prefix</span>
          <span>Scope</span>
          <span>Expires</span>
          <span>Last Used</span>
          <span>Created</span>
          <span />
        </div>
        {initialKeys.length === 0 ? (
          <div className="sticky left-0 px-4 py-8 text-center text-[13px] text-muted-foreground">No API keys found.</div>
        ) : (
          initialKeys.map((key) => (
            <div
              key={key.id}
              className="grid min-w-min grid-cols-[minmax(10rem,1fr)_140px_120px_80px_110px_110px_110px_56px] items-center border-b border-border px-4 py-3 last:border-b-0"
            >
              <span className="wrap-anywhere pr-3 text-[13px]">{key.username}</span>
              <span className="wrap-anywhere pr-3 text-[13px]">{key.name}</span>
              <code className="truncate font-mono text-[12px] text-muted-foreground">{key.key_prefix}</code>
              <ScopeBadge scope={key.scope} />
              <span className="truncate text-[13px] text-muted-foreground">{formatDate(key.expires_at)}</span>
              <span className="truncate text-[13px] text-muted-foreground">{formatDate(key.last_used_at)}</span>
              <span className="truncate text-[13px] text-muted-foreground">{formatDate(key.created_at)}</span>
              <div className="flex justify-end">
                <Button variant="ghost" size="icon-sm" onClick={() => handleDelete(key.id)} aria-label="Delete key">
                  <Trash2 className="size-4 text-destructive" />
                </Button>
              </div>
            </div>
          ))
        )}
      </Card>

      {!showForm ? (
        <Button variant="outline" size="sm" onClick={() => setShowForm(true)}>
          <Plus className="mr-1 size-4" />
          Create API key
        </Button>
      ) : (
        <Card className="p-4">
          <form onSubmit={handleCreate} className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <Input
                placeholder="Key name (e.g. MCP CLI)"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
              <select
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
                className={selectClassName}
                required
              >
                {users.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.username}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select value={scope} onChange={(e) => setScope(e.target.value as ApiKeyScope)} className={selectClassName}>
                <option value="read">read</option>
                <option value="upload">upload</option>
                <option value="admin">admin</option>
              </select>
              <Input type="date" placeholder="Expiration date (optional)" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} />
            </div>
            <div className="flex gap-2">
              <Button type="submit" size="sm" disabled={loading}>
                {loading ? "..." : "Create"}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setShowForm(false);
                  setError("");
                }}
              >
                Cancel
              </Button>
            </div>
            {error && <p className="text-[13px] text-destructive">{error}</p>}
          </form>
        </Card>
      )}
    </div>
  );
}
