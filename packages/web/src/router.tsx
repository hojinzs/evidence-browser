import React from "react";
import {
  Link,
  Outlet,
  RouterProvider,
  createRootRoute,
  createRoute,
  createRouter,
  useLocation,
  useNavigate,
} from "@tanstack/react-router";
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Loader2, PackageOpen } from "lucide-react";
import { AppShell, MobileSidebarTrigger } from "@/components/layout/app-shell";
import { Header } from "@/components/layout/header";
import { BrandMark } from "@/components/layout/brand";
import { WorkspaceCard } from "@/components/workspace/workspace-card";
import { BundleCard } from "@/components/bundle/bundle-card";
import { UploadForm } from "@/components/bundle/upload-form";
import { FileTree, TreeProvider } from "@/components/file-tree";
import { FileViewer, MarkdownViewer } from "@/components/viewers";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SidebarNavItem } from "@/components/ui/sidebar-nav-item";
import { UserList } from "@/components/admin/user-list";
import { WorkspaceManager } from "@/components/admin/workspace-manager";
import { ApiKeyManager } from "@/components/admin/api-key-manager";
import { UserApiKeyManager } from "@/components/settings/user-api-key-manager";
import { api, ApiError } from "@/lib/api";
import { useAuth, AuthProvider } from "@/lib/auth";
import { bundleLandingUrl, shareLandingUrl } from "@/lib/url";
import { detectFileType } from "@evidence-browser/shared/files/detect";
import type { TreeNode } from "@/lib/bundle/types";

const queryClient = new QueryClient();

const TanStackRouterDevtools = import.meta.env.DEV
  ? React.lazy(async () => ({
      default: (await import("@tanstack/router-devtools")).TanStackRouterDevtools,
    }))
  : null;

function RequireAuth({ children }: { children: React.ReactNode }) {
  const auth = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  React.useEffect(() => {
    if (!auth.isLoading && !auth.isAuthenticated && location.pathname !== "/login") {
      const callbackUrl = location.pathname + location.searchStr + location.hash;
      void navigate({ to: "/login", search: { callbackUrl } });
    }
  }, [auth.isAuthenticated, auth.isLoading, location.hash, location.pathname, location.searchStr, navigate]);

  if (auth.isLoading) return <div className="min-h-screen bg-background" />;
  if (!auth.isAuthenticated) return null;
  return <>{children}</>;
}

function getFirstLevelDirs(tree: TreeNode[]): string[] {
  return tree.filter((node) => node.type === "directory").map((node) => node.path);
}

function RequireAdmin({ children }: { children: React.ReactNode }) {
  const auth = useAuth();

  if (auth.isLoading) return <div className="min-h-screen bg-background" />;
  if (!auth.isAuthenticated) return null;
  if (auth.user?.role !== "admin") {
    return (
      <div className="min-h-screen bg-background">
        <Header title="Admin" userName={auth.user?.username} nav={<Link to="/" className="rounded-md px-3 py-2 text-[13px] text-muted-foreground transition-colors duration-150 hover:bg-white/4 hover:text-foreground">← Workspaces</Link>} />
        <main className="page-frame py-12">
          <Card className="p-10 text-center text-muted-foreground">Admin access is required.</Card>
        </main>
      </div>
    );
  }

  return <>{children}</>;
}

export function CheckSetup({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const setupQuery = useQuery({
    queryKey: ["setup", "status"],
    queryFn: () => api.setupStatus(),
    retry: false,
    staleTime: 60_000,
  });

  React.useEffect(() => {
    if (
      !setupQuery.isLoading &&
      setupQuery.data?.needsSetup &&
      !location.pathname.startsWith("/setup") &&
      !location.pathname.startsWith("/login")
    ) {
      void navigate({ to: "/setup" });
    }
  }, [setupQuery.isLoading, setupQuery.data?.needsSetup, location.pathname, navigate]);

  return <>{children}</>;
}

function RootLayout() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <CheckSetup>
          <Outlet />
        </CheckSetup>
        {TanStackRouterDevtools && (
          <React.Suspense fallback={null}>
            <TanStackRouterDevtools position="bottom-right" />
          </React.Suspense>
        )}
      </AuthProvider>
    </QueryClientProvider>
  );
}

function getErrorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

export function DefaultRouterErrorComponent({
  error,
  reset,
}: {
  error: unknown;
  reset?: () => void;
}) {
  return (
    <div className="min-h-screen bg-background">
      <Header title="Application error" nav={<Link to="/" className="rounded-md px-3 py-2 text-[13px] text-muted-foreground transition-colors duration-150 hover:bg-white/4 hover:text-foreground">← Workspaces</Link>} />
      <main className="app-fade-up page-frame py-12">
        <Card className="p-10 text-center">
          <div className="flex justify-center">
            <BrandMark />
          </div>
          <p className="mt-8 text-sm font-medium text-foreground">Something went wrong</p>
          <p className="mt-2 text-sm text-muted-foreground">The workspace view could not be rendered.</p>
          <p className="mt-2 text-sm text-destructive">{getErrorMessage(error, "Unexpected application error")}</p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            {reset && (
              <Button type="button" variant="outline" onClick={reset}>
                Try again
              </Button>
            )}
            <Link
              to="/"
              className="inline-flex h-9 items-center rounded-md px-3 text-[13px] text-muted-foreground transition-colors duration-150 hover:bg-white/4 hover:text-foreground"
            >
              Back to workspaces
            </Link>
          </div>
        </Card>
      </main>
    </div>
  );
}

export function DefaultNotFoundComponent() {
  return (
    <div className="min-h-screen bg-background">
      <Header title="Not found" nav={<Link to="/" className="rounded-md px-3 py-2 text-[13px] text-muted-foreground transition-colors duration-150 hover:bg-white/4 hover:text-foreground">← Workspaces</Link>} />
      <main className="app-fade-up page-frame py-12">
        <Card className="p-10 text-center">
          <p className="text-sm font-medium text-foreground">Page not found</p>
          <p className="mt-2 text-sm text-muted-foreground">This route does not exist in Evidence Browser.</p>
          <Link
            to="/"
            className="mt-5 inline-flex rounded-md px-3 py-2 text-[13px] text-muted-foreground transition-colors duration-150 hover:bg-white/4 hover:text-foreground"
          >
            Back to workspaces
          </Link>
        </Card>
      </main>
    </div>
  );
}

export function getOidcLoginErrorMessage(error?: string): string | null {
  switch (error) {
    case "oidc_failed":
      return "Single sign-on could not be completed. Try again or use another sign-in method.";
    case "oidc_forbidden":
      return "Your single sign-on account is not permitted to access this workspace.";
    default:
      return null;
  }
}

export function getOidcStartHref(callbackUrl?: string): string {
  const params = new URLSearchParams({ callbackUrl: callbackUrl || "/" });
  return `/api/auth/oidc/start?${params.toString()}`;
}

type LoginSearch = {
  callbackUrl?: string;
  error?: string;
};

function validateLoginSearch(search: Record<string, unknown>): LoginSearch {
  const validated: LoginSearch = {};
  if (typeof search.callbackUrl === "string") validated.callbackUrl = search.callbackUrl;
  if (typeof search.error === "string") validated.error = search.error;
  return validated;
}

