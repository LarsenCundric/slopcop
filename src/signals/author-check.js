/**
 * Author reputation signals — checks if the maintainer is new/suspicious.
 * Works by looking up the maintainer's other packages on npm.
 */

/**
 * Check npm maintainer reputation.
 * @param {object[]} maintainers — array of { name, email } from npm metadata
 * @returns {Promise<{ score: number, reasons: string[] }>}
 */
export async function checkNpmAuthorReputation(maintainers) {
  if (!maintainers || maintainers.length === 0) {
    return { score: 0.1, reasons: ["No maintainers listed"] };
  }

  const reasons = [];
  let score = 0;

  // Check the first maintainer's package count
  const maintainer = maintainers[0];
  if (!maintainer.name) return { score: 0, reasons: [] };

  try {
    const res = await fetch(
      `https://registry.npmjs.org/-/v1/search?text=maintainer:${encodeURIComponent(maintainer.name)}&size=1`,
      { signal: AbortSignal.timeout(5000) },
    );

    if (res.ok) {
      const data = await res.json();
      const totalPackages = data.total || 0;

      if (totalPackages <= 1) {
        score += 0.2;
        reasons.push(`Maintainer "${maintainer.name}" has only ${totalPackages} package${totalPackages === 1 ? "" : "s"}`);
      } else if (totalPackages <= 3) {
        score += 0.1;
        reasons.push(`Maintainer "${maintainer.name}" has only ${totalPackages} packages`);
      }
    }
  } catch {
    // API failure — don't penalize
  }

  return { score, reasons };
}

/**
 * Check PyPI author reputation.
 * PyPI doesn't have a maintainer search API, so this is more limited.
 * @param {string} authorName
 * @returns {{ score: number, reasons: string[] }}
 */
export function checkPypiAuthorReputation(authorName) {
  if (!authorName || authorName === "unknown" || authorName === "UNKNOWN") {
    return { score: 0.1, reasons: ["No author listed"] };
  }
  return { score: 0, reasons: [] };
}
