import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Trash2, UserPlus } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import type { UserPublic } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

interface UserListProps {
  users: UserPublic[];
}

const selectClassName =
  "h-9 rounded-lg border border-input bg-black/30 px-3 text-[13px] text-foreground outline-none transition-colors duration-150 focus:border-primary focus:ring-3 focus:ring-ring";

function formatDate(value: string): string {
  return new Date(value).toLocaleString("en-US");
}

export function UserList({ users }: UserListProps) {
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"admin" | "user">("user");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function refreshUsers() {
    await queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
  }

  async function handleCreateUser(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (Array.from(password).length < 12) {
      setError("Password must be at least 12 characters");
      return;
    }
    setError("");
    setLoading(true);

    try {
      await api.createUser({ username, password, role });
      setShowForm(false);
      setUsername("");
      setPassword("");
      setRole("user");
      await refreshUsers();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Network error");
    } finally {
      setLoading(false);
    }
  }

  async function handleDelete(id: string) {
    if (!window.confirm("Delete this user?")) return;
    try {
      await api.deleteUser(id);
      await refreshUsers();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Network error");
    }
  }

  async function handleToggleRole(id: string, currentRole: UserPublic["role"]) {
    setError("");
    try {
      const nextRole = currentRole === "admin" ? "user" : "admin";
      await api.updateUserRole(id, nextRole);
      await refreshUsers();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Network error");
    }
  }

  return (
    <div className="space-y-3">
      <Card className="overflow-x-auto p-0">
        <div className="grid min-w-min grid-cols-[minmax(10rem,1fr)_140px_140px_180px_180px_180px] border-b border-border bg-white/3 px-4 py-3 text-xs lg:text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
          <span>Username</span>
          <span>Role</span>
          <span>Status</span>
          <span>Created</span>
          <span>Updated</span>
          <span />
        </div>
        {users.length === 0 ? (
          <div className="sticky left-0 px-4 py-8 text-center text-[13px] text-muted-foreground">No users found.</div>
        ) : (
          users.map((user) => (
            <div
              key={user.id}
              className="grid min-w-min grid-cols-[minmax(10rem,1fr)_140px_140px_180px_180px_180px] items-center border-b border-border px-4 py-3 last:border-b-0"
            >
              <span className="wrap-anywhere pr-3 text-[14px]">{user.username}</span>
              <Badge variant={user.role === "admin" ? "blue" : "neutral"}>{user.role}</Badge>
              <Badge variant="green">active</Badge>
              <span className="truncate text-[13px] text-muted-foreground">{formatDate(user.created_at)}</span>
              <span className="truncate text-[13px] text-muted-foreground">{formatDate(user.updated_at)}</span>
              <div className="flex items-center justify-end gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleToggleRole(user.id, user.role)}
                  title={user.role === "admin" ? "Change to standard user" : "Change to admin"}
                >
                  {user.role === "admin" ? "Demote" : "Promote"}
                </Button>
                <Button variant="ghost" size="icon-sm" onClick={() => handleDelete(user.id)} aria-label={`Delete ${user.username}`}>
                  <Trash2 className="size-4 text-destructive" />
                </Button>
              </div>
            </div>
          ))
        )}
      </Card>

      {!showForm ? (
        <Button variant="outline" size="sm" onClick={() => setShowForm(true)}>
          <UserPlus className="mr-1 size-4" />
          Add user
        </Button>
      ) : (
        <Card className="p-4">
          <form onSubmit={handleCreateUser} className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <Input
                placeholder="Username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
              />
              <Input
                type="password"
                placeholder="Password (at least 12 characters)"
                autoComplete="new-password"
                minLength={12}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
            <div className="flex items-center gap-2">
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as "admin" | "user")}
                className={selectClassName}
              >
                <option value="user">User</option>
                <option value="admin">Admin</option>
              </select>
              <Button type="submit" size="sm" disabled={loading}>
                {loading ? "..." : "Create"}
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => setShowForm(false)}>
                Cancel
              </Button>
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
          </form>
        </Card>
      )}
    </div>
  );
}