function LoginForm({
  username,
  password,
  error,
  loading,
  onUsernameChange,
  onPasswordChange,
  onSubmit,
}: {
  username: string;
  password: string;
  error: string;
  loading: boolean;
  onUsernameChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  onSubmit: (e: React.FormEvent) => void;
}) {
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="space-y-2">
        <label htmlFor="username" className="text-sm font-medium">Username</label>
        <input id="username" className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={username} onChange={(e) => onUsernameChange(e.target.value)} autoFocus required />
      </div>
      <div className="space-y-2">
        <label htmlFor="password" className="text-sm font-medium">Password</label>
        <input id="password" type="password" className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={password} onChange={(e) => onPasswordChange(e.target.value)} required />
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <Button type="submit" size="lg" className="w-full" disabled={loading}>{loading ? "Signing in..." : "Sign in"}</Button>
    </form>
  );
}

function SsoButton({ callbackUrl, label }: { callbackUrl?: string; label: string }) {
  return (
    <a
      href={getOidcStartHref(callbackUrl)}
      className="inline-flex h-10 w-full items-center justify-center rounded-lg border border-border bg-transparent bg-clip-padding px-4 text-[13px] font-medium text-foreground transition-colors duration-150 hover:border-[oklch(1_0_0/16%)] hover:bg-[oklch(0.14_0_0)] focus-visible:border-primary focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring"
    >
      {label}
    </a>
  );
}

function LoginPage() {
  const navigate = useNavigate();
  const auth = useAuth();
  const search = loginRoute.useSearch();
  const [username, setUsername] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const authConfigQuery = useQuery({
    queryKey: ["auth", "config"],
    queryFn: () => api.getAuthConfig(),
    retry: false,
  });

  React.useEffect(() => {
    if (!auth.isLoading && auth.isAuthenticated) {
      void navigate({ to: search.callbackUrl || "/" });
    }
  }, [auth.isAuthenticated, auth.isLoading, navigate, search.callbackUrl]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      await api.login(username, password);
      await auth.refresh();
      await navigate({ to: search.callbackUrl || "/" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setLoading(false);
    }
  }

  const oidcError = getOidcLoginErrorMessage(search.error);
  const authConfig = authConfigQuery.data;
  const showLocalForm = authConfigQuery.isError || authConfig?.local === true;
  const showOidcButton = authConfig?.oidc.enabled === true;
  const showAuthControls = !authConfigQuery.isLoading;
  const helperCopy = showAuthControls && !showLocalForm && showOidcButton
    ? "Continue with single sign-on to access your workspace."
    : "Enter your credentials to access your workspace.";

  return (
    <div className="app-fade-up relative flex min-h-screen items-center justify-center overflow-hidden px-6">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,color-mix(in_oklch,var(--primary)_12%,transparent)_0%,transparent_28%)]" />
      <Card className="relative z-10 w-full max-w-sm p-6">
        <div className="pb-5">
          <BrandMark />
          <div className="pt-8">
            <h1 className="text-xl font-semibold">Sign in to your workspace</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              {helperCopy}
            </p>
          </div>
        </div>
        {showAuthControls && (
          <div className="space-y-4">
            {oidcError && <p className="text-sm text-destructive">{oidcError}</p>}
            {authConfigQuery.isError && (
              <p className="text-sm text-warning">Could not load sign-in options. Local sign-in is still available.</p>
            )}
            {showLocalForm && (
              <LoginForm
                username={username}
                password={password}
                error={error}
                loading={loading}
                onUsernameChange={setUsername}
                onPasswordChange={setPassword}
                onSubmit={handleSubmit}
              />
            )}
            {showLocalForm && showOidcButton && (
              <div className="flex items-center gap-3" role="separator" aria-label="or">
                <div className="h-px flex-1 bg-border" />
                <span className="text-xs text-muted-foreground">or</span>
                <div className="h-px flex-1 bg-border" />
              </div>
            )}
            {showOidcButton && <SsoButton callbackUrl={search.callbackUrl} label={authConfig.oidc.label} />}
          </div>
        )}
      </Card>
    </div>
  );
}

function normalizeSearchText(value: string) {
  return value.normalize("NFC").toLowerCase();
}

export function WorkspacesPage() {
  const auth = useAuth();
  const workspacesQuery = useQuery({ queryKey: ["workspaces"], queryFn: api.getWorkspaces, enabled: auth.isAuthenticated });
  const isAdmin = auth.user?.role === "admin";
  const [search, setSearch] = React.useState("");
  const query = normalizeSearchText(search.trim());
  const workspaces = workspacesQuery.data?.workspaces ?? [];
  const visibleWorkspaces = workspaces.filter(
    (ws) => normalizeSearchText(ws.name).includes(query) || normalizeSearchText(ws.slug).includes(query),
  );

  return (
    <RequireAuth>
      <div className="min-h-screen bg-background">
        <Header
          title="Workspaces"
          userName={auth.user?.username}
          nav={isAdmin && <Link to="/admin" className="px-3 py-2 text-[13px] text-muted-foreground transition-colors duration-150 hover:text-foreground">Admin</Link>}
        />
        <main className="app-fade-up page-frame py-12">
          <div className="mb-7 flex flex-col gap-3 sm:flex-row sm:items-end sm:gap-6">
            <div>
              <h2 className="text-[20px] font-semibold">Workspaces</h2>
              <p className="mt-1 text-[13px] text-muted-foreground">Browse and manage your evidence workspaces.</p>
            </div>
            <div className="hidden h-px flex-1 bg-border sm:block" />
            {workspaces.length > 0 && (
              <Input
                type="search"
                aria-label="Search workspaces"
                placeholder="Search by name or slug"
                className="sm:w-64"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            )}
          </div>
          {workspacesQuery.isLoading ? (
            <Card className="p-10 text-center text-muted-foreground">Loading workspaces...</Card>
          ) : visibleWorkspaces.length ? (
            <Card className="overflow-hidden p-0">
              {visibleWorkspaces.map((ws) => (
                <WorkspaceCard key={ws.id} slug={ws.slug} name={ws.name} description={ws.description} bundleCount={ws.bundle_count} />
              ))}
            </Card>
          ) : (
            <Card role="status" className="p-10 text-center text-muted-foreground">
              {workspaces.length ? "No matching workspaces" : "No workspaces found"}
            </Card>
          )}
        </main>
      </div>
    </RequireAuth>
  );
}

export function WorkspacePage() {
  const { ws } = workspaceRoute.useParams();
  return <WorkspacePageContent key={ws} ws={ws} />;
}

