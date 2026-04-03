/**
 * PyPI JSON API client
 */

export async function fetchPypiPackage(name) {
  const res = await fetch(`https://pypi.org/pypi/${encodeURIComponent(name)}/json`, {
    signal: AbortSignal.timeout(8000),
  });

  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`PyPI API error: ${res.status}`);

  const data = await res.json();
  return data;
}

export function parsePypiMetadata(data) {
  if (!data) return null;

  const info = data.info || {};
  const releases = data.releases || {};
  const versionCount = Object.keys(releases).length;

  // Find the earliest release date
  let created = null;
  for (const version of Object.values(releases)) {
    for (const file of version) {
      const d = file.upload_time_iso_8601
        ? new Date(file.upload_time_iso_8601)
        : null;
      if (d && (!created || d < created)) created = d;
    }
  }

  const hasRepo = !!(
    info.project_url ||
    info.home_page ||
    info.project_urls?.Source ||
    info.project_urls?.Homepage ||
    info.project_urls?.Repository
  );

  const repoUrl =
    info.project_urls?.Source ||
    info.project_urls?.Repository ||
    info.project_urls?.Homepage ||
    info.home_page ||
    "";

  // Check for setup.py / postinstall-like scripts by examining classifiers and description
  const description = info.description || info.summary || "";

  return {
    name: info.name,
    created,
    modified: null,
    versionCount,
    maintainers: [{ name: info.author || info.maintainer || "unknown" }],
    maintainerCount: info.author ? 1 : 0,
    hasPostinstall: false, // PyPI doesn't expose this directly
    depCount: (info.requires_dist || []).length,
    readmeLength: description.length,
    hasRepo,
    repoUrl,
    unpackedSize: 0, // Not available via API
    latest: info.version,
    description: info.summary || "",
  };
}
