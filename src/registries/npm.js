/**
 * npm registry API client
 */

export async function fetchNpmPackage(name) {
  const res = await fetch(`https://registry.npmjs.org/${encodeURIComponent(name)}`, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(8000),
  });

  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`npm registry error: ${res.status}`);

  const data = await res.json();
  return data;
}

export async function fetchNpmDownloads(name) {
  try {
    const res = await fetch(
      `https://api.npmjs.org/downloads/point/last-month/${encodeURIComponent(name)}`,
      { signal: AbortSignal.timeout(5000) },
    );
    if (!res.ok) return 0;
    const data = await res.json();
    return data.downloads || 0;
  } catch {
    return 0;
  }
}

export function parseNpmMetadata(data) {
  if (!data) return null;

  const times = data.time || {};
  const created = times.created ? new Date(times.created) : null;
  const modified = times.modified ? new Date(times.modified) : null;
  const versionCount = Object.keys(times).filter(
    (k) => k !== "created" && k !== "modified",
  ).length;

  const maintainers = data.maintainers || [];
  const latest = data["dist-tags"]?.latest;
  const latestData = latest ? data.versions?.[latest] : null;

  const hasPostinstall = !!(
    latestData?.scripts?.postinstall ||
    latestData?.scripts?.preinstall ||
    latestData?.scripts?.install
  );

  const dependencies = latestData?.dependencies || {};
  const depCount = Object.keys(dependencies).length;

  const readme = data.readme || "";
  const repository = latestData?.repository;
  const hasRepo = !!(
    repository &&
    (typeof repository === "string"
      ? repository.length > 0
      : repository.url?.length > 0)
  );

  // Estimate unpackedSize from latest version dist
  const unpackedSize = latestData?.dist?.unpackedSize || 0;

  return {
    name: data.name,
    created,
    modified,
    versionCount,
    maintainers,
    maintainerCount: maintainers.length,
    hasPostinstall,
    depCount,
    readmeLength: readme.length,
    hasRepo,
    repoUrl: typeof repository === "string" ? repository : repository?.url,
    unpackedSize,
    latest,
    description: data.description || "",
  };
}