export function WorkspacePageContent({ ws }: { ws: string }) {
  const auth = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const workspacesQuery = useQuery({ queryKey: ["workspaces"], queryFn: api.getWorkspaces, enabled: auth.isAuthenticated });
  const workspace = workspacesQuery.data?.workspaces.find((item) => item.slug === ws);
  const bundlesQuery = useQuery({
    queryKey: ["bundles", ws],
    queryFn: () => api.getBundles(ws),
    enabled: auth.isAuthenticated && workspacesQuery.isSuccess && !!workspace,
  });
  const [bundleError, setBundleError] = React.useState("");
  const [deletingBundleId, setDeletingBundleId] = React.useState<string | null>(null);
  const [loadingDemoBundle, setLoadingDemoBundle] = React.useState(false);
  const [search, setSearch] = React.useState("");
  const query = normalizeSearchText(search.trim());
  const bundles = bundlesQuery.data?.bundles ?? [];
  const visibleBundles = bundles.filter(
    (bundle) => normalizeSearchText(bundle.title ?? "").includes(query) || normalizeSearchText(bundle.bundle_id).includes(query),
  );

  async function refreshWorkspaceBundles() {
    await queryClient.invalidateQueries({ queryKey: ["bundles", ws] });
    await queryClient.invalidateQueries({ queryKey: ["workspaces"] });
  }

  async function handleDeleteBundle(bundleId: string) {
    if (!window.confirm(`Delete bundle '${bundleId}'?`)) return;

    setBundleError("");
    setDeletingBundleId(bundleId);
    try {
      await api.deleteBundle(ws, bundleId);
      await refreshWorkspaceBundles();
    } catch (err) {
      setBundleError(err instanceof ApiError ? err.message : "Network error");
    } finally {
      setDeletingBundleId(null);
    }
  }

  async function handleLoadDemoBundle() {
    setBundleError("");
    setLoadingDemoBundle(true);
    try {
      const { bundle } = await api.loadDemoBundle(ws);
      await refreshWorkspaceBundles();
      await navigate({ to: bundleLandingUrl(ws, bundle.bundle_id) });
    } catch (err) {
      setBundleError(err instanceof ApiError ? err.message : "Network error");
    } finally {
      setLoadingDemoBundle(false);
    }
  }

  return (
    <RequireAuth>
      <div className="min-h-screen bg-background">
        <Header title={workspace?.name ?? ws} userName={auth.user?.username} nav={<Link to="/" className="rounded-md px-3 py-2 text-[13px] text-muted-foreground transition-colors duration-150 hover:bg-white/4 hover:text-foreground">← Workspaces</Link>} />
        <main className="app-fade-up page-frame py-12">
          <div className="mb-6 flex items-end gap-6">
            <div>
              <h2 className="text-[20px] font-semibold">{workspace?.name ?? ws}</h2>
              {workspace?.description && <p className="mt-1 text-[13px] text-muted-foreground">{workspace.description}</p>}
            </div>
            <div className="h-px flex-1 bg-border" />
            {workspace && <Badge variant="neutral">{bundlesQuery.data?.bundles.length ?? workspace.bundle_count} bundles</Badge>}
          </div>
          <div className="space-y-8">
            {workspacesQuery.isPending ? (
              <Card className="p-10 text-center text-muted-foreground">Loading workspace...</Card>
            ) : workspacesQuery.isError ? (
              <Card className="p-10 text-center">
                <p className="text-sm font-medium text-foreground">Failed to load workspace</p>
                <p className="mt-2 text-sm text-muted-foreground">Workspace <span className="font-mono text-foreground">{ws}</span> could not be verified.</p>
                <p className="mt-2 text-sm text-destructive">{getErrorMessage(workspacesQuery.error, "The workspace list request failed.")}</p>
              </Card>
            ) : !workspace ? (
              <Card className="p-10 text-center text-muted-foreground">Workspace not found</Card>
            ) : (
              <>
                {auth.user?.role === "admin" && <UploadForm workspaceSlug={ws} onUploaded={() => void queryClient.invalidateQueries({ queryKey: ["bundles", ws] })} />}
                <section>
                  <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <h3 className="text-lg font-semibold">Recent Bundles</h3>
                    {bundles.length > 0 && (
                      <Input
                        type="search"
                        aria-label="Search bundles"
                        placeholder="Search by title or bundle ID"
                        className="sm:w-64"
                        value={search}
                        onChange={(event) => setSearch(event.target.value)}
                      />
                    )}
                  </div>
                  {bundleError && <p className="mb-3 text-sm text-destructive">{bundleError}</p>}
                  {bundlesQuery.isLoading ? (
                    <Card className="p-10 text-center text-muted-foreground">Loading bundles...</Card>
                  ) : bundlesQuery.isError ? (
                    <Card className="p-10 text-center">
                      <p className="text-sm font-medium text-foreground">Failed to load bundles</p>
                      <p className="mt-2 text-sm text-muted-foreground">Bundles for workspace <span className="font-mono text-foreground">{ws}</span> could not be loaded.</p>
                      <p className="mt-2 text-sm text-destructive">{getErrorMessage(bundlesQuery.error, "The bundle list request failed.")}</p>
                    </Card>
                  ) : visibleBundles.length ? (
                    <Card className="overflow-hidden p-0">
                      {visibleBundles.map((bundle) => (
                        <BundleCard
                          key={bundle.id}
                          title={bundle.title || bundle.bundle_id}
                          bundleId={bundle.bundle_id}
                          href={bundleLandingUrl(ws, bundle.bundle_id)}
                          uploadedBy={bundle.uploader_username}
                          createdAt={bundle.created_at}
                          sizeBytes={bundle.size_bytes}
                          canDelete={auth.user?.role === "admin"}
                          isDeleting={deletingBundleId === bundle.bundle_id}
                          onDelete={handleDeleteBundle}
                        />
                      ))}
                    </Card>
                  ) : bundles.length ? (
                    <Card role="status" className="p-10 text-center text-muted-foreground">No matching bundles</Card>
                  ) : (
                    <Card className="flex flex-col items-center gap-4 p-10 text-center">
                      <div>
                        <p className="text-sm font-medium text-foreground">No bundles yet</p>
                        <p className="mt-1 text-sm text-muted-foreground">Load the sample bundle to preview rendering right away.</p>
                      </div>
                      <Button
                        onClick={() => void handleLoadDemoBundle()}
                        disabled={loadingDemoBundle || auth.user?.role !== "admin"}
                        title={auth.user?.role !== "admin" ? "Only admins can use this" : undefined}
                      >
                        <PackageOpen data-icon="inline-start" />
                        {loadingDemoBundle ? "Loading demo..." : "Load demo bundle"}
                      </Button>
                    </Card>
                  )}
                </section>
              </>
            )}
          </div>
        </main>
      </div>
    </RequireAuth>
  );
}

function BundleRoutePage() {
  const { ws, bundleId } = bundleRoute.useParams();
  return <BundleView ws={ws} bundleId={bundleId} mode="landing" />;
}

function BundleFileRoutePage() {
  const { ws, bundleId } = bundleFileRoute.useParams();
  const search = bundleFileRoute.useSearch();
  return <BundleView ws={ws} bundleId={bundleId} mode="file" currentFilePath={search.path} />;
}

function ShareRoutePage() {
  const { token } = shareRoute.useParams();
  return <BundleView ws="" bundleId={token} shareToken={token} mode="landing" />;
}

function ShareFileRoutePage() {
  const { token } = shareFileRoute.useParams();
  const search = shareFileRoute.useSearch();
  return <BundleView ws="" bundleId={token} shareToken={token} mode="file" currentFilePath={search.path} />;
}

function isClientApiError(error: unknown) {
  return error instanceof ApiError && error.status >= 400 && error.status < 500;
}

export function BundleMetaQueryState({
  isLoading,
  error,
  ws,
  bundleId,
  isShareMode = false,
}: {
  isLoading: boolean;
  error: unknown;
  ws: string;
  bundleId: string;
  isShareMode?: boolean;
}) {
  if (isLoading) {
    return <Card className="p-10 text-center text-muted-foreground">Loading bundle...</Card>;
  }

  if (error) {
    const isNotFound = error instanceof ApiError && error.status === 404;
    const title = isNotFound ? "Bundle not found" : "Failed to load bundle";
    const detail = error instanceof Error ? error.message : "The bundle could not be loaded.";

    return (
      <Card className="p-10 text-center">
        <p className="text-sm font-medium text-foreground">{title}</p>
        <p className="mt-2 text-sm text-muted-foreground">
          {isShareMode ? (
            <>
              Share token <span className="font-mono text-foreground">{bundleId}</span>
            </>
          ) : (
            <>
              Bundle <span className="font-mono text-foreground">{bundleId}</span> in workspace{" "}
              <span className="font-mono text-foreground">{ws}</span>
            </>
          )}
        </p>
        {!isNotFound && <p className="mt-2 text-sm text-destructive">{detail}</p>}
        {!isShareMode && (
          <Link
            to="/w/$ws"
            params={{ ws }}
            className="mt-5 inline-flex rounded-md px-3 py-2 text-[13px] text-muted-foreground transition-colors duration-150 hover:bg-white/4 hover:text-foreground"
          >
            ← Back to workspace
          </Link>
        )}
      </Card>
    );
  }

  return null;
}

