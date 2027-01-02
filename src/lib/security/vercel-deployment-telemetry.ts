export type VercelDeploymentSummary = {
  status: "available" | "not_configured" | "unavailable";
  projectIdConfigured: boolean;
  productionDeployments24h: number;
  failedDeployments24h: number;
  activeDeployments: number;
  latestProductionState: string | null;
  latestProductionCreatedAt: string | null;
  generatedAt: string;
  limitation?: string;
};

function empty(
  status: VercelDeploymentSummary["status"],
  limitation?: string,
): VercelDeploymentSummary {
  return {
    status,
    projectIdConfigured: Boolean(process.env.VERCEL_PROJECT_ID?.trim()),
    productionDeployments24h: 0,
    failedDeployments24h: 0,
    activeDeployments: 0,
    latestProductionState: null,
    latestProductionCreatedAt: null,
    generatedAt: new Date().toISOString(),
    ...(limitation ? { limitation } : {}),
  };
}

/**
 * Reads deployment metadata only. It never returns deployment logs, source,
 * environment variables, tokens, or private deployment URLs.
 */
export async function getVercelDeploymentSummary(): Promise<VercelDeploymentSummary> {
  const token = process.env.VERCEL_TOKEN?.trim();
  const projectId = process.env.VERCEL_PROJECT_ID?.trim();
  const teamId = process.env.VERCEL_TEAM_ID?.trim();

  if (!token || !projectId) {
    return empty(
      "not_configured",
      "Configure VERCEL_TOKEN and VERCEL_PROJECT_ID as server-only environment variables.",
    );
  }

  const url = new URL("https://api.vercel.com/v7/deployments");
  url.searchParams.set("projectId", projectId);
  url.searchParams.set("target", "production");
  url.searchParams.set("limit", "20");
  if (teamId) url.searchParams.set("teamId", teamId);

  try {
    const response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) {
      return empty(
        "unavailable",
        response.status === 401 || response.status === 403
          ? "Vercel token is invalid or lacks deployment read access."
          : `Vercel deployment API returned HTTP ${response.status}.`,
      );
    }

    const payload: unknown = await response.json();
    if (!payload || typeof payload !== "object" || !Array.isArray((payload as { deployments?: unknown }).deployments)) {
      return empty("unavailable", "Unexpected Vercel deployment API response.");
    }

    const deployments = (payload as { deployments: Array<Record<string, unknown>> }).deployments;
    const since = Date.now() - 24 * 60 * 60 * 1000;
    const recent = deployments.filter((deployment) =>
      typeof deployment.created === "number" && deployment.created >= since,
    );
    const stateOf = (deployment: Record<string, unknown>) =>
      typeof deployment.readyState === "string"
        ? deployment.readyState
        : typeof deployment.state === "string"
          ? deployment.state
          : "UNKNOWN";
    const failedDeployments24h = recent.filter((deployment) => stateOf(deployment) === "ERROR").length;
    const activeDeployments = deployments.filter((deployment) =>
      ["BUILDING", "INITIALIZING", "QUEUED"].includes(stateOf(deployment)),
    ).length;
    const latest = deployments[0];
    const latestCreated = latest && typeof latest.created === "number"
      ? new Date(latest.created).toISOString()
      : null;

    return {
      status: "available",
      projectIdConfigured: true,
      productionDeployments24h: recent.length,
      failedDeployments24h,
      activeDeployments,
      latestProductionState: latest ? stateOf(latest) : null,
      latestProductionCreatedAt: latestCreated,
      generatedAt: new Date().toISOString(),
    };
  } catch {
    return empty("unavailable", "Vercel deployment query timed out or could not connect.");
  }
}
