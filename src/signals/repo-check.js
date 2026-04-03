/**
 * Repository verification — checks if the linked GitHub repo actually exists,
 * has stars, has recent activity, and looks legitimate.
 */

/**
 * Verify a GitHub repository linked from a package.
 * @param {string|null} repoUrl — repository URL from package metadata
 * @returns {Promise<{ score: number, reasons: string[], verified: boolean }>}
 */
export async function verifyRepository(repoUrl) {
  if (!repoUrl) return { score: 0, reasons: [], verified: false };

  // Extract GitHub owner/repo from various URL formats
  const ghMatch = repoUrl.match(
    /github\.com[/:]([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:#.*)?$/,
  );
  if (!ghMatch) {
    // Non-GitHub repo — can't verify but not suspicious
    return { score: 0, reasons: [], verified: false };
  }

  const owner = ghMatch[1];
  const repo = ghMatch[2];

  try {
    const res = await fetch(`https://api.github.com/repos/${owner}/${repo}`, {
      headers: {
        Accept: "application/vnd.github.v3+json",
        "User-Agent": "slopcop",
      },
      signal: AbortSignal.timeout(5000),
    });

    if (res.status === 404) {
      return {
        score: 0.3,
        reasons: [`Linked GitHub repo ${owner}/${repo} does not exist`],
        verified: false,
      };
    }

    if (!res.ok) return { score: 0, reasons: [], verified: false };

    const data = await res.json();
    const reasons = [];
    let score = 0;

    // Empty repo (no code pushed)
    if (data.size === 0) {
      score += 0.2;
      reasons.push("Linked GitHub repo is empty (no code)");
    }

    // Very new repo
    const created = new Date(data.created_at);
    const ageDays = (Date.now() - created.getTime()) / (1000 * 60 * 60 * 24);
    if (ageDays < 7) {
      score += 0.15;
      reasons.push(`GitHub repo created ${Math.floor(ageDays)} days ago`);
    }

    // No stars and no forks on a supposedly real project
    if (data.stargazers_count === 0 && data.forks_count === 0) {
      score += 0.05;
      reasons.push("GitHub repo has 0 stars and 0 forks");
    }

    // No description
    if (!data.description) {
      score += 0.05;
      reasons.push("GitHub repo has no description");
    }

    // A repo with real code, some age, and any community signal is verified
    const hasCode = data.size > 0;
    const hasAge = ageDays > 30;
    const hasCommunity = data.stargazers_count > 0 || data.forks_count > 0 || data.watchers_count > 1;
    const hasCommits = data.pushed_at && (Date.now() - new Date(data.pushed_at).getTime()) < 365 * 24 * 60 * 60 * 1000;
    const verified = hasCode && (hasAge || hasCommunity || hasCommits);

    if (verified && score === 0) {
      reasons.push("GitHub repo verified — has code and activity");
    }

    return { score: Math.min(score, 0.5), reasons, verified };
  } catch {
    return { score: 0, reasons: [], verified: false };
  }
}