export function BundleFileErrorState({
  filePath,
  onRetry,
  ws,
  bundleId,
  error,
  backHref,
  backLabel = "← Back to bundle",
}: {
  filePath: string;
  onRetry: () => void;
  ws: string;
  bundleId: string;
  error: unknown;
  backHref?: string;
  backLabel?: string;
}) {
  return (
    <Card className="p-10 text-center">
      <p className="text-sm font-medium text-foreground">Failed to load file</p>
      <p className="mt-2 text-sm text-muted-foreground">
        File <span className="font-mono text-foreground">{filePath}</span> could not be loaded.
      </p>
      <p className="mt-2 text-sm text-destructive">
        {error instanceof Error ? error.message : "The file request failed."}
      </p>
      <div className="mt-5 flex flex-wrap justify-center gap-3">
        <Button type="button" variant="outline" onClick={onRetry}>
          Retry
        </Button>
        {backHref ? (
          <a
            href={backHref}
            className="inline-flex h-9 items-center rounded-md px-3 text-[13px] text-muted-foreground transition-colors duration-150 hover:bg-white/4 hover:text-foreground"
          >
            {backLabel}
          </a>
        ) : (
          <Link
            to="/w/$ws/b/$bundleId"
            params={{ ws, bundleId }}
            className="inline-flex h-9 items-center rounded-md px-3 text-[13px] text-muted-foreground transition-colors duration-150 hover:bg-white/4 hover:text-foreground"
          >
            {backLabel}
          </Link>
        )}
      </div>
    </Card>
  );
}

function CopyShareLinkButton({ ws, bundleId }: { ws: string; bundleId: string }) {
  const [state, setState] = React.useState<"idle" | "copying" | "copied" | "error">("idle");

  async function handleCopy() {
    setState("copying");
    try {
      const response = await api.createBundleShareToken(ws, bundleId);
      if (!response.token) throw new Error("Share token response did not include a token.");
      const shareUrl = `${window.location.origin}${shareLandingUrl(response.token)}`;
      await navigator.clipboard.writeText(shareUrl);
      setState("copied");
      window.setTimeout(() => setState("idle"), 2000);
    } catch {
      setState("error");
      window.setTimeout(() => setState("idle"), 3000);
    }
  }

  const isCopied = state === "copied";

  return (
    <Button
      type="button"
      variant={isCopied ? "secondary" : "outline"}
      size="sm"
      className="max-lg:min-h-11 max-lg:min-w-11 any-pointer-coarse:min-h-11 any-pointer-coarse:min-w-11"
      onClick={() => void handleCopy()}
      disabled={state === "copying"}
      aria-label="Copy share link"
      title={state === "error" ? "Failed to copy share link" : "Copy share link"}
    >
      {isCopied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      <span className="hidden sm:inline">
        {state === "copying" ? "Copying..." : state === "copied" ? "Copied" : state === "error" ? "Retry share link" : "Copy share link"}
      </span>
    </Button>
  );
}

export function BundleView({
  ws,
  bundleId,
  shareToken = null,
  mode,
  currentFilePath = null,
}: {
  ws: string;
  bundleId: string;
  shareToken?: string | null;
  mode: "landing" | "file";
  currentFilePath?: string | null;
}) {
  const auth = useAuth();
  const isShareMode = Boolean(shareToken);
  const canCreateShareLink = auth.user?.role === "admin";
  const metaQuery = useQuery({
    queryKey: isShareMode ? ["shared-bundle-meta", shareToken] : ["bundle-meta", ws, bundleId],
    queryFn: () => isShareMode ? api.getSharedBundleMeta(shareToken!) : api.getBundleMeta(ws, bundleId),
    enabled: isShareMode || auth.isAuthenticated,
    retry: (count, err) => !isClientApiError(err) && count < 2,
  });
  const activeFilePath = currentFilePath || metaQuery.data?.manifest.index || null;
  const activeFileType = activeFilePath ? detectFileType(activeFilePath) : null;
  const requiresTextContent = mode === "landing" || activeFileType === "markdown" || activeFileType === "html" || activeFileType === "code" || activeFileType === "text";
  const fileQuery = useQuery({
    queryKey: isShareMode ? ["shared-bundle-file", shareToken, activeFilePath] : ["bundle-file", ws, bundleId, activeFilePath],
    queryFn: () => isShareMode ? api.getSharedBundleFileText(shareToken!, activeFilePath!) : api.getBundleFileText(ws, bundleId, activeFilePath!),
    enabled: (isShareMode || auth.isAuthenticated) && Boolean(activeFilePath) && requiresTextContent,
    retry: (count, err) => !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 2,
  });

  const sidebar = metaQuery.data ? (
    <TreeProvider bundleId={bundleId} workspaceSlug={ws} shareToken={shareToken} currentFilePath={currentFilePath} initialExpandedPaths={getFirstLevelDirs(metaQuery.data.tree)}>
      <FileTree tree={metaQuery.data.tree} title={metaQuery.data.manifest.title} />
    </TreeProvider>
  ) : null;

  let content: React.ReactNode = (
    <BundleMetaQueryState isLoading={metaQuery.isLoading} error={metaQuery.error} ws={ws} bundleId={bundleId} isShareMode={isShareMode} />
  );
  if (metaQuery.data && activeFilePath && requiresTextContent && fileQuery.isLoading) {
    content = <Card className="p-10 text-center text-muted-foreground">Loading file...</Card>;
  } else if (metaQuery.data && activeFilePath && requiresTextContent && fileQuery.isError) {
    content = (
      <BundleFileErrorState
        filePath={activeFilePath}
        onRetry={() => void fileQuery.refetch()}
        ws={ws}
        bundleId={bundleId}
        error={fileQuery.error}
        backHref={isShareMode && shareToken ? shareLandingUrl(shareToken) : undefined}
      />
    );
  } else if (metaQuery.data && activeFilePath && (!requiresTextContent || fileQuery.data)) {
    const fileType = activeFileType;
    if (mode === "landing" && fileType === "markdown") {
      content = <MarkdownViewer content={fileQuery.data ?? ""} workspaceSlug={ws} bundleId={bundleId} shareToken={shareToken} currentFilePath={metaQuery.data.manifest.index} />;
    } else if (fileType === "markdown" || fileType === "html" || fileType === "code" || fileType === "text") {
      content = <FileViewer workspaceSlug={ws} bundleId={bundleId} shareToken={shareToken} filePath={activeFilePath} content={fileQuery.data} />;
    } else {
      content = <FileViewer workspaceSlug={ws} bundleId={bundleId} shareToken={shareToken} filePath={activeFilePath} />;
    }
  }

  const view = (
    <div className="flex h-screen flex-col">
      <Header
        title={isShareMode ? "Shared bundle" : ws}
        filePath={currentFilePath}
        userName={isShareMode ? null : auth.user?.username}
        mobileTrigger={sidebar ? <MobileSidebarTrigger sidebar={sidebar} /> : undefined}
        nav={<span className="text-[13px] text-muted-foreground">{metaQuery.data?.manifest.title ?? bundleId}</span>}
        actions={!isShareMode && canCreateShareLink ? <CopyShareLinkButton ws={ws} bundleId={bundleId} /> : undefined}
      />
      {sidebar ? (
        <AppShell sidebar={sidebar} filePath={currentFilePath}>
          <div className="app-fade-up page-frame max-w-none px-4 py-8 lg:px-8">{content}</div>
        </AppShell>
      ) : (
        <div className="app-fade-up page-frame max-w-none px-4 py-8 lg:px-8">{content}</div>
      )}
    </div>
  );

  return isShareMode ? view : <RequireAuth>{view}</RequireAuth>;
}

function AdminShell({ children }: { children: React.ReactNode }) {
  const auth = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const navGroups = [
    {
      label: "Administration",
      items: [
        { label: "Overview", href: "/admin" },
        { label: "Users", href: "/admin/users" },
        { label: "Workspaces", href: "/admin/workspaces" },
        { label: "API Keys", href: "/admin/api-keys" },
      ],
    },
    {
      label: "System",
      items: [{ label: "Storage / System", href: "/admin/system" }],
    },
    {
      label: "General",
      items: [
        { label: "Back to Workspaces", href: "/" },
        { label: "My Settings", href: "/settings" },
      ],
    },
  ];

  function isAdminPathActive(href: string) {
    if (href === "/admin") return location.pathname === "/admin" || location.pathname === "/admin/";
    return location.pathname === href || location.pathname.startsWith(`${href}/`);
  }

  const activeHref = navGroups.flatMap((group) => group.items).find((item) => isAdminPathActive(item.href))?.href;

  return (
    <RequireAuth>
      <RequireAdmin>
        <div className="min-h-screen bg-background">
          <Header title="Admin" userName={auth.user?.username} nav={<Link to="/" className="rounded-md px-3 py-2 text-[13px] text-muted-foreground transition-colors duration-150 hover:bg-white/4 hover:text-foreground">← Workspaces</Link>} />
          <div className="flex min-h-[calc(100vh-3rem)]">
            <aside className="hidden w-60 shrink-0 border-r border-border bg-sidebar lg:block">
              <div className="space-y-6 px-4 py-6">
                {navGroups.map((group) => (
                  <div key={group.label}>
                    <p className="eyebrow-label mb-3">{group.label}</p>
                    <nav className="space-y-1">
                      {group.items.map((item) => (
                        <SidebarNavItem
                          key={item.href}
                          label={item.label}
                          href={item.href}
                          active={item.href === activeHref}
                        />
                      ))}
                    </nav>
                  </div>
                ))}
              </div>
            </aside>
            <main className="min-w-0 flex-1 px-6 py-6 lg:px-8">
              <select
                aria-label="Admin navigation"
                className="mb-4 h-11 w-full rounded-lg border border-border bg-sidebar px-3 text-base text-foreground transition-colors duration-150 focus:border-primary focus:ring-3 focus:ring-ring lg:hidden"
                value={activeHref}
                onChange={(event) => void navigate({ to: event.currentTarget.value })}
              >
                {navGroups.map((group) => (
                  <optgroup key={group.label} label={group.label}>
                    {group.items.map((item) => (
                      <option key={item.href} value={item.href}>{item.label}</option>
                    ))}
                  </optgroup>
                ))}
              </select>
              <div className="app-fade-up">{children}</div>
            </main>
          </div>
        </div>
      </RequireAdmin>
    </RequireAuth>
  );
}

function AdminSectionHeader({ title, description }: { title: string; description: string }) {
  return (
    <div className="flex items-end gap-6">
      <div>
        <h2 className="text-xl font-semibold">{title}</h2>
        <p className="mt-1 text-[13px] text-muted-foreground">{description}</p>
      </div>
      <div className="h-px flex-1 bg-border" />
    </div>
  );
}

function AdminQueryState({ isLoading, error }: { isLoading: boolean; error: unknown }) {
  if (isLoading) {
    return <Card className="p-10 text-center text-muted-foreground">Loading admin data...</Card>;
  }
  if (error) {
    return <Card className="p-10 text-center text-destructive">{error instanceof Error ? error.message : "Failed to load admin data"}</Card>;
  }
  return null;
}

function AdminOverviewPage() {
  const auth = useAuth();
  const enabled = auth.isAuthenticated && auth.user?.role === "admin";
  const usersQuery = useQuery({ queryKey: ["admin", "users"], queryFn: () => api.getUsers(), enabled });
  const workspacesQuery = useQuery({ queryKey: ["admin", "workspaces"], queryFn: () => api.getWorkspaces(), enabled });
  const keysQuery = useQuery({ queryKey: ["admin", "api-keys"], queryFn: () => api.getAdminApiKeys(), enabled });
  const setupQuery = useQuery({ queryKey: ["setup", "status"], queryFn: () => api.setupStatus(), enabled, staleTime: 60_000 });
  const isLoading = usersQuery.isLoading || workspacesQuery.isLoading || keysQuery.isLoading || setupQuery.isLoading;
  const error = usersQuery.error ?? workspacesQuery.error ?? keysQuery.error ?? setupQuery.error;
  if (isLoading || error) {
    return <AdminShell><AdminQueryState isLoading={isLoading} error={error} /></AdminShell>;
  }

  const users = usersQuery.data?.users ?? [];
  const workspaces = workspacesQuery.data?.workspaces ?? [];
  const keys = keysQuery.data?.keys ?? [];
  const now = Date.now();
  const activeKeys = keys.filter((key) => !key.expires_at || new Date(key.expires_at).getTime() > now);
  const riskyKeys = keys.filter((key) => key.scope === "admin" && (!key.expires_at || !key.last_used_at));
  const bundleCount = workspaces.reduce((total, workspace) => total + workspace.bundle_count, 0);
  const summaryCards = [
    { label: "Total users", value: users.length, detail: `${users.filter((user) => user.role === "admin").length} admins` },
    { label: "Workspaces", value: workspaces.length, detail: `${bundleCount} bundles` },
    { label: "Active API keys", value: activeKeys.length, detail: `${riskyKeys.length} risky admin keys` },
    {
      label: "Setup state",
      value: setupQuery.data?.needsSetup ? "Incomplete" : "Ready",
      detail: setupQuery.data?.hasWorkspace ? "Workspace configured" : "Workspace missing",
    },
  ];
  const actions = [
    { label: "Create user", href: "/admin/users", detail: "Manage account access and roles." },
    { label: "Create workspace", href: "/admin/workspaces", detail: "Configure evidence spaces." },
    { label: "Create API key", href: "/admin/api-keys", detail: "Issue machine access keys." },
    { label: "View system status", href: "/admin/system", detail: "Check setup and storage state." },
  ];

  return (
    <AdminShell>
      <div className="space-y-8">
        <AdminSectionHeader title="Overview" description="Operational summary and entry points for admin management." />
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {summaryCards.map((card) => (
            <Card key={card.label} className="p-4">
              <p className="text-[12px] font-medium uppercase text-muted-foreground">{card.label}</p>
              <p className="mt-3 text-2xl font-semibold">{card.value}</p>
              <p className="mt-1 text-[13px] text-muted-foreground">{card.detail}</p>
            </Card>
          ))}
        </div>
        <section className="space-y-3">
          <h3 className="text-[15px] font-semibold">Management surfaces</h3>
          <div className="grid gap-3 md:grid-cols-2">
            {actions.map((action) => (
              <Link
                key={action.href}
                to={action.href}
                className="rounded-lg border border-border p-4 transition-colors duration-150 hover:border-[oklch(1_0_0/16%)] hover:bg-[oklch(0.14_0_0)]"
              >
                <span className="text-[14px] font-medium text-foreground">{action.label}</span>
                <span className="mt-1 block text-[13px] text-muted-foreground">{action.detail}</span>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </AdminShell>
  );
}

function AdminUsersPage() {
  const auth = useAuth();
  const usersQuery = useQuery({
    queryKey: ["admin", "users"],
    queryFn: () => api.getUsers(),
    enabled: auth.isAuthenticated && auth.user?.role === "admin",
  });
  const isLoading = usersQuery.isLoading;
  const error = usersQuery.error;
  return (
    <AdminShell>
      {isLoading || error ? <AdminQueryState isLoading={isLoading} error={error} /> : (
        <section className="space-y-4">
          <AdminSectionHeader title="Users" description="Manage account access, roles, and user lifecycle actions." />
          <UserList users={usersQuery.data?.users ?? []} />
        </section>
      )}
    </AdminShell>
  );
}

function AdminWorkspacesPage() {
  const auth = useAuth();
  const workspacesQuery = useQuery({
    queryKey: ["admin", "workspaces"],
    queryFn: () => api.getWorkspaces(),
    enabled: auth.isAuthenticated && auth.user?.role === "admin",
  });
  const isLoading = workspacesQuery.isLoading;
  const error = workspacesQuery.error;
  return (
    <AdminShell>
      {isLoading || error ? <AdminQueryState isLoading={isLoading} error={error} /> : (
        <section className="space-y-4">
          <AdminSectionHeader title="Workspaces" description="Create, edit, and remove evidence workspaces." />
          <WorkspaceManager workspaces={workspacesQuery.data?.workspaces ?? []} />
        </section>
      )}
    </AdminShell>
  );
}

function AdminApiKeysPage() {
  const auth = useAuth();
  const enabled = auth.isAuthenticated && auth.user?.role === "admin";
  const usersQuery = useQuery({ queryKey: ["admin", "users"], queryFn: () => api.getUsers(), enabled });
  const keysQuery = useQuery({ queryKey: ["admin", "api-keys"], queryFn: () => api.getAdminApiKeys(), enabled });
  const isLoading = usersQuery.isLoading || keysQuery.isLoading;
  const error = usersQuery.error ?? keysQuery.error;
  return (
    <AdminShell>
      {isLoading || error ? <AdminQueryState isLoading={isLoading} error={error} /> : (
        <section className="space-y-4">
          <AdminSectionHeader title="API Keys" description="Manage CLI, MCP, upload, and admin access keys." />
          <ApiKeyManager initialKeys={keysQuery.data?.keys ?? []} users={usersQuery.data?.users ?? []} />
        </section>
      )}
    </AdminShell>
  );
}

function AdminSystemPage() {
  const auth = useAuth();
  const [storageResult, setStorageResult] = React.useState<{ ok: boolean; storageType?: string; bundleCount?: number; error?: string } | null>(null);
  const [storageLoading, setStorageLoading] = React.useState(false);
  const [storageError, setStorageError] = React.useState("");
  const setupQuery = useQuery({
    queryKey: ["setup", "status"],
    queryFn: () => api.setupStatus(),
    enabled: auth.isAuthenticated && auth.user?.role === "admin",
    staleTime: 60_000,
  });
  const isLoading = setupQuery.isLoading;
  const error = setupQuery.error;

  async function handleVerifyStorage() {
    setStorageLoading(true);
    setStorageError("");
    try {
      setStorageResult(await api.setupVerifyStorage());
    } catch (err) {
      setStorageError(err instanceof Error ? err.message : "Failed to verify storage");
    } finally {
      setStorageLoading(false);
    }
  }

  return (
    <AdminShell>
      {isLoading || error ? <AdminQueryState isLoading={isLoading} error={error} /> : (
        <div className="space-y-6">
          <AdminSectionHeader title="Storage / System" description="Instance setup and storage visibility using existing system checks." />
          <div className="grid gap-3 md:grid-cols-3">
            <Card className="p-4">
              <p className="text-[12px] font-medium uppercase text-muted-foreground">Setup</p>
              <p className="mt-3 text-lg font-semibold">{setupQuery.data?.needsSetup ? "Incomplete" : "Complete"}</p>
              <p className="mt-1 text-[13px] text-muted-foreground">Admin account {setupQuery.data?.hasAdmin ? "configured" : "missing"}</p>
            </Card>
            <Card className="p-4">
              <p className="text-[12px] font-medium uppercase text-muted-foreground">Workspace seed</p>
              <p className="mt-3 text-lg font-semibold">{setupQuery.data?.hasWorkspace ? "Configured" : "Missing"}</p>
              <p className="mt-1 text-[13px] text-muted-foreground">Initial evidence workspace state</p>
            </Card>
            <Card className="p-4">
              <p className="text-[12px] font-medium uppercase text-muted-foreground">Runtime</p>
              <p className="mt-3 text-lg font-semibold">Browser API</p>
              <p className="mt-1 text-[13px] text-muted-foreground">Connected through the current session</p>
            </Card>
          </div>
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h3 className="text-[15px] font-semibold">Storage health</h3>
                <p className="mt-1 text-[13px] text-muted-foreground">Runs the existing storage verification check without exposing secrets.</p>
              </div>
              <Button type="button" variant="outline" size="sm" onClick={() => void handleVerifyStorage()} disabled={storageLoading}>
                {storageLoading ? "Checking..." : "Verify storage"}
              </Button>
            </div>
            {storageError && <Card className="p-4 text-[13px] text-destructive">{storageError}</Card>}
            {storageResult && (
              <Card className="p-4">
                <div className="flex flex-wrap items-center gap-3">
                  <Badge variant={storageResult.ok ? "green" : "red"}>{storageResult.ok ? "Healthy" : "Failed"}</Badge>
                  <span className="text-[13px] text-muted-foreground">Type: {storageResult.storageType ?? "unknown"}</span>
                  <span className="text-[13px] text-muted-foreground">Bundles: {storageResult.bundleCount ?? 0}</span>
                </div>
                {storageResult.error && <p className="mt-3 text-[13px] text-destructive">{storageResult.error}</p>}
              </Card>
            )}
          </section>
        </div>
      )}
    </AdminShell>
  );
}

function SettingsPage() {
  const auth = useAuth();
  const keysQuery = useQuery({
    queryKey: ["settings", "api-keys"],
    queryFn: () => api.getMyApiKeys(),
    enabled: auth.isAuthenticated,
  });

  return (
    <RequireAuth>
      <div className="min-h-screen bg-background">
        <Header
          title="My Settings"
          userName={auth.user?.username}
          nav={
            <div className="flex items-center gap-1">
              {auth.user?.role === "admin" && <Link to="/admin" className="rounded-md px-3 py-2 text-[13px] text-muted-foreground transition-colors duration-150 hover:bg-white/4 hover:text-foreground">Admin</Link>}
              <Link to="/" className="rounded-md px-3 py-2 text-[13px] text-muted-foreground transition-colors duration-150 hover:bg-white/4 hover:text-foreground">Workspaces</Link>
            </div>
          }
        />
        <main className="mx-auto max-w-5xl px-6 py-8">
          {keysQuery.isLoading ? (
            <Card className="p-10 text-center text-muted-foreground">Loading settings...</Card>
          ) : keysQuery.error ? (
            <Card className="p-10 text-center text-destructive">{keysQuery.error instanceof Error ? keysQuery.error.message : "Failed to load settings"}</Card>
          ) : (
            <div className="app-fade-up space-y-10">
              <section className="space-y-4">
                <div className="flex items-end gap-6">
                  <div>
                    <h2 className="text-xl font-semibold">My API Keys</h2>
                    <p className="mt-1 text-[13px] text-muted-foreground">Create and manage your personal API keys.</p>
                  </div>
                  <div className="h-px flex-1 bg-border" />
                </div>
                <UserApiKeyManager initialKeys={keysQuery.data?.keys ?? []} />
              </section>
            </div>
          )}
        </main>
      </div>
    </RequireAuth>
  );
}

type SetupStep = "admin" | "storage" | "workspace" | "done";
type SetupPendingMode = "loading" | "redirecting" | "unresolved";

function SetupPendingState({
  mode,
  onRetry,
}: {
  mode: SetupPendingMode;
  onRetry: () => void;
}) {
  const isLoading = mode === "loading";
  const copy = {
    loading: {
      title: "Checking setup status",
      detail: "Loading the current setup and sign-in state...",
    },
    redirecting: {
      title: "Sign in required to continue setup",
      detail: "The admin account already exists. Sign in to resume the remaining setup steps.",
    },
    unresolved: {
      title: "Setup state needs attention",
      detail: "The setup wizard could not determine the next step yet. Retry the status check or sign in to continue.",
    },
  }[mode];

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-6">
      <Card className="w-full max-w-md p-6 text-center">
        <div className="flex justify-center">
          <BrandMark />
        </div>
        <div className="mt-8 flex justify-center">
          {isLoading ? <Loader2 className="size-6 animate-spin text-primary" aria-hidden="true" /> : null}
        </div>
        <p className="mt-5 text-sm font-medium text-foreground">{copy.title}</p>
        <p className="mt-2 text-sm text-muted-foreground">{copy.detail}</p>
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          <Button type="button" variant="outline" onClick={onRetry}>
            Retry
          </Button>
          {mode !== "loading" && (
            <Link
              to="/login"
              search={{ callbackUrl: "/setup" }}
              className="inline-flex h-9 items-center rounded-md px-3 text-[13px] text-muted-foreground transition-colors duration-150 hover:bg-white/4 hover:text-foreground"
            >
              Sign in
            </Link>
          )}
        </div>
      </Card>
    </div>
  );
}

export function SetupPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const setupQuery = useQuery({
    queryKey: ["setup", "status"],
    queryFn: () => api.setupStatus(),
    retry: false,
  });

  const auth = useAuth();
  const [step, setStep] = React.useState<SetupStep | null>(null);
  const [pendingTimedOut, setPendingTimedOut] = React.useState(false);
  const timerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(() => {
    return () => { if (timerRef.current) clearTimeout(timerRef.current); };
  }, []);

  React.useEffect(() => {
    if (!setupQuery.isLoading && !(setupQuery.data?.hasAdmin && auth.isLoading) && step !== null) {
      setPendingTimedOut(false);
      return;
    }

    const timeout = setTimeout(() => setPendingTimedOut(true), 8000);
    return () => clearTimeout(timeout);
  }, [auth.isLoading, setupQuery.data?.hasAdmin, setupQuery.isLoading, step]);

  // Determine initial step once status and auth are known
  React.useEffect(() => {
    if (setupQuery.isLoading || step !== null) return;
    if (setupQuery.data && !setupQuery.data.needsSetup) {
      void navigate({ to: "/" });
    } else if (setupQuery.data?.hasAdmin && auth.isLoading) {
      return;
    } else if (setupQuery.data?.hasAdmin && !auth.isAuthenticated) {
      // Admin exists but not logged in — must authenticate before completing setup
      void navigate({ to: "/login", search: { callbackUrl: "/setup" } });
    } else {
      setStep(setupQuery.data?.hasAdmin ? "storage" : "admin");
    }
  }, [setupQuery.isLoading, setupQuery.data, auth.isLoading, auth.isAuthenticated, step, navigate]);

  const [error, setError] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [username, setUsername] = React.useState("admin");
  const [password, setPassword] = React.useState("");
  const [setupToken, setSetupToken] = React.useState("");
  const [passwordConfirm, setPasswordConfirm] = React.useState("");
  const [wsSlug, setWsSlug] = React.useState("default");
  const [wsName, setWsName] = React.useState("Default");
  const [wsDesc, setWsDesc] = React.useState("");
  const [storageResult, setStorageResult] = React.useState<{ ok: boolean; storageType?: string; bundleCount?: number; error?: string } | null>(null);

  async function handleCreateAdmin() {
    if (!setupToken.trim()) { setError("Enter the setup token"); return; }
    if (password !== passwordConfirm) { setError("Passwords do not match"); return; }
    if (Array.from(password).length < 12) { setError("Password must be at least 12 characters"); return; }
    setError(""); setLoading(true);
    try {
      await api.setupAdmin(username, password, setupToken);
      setSetupToken("");
      setPassword("");
      setPasswordConfirm("");
      await queryClient.invalidateQueries({ queryKey: ["auth", "me"] });
      setStep("storage");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create admin");
    } finally { setLoading(false); }
  }

  async function handleVerifyStorage() {
    setError(""); setLoading(true);
    try {
      const data = await api.setupVerifyStorage();
      setStorageResult(data);
      if (data.ok) {
        timerRef.current = setTimeout(() => setStep("workspace"), 800);
      }
    } catch (err) {
      setStorageResult({ ok: false, error: err instanceof Error ? err.message : "Network error" });
    } finally { setLoading(false); }
  }

  async function handleCreateWorkspace() {
    setError(""); setLoading(true);
    try {
      await api.setupWorkspace(wsSlug, wsName, wsDesc || undefined);
      setStep("done");
      await queryClient.invalidateQueries({ queryKey: ["setup", "status"] });
      timerRef.current = setTimeout(() => { void navigate({ to: "/" }); }, 1500);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create workspace");
    } finally { setLoading(false); }
  }

  const steps: { key: SetupStep; label: string }[] = [
    { key: "admin", label: "Admin account" },
    { key: "storage", label: "Storage" },
    { key: "workspace", label: "Workspace" },
  ];
  const stepOrder: SetupStep[] = ["admin", "storage", "workspace", "done"];
  const currentIndex = step ? stepOrder.indexOf(step) : 0;

  if (setupQuery.error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-6">
        <Card className="w-full max-w-md p-6 text-center">
          <div className="flex justify-center">
            <BrandMark />
          </div>
          <p className="mt-8 text-sm font-medium text-foreground">Could not load setup status</p>
          <p className="mt-2 text-sm text-destructive">{getErrorMessage(setupQuery.error, "Unexpected setup error")}</p>
          <Button type="button" variant="outline" className="mt-5" onClick={() => void setupQuery.refetch()}>
            Retry
          </Button>
        </Card>
      </div>
    );
  }

  if (setupQuery.isLoading || (setupQuery.data?.hasAdmin && auth.isLoading)) {
    return (
      <SetupPendingState
        mode={pendingTimedOut ? "unresolved" : "loading"}
        onRetry={() => {
          setPendingTimedOut(false);
          void setupQuery.refetch();
          void queryClient.invalidateQueries({ queryKey: ["auth", "me"] });
        }}
      />
    );
  }

  if (step === null) {
    return (
      <SetupPendingState
        mode={setupQuery.data?.hasAdmin && !auth.isAuthenticated ? "redirecting" : "unresolved"}
        onRetry={() => {
          setPendingTimedOut(false);
          void setupQuery.refetch();
          void queryClient.invalidateQueries({ queryKey: ["auth", "me"] });
        }}
      />
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <div className="mx-auto w-full max-w-lg p-6">
        <div className="space-y-8">
          <div className="text-center">
            <BrandMark />
            <h1 className="mt-6 text-2xl font-bold">Evidence Browser Setup</h1>
            <p className="mt-2 text-sm text-muted-foreground">Complete the initial setup</p>
          </div>

          <div className="flex items-center justify-center gap-2">
            {steps.map((s, i) => {
              const done = currentIndex > i || step === "done";
              const active = s.key === step;
              return (
                <div key={s.key} className="flex items-center gap-2">
                  <div className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-medium ${done ? "bg-primary text-primary-foreground" : active ? "border-2 border-primary text-primary" : "border border-muted-foreground/30 text-muted-foreground"}`}>
                    {done ? "✓" : i + 1}
                  </div>
                  <span className={`hidden text-xs sm:inline ${active ? "text-foreground" : "text-muted-foreground"}`}>{s.label}</span>
                  {i < steps.length - 1 && <span className="text-muted-foreground">›</span>}
                </div>
              );
            })}
          </div>

          <div className="rounded-lg border border-border p-6 space-y-4">
            {step === "admin" && (
              <>
                <p className="text-sm font-medium">Create an admin account</p>
                <div className="space-y-3">
                  <div className="space-y-1">
                    <label htmlFor="setup-token" className="text-sm">Setup token</label>
                    <input
                      id="setup-token"
                      type="password"
                      autoComplete="off"
                      required
                      aria-describedby="setup-token-help"
                      value={setupToken}
                      onChange={(e) => setSetupToken(e.target.value)}
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm transition-colors duration-150 focus:border-primary focus:outline-none focus:ring-3 focus:ring-ring"
                    />
                    <p id="setup-token-help" className="text-xs text-muted-foreground">
                      Use the token from the server startup logs or the configured SETUP_TOKEN.
                    </p>
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="setup-username" className="text-sm">Username</label>
                    <input id="setup-username" value={username} onChange={(e) => setUsername(e.target.value)} className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring" />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="setup-password" className="text-sm">Password</label>
                    <input id="setup-password" type="password" autoComplete="new-password" minLength={12} placeholder="At least 12 characters" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring" />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="setup-password-confirm" className="text-sm">Confirm password</label>
                    <input id="setup-password-confirm" type="password" autoComplete="new-password" value={passwordConfirm} onChange={(e) => setPasswordConfirm(e.target.value)} className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring" />
                  </div>
                </div>
                {error && <p className="text-sm text-destructive">{error}</p>}
                <button onClick={handleCreateAdmin} disabled={loading} className="w-full rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50">
                  {loading ? "Processing..." : "Next"}
                </button>
              </>
            )}

            {step === "storage" && (
              <>
                <p className="text-sm font-medium">Verify storage connection</p>
                <p className="text-xs text-muted-foreground">Checks the storage configured through environment variables. To change it, update the environment and restart.</p>
                {storageResult && (
                  <div className={`rounded-md p-3 text-sm ${storageResult.ok ? "bg-green-950 text-green-300" : "bg-destructive/10 text-destructive"}`}>
                    {storageResult.ok ? `Connection successful (${storageResult.bundleCount} bundles found, type: ${storageResult.storageType})` : `Connection failed: ${storageResult.error}`}
                  </div>
                )}
                {error && <p className="text-sm text-destructive">{error}</p>}
                <button onClick={handleVerifyStorage} disabled={loading} className="w-full rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50">
                  {loading ? "Checking..." : "Check connection"}
                </button>
                <button onClick={() => setStep("workspace")} className="w-full rounded-md border border-border px-4 py-2 text-sm text-muted-foreground hover:text-foreground">
                  Skip
                </button>
              </>
            )}

            {step === "workspace" && (
              <>
                <p className="text-sm font-medium">Create your first workspace</p>
                <div className="space-y-3">
                  <div className="space-y-1">
                    <label htmlFor="ws-slug" className="text-sm">Slug (URL path)</label>
                    <input id="ws-slug" value={wsSlug} onChange={(e) => setWsSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))} placeholder="my-workspace" className="w-full rounded-md border border-input bg-background px-3 py-2 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-ring" />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="ws-name" className="text-sm">Name</label>
                    <input id="ws-name" value={wsName} onChange={(e) => setWsName(e.target.value)} placeholder="My Workspace" className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring" />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="ws-desc" className="text-sm">Description (optional)</label>
                    <input id="ws-desc" value={wsDesc} onChange={(e) => setWsDesc(e.target.value)} className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring" />
                  </div>
                </div>
                {error && <p className="text-sm text-destructive">{error}</p>}
                <button onClick={handleCreateWorkspace} disabled={loading} className="w-full rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50">
                  {loading ? "Creating..." : "Finish"}
                </button>
              </>
            )}

            {step === "done" && (
              <div className="py-4 text-center space-y-2">
                <div className="text-4xl">✓</div>
                <p className="font-medium">Setup complete.</p>
                <p className="text-sm text-muted-foreground">Opening the dashboard...</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

const rootRoute = createRootRoute({ component: RootLayout });
const homeRoute = createRoute({ getParentRoute: () => rootRoute, path: "/", component: WorkspacesPage });
const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/login",
  validateSearch: validateLoginSearch,
  component: LoginPage,
});
const workspaceRoute = createRoute({ getParentRoute: () => rootRoute, path: "/w/$ws", component: WorkspacePage });
const bundleRoute = createRoute({ getParentRoute: () => rootRoute, path: "/w/$ws/b/$bundleId", component: BundleRoutePage });
const bundleFileRoute = createRoute({ getParentRoute: () => rootRoute, path: "/w/$ws/b/$bundleId/f", validateSearch: (search: Record<string, unknown>) => ({ path: typeof search.path === "string" ? search.path : "" }), component: BundleFileRoutePage });
const shareRoute = createRoute({ getParentRoute: () => rootRoute, path: "/s/$token", component: ShareRoutePage });
const shareFileRoute = createRoute({ getParentRoute: () => rootRoute, path: "/s/$token/f", validateSearch: (search: Record<string, unknown>) => ({ path: typeof search.path === "string" ? search.path : "" }), component: ShareFileRoutePage });
const adminRoute = createRoute({ getParentRoute: () => rootRoute, path: "/admin", component: AdminOverviewPage });
const adminUsersRoute = createRoute({ getParentRoute: () => rootRoute, path: "/admin/users", component: AdminUsersPage });
const adminWorkspacesRoute = createRoute({ getParentRoute: () => rootRoute, path: "/admin/workspaces", component: AdminWorkspacesPage });
const adminApiKeysRoute = createRoute({ getParentRoute: () => rootRoute, path: "/admin/api-keys", component: AdminApiKeysPage });
const adminSystemRoute = createRoute({ getParentRoute: () => rootRoute, path: "/admin/system", component: AdminSystemPage });
const settingsRoute = createRoute({ getParentRoute: () => rootRoute, path: "/settings", component: SettingsPage });
const setupRoute = createRoute({ getParentRoute: () => rootRoute, path: "/setup", component: SetupPage });
const routeTree = rootRoute.addChildren([
  homeRoute,
  loginRoute,
  workspaceRoute,
  bundleRoute,
  bundleFileRoute,
  shareRoute,
  shareFileRoute,
  adminRoute,
  adminUsersRoute,
  adminWorkspacesRoute,
  adminApiKeysRoute,
  adminSystemRoute,
  settingsRoute,
  setupRoute,
]);
const router = createRouter({
  routeTree,
  defaultPreload: "intent",
  defaultErrorComponent: DefaultRouterErrorComponent,
  defaultNotFoundComponent: DefaultNotFoundComponent,
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

export function AppRouter() {
  return <RouterProvider router={router} />;
}
