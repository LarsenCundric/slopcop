/**
 * Name analysis signals — pattern matching and similarity checks
 */

/**
 * Levenshtein distance between two strings
 */
function levenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));

  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] =
        a[i - 1] === b[j - 1]
          ? dp[i - 1][j - 1]
          : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
    }
  }
  return dp[m][n];
}

/**
 * Check if a name looks like a hallucination pattern.
 * Returns { score: 0-1, reasons: string[] }
 */
export function analyzeNamePatterns(name) {
  const reasons = [];
  let score = 0;

  const lower = name.toLowerCase();

  // Suspicious suffixes that LLMs love to hallucinate
  const suspiciousSuffixes = [
    "-utils",
    "-helper",
    "-helpers",
    "-client",
    "-cli",
    "-core",
    "-common",
    "-tools",
    "-toolkit",
    "-sdk",
    "-wrapper",
    "-api",
    "-lib",
    "-extra",
    "-extras",
    "-plus",
    "-pro",
    "-next",
    "-v2",
    "-2",
  ];

  for (const suffix of suspiciousSuffixes) {
    if (lower.endsWith(suffix)) {
      // Check if the prefix is a well-known package
      const prefix = lower.slice(0, -suffix.length);
      if (prefix.length >= 3) {
        score += 0.2;
        reasons.push(`Name follows hallucination pattern: {popular}${suffix}`);
        break;
      }
    }
  }

  // Suspicious prefixes
  const suspiciousPrefixes = [
    "python-",
    "py-",
    "node-",
    "npm-",
    "react-native-",
    "react-",
    "vue-",
    "angular-",
    "flask-",
    "django-",
    "express-",
    "fastapi-",
  ];

  for (const prefix of suspiciousPrefixes) {
    if (lower.startsWith(prefix)) {
      score += 0.15;
      reasons.push(`Name starts with common framework prefix: ${prefix}*`);
      break;
    }
  }

  // Very long names with many hyphens are suspicious
  const hyphenCount = (lower.match(/-/g) || []).length;
  if (hyphenCount >= 3) {
    score += 0.1;
    reasons.push(`Highly compound name (${hyphenCount} hyphens)`);
  }

  return { score: Math.min(score, 0.5), reasons };
}

/**
 * Find the closest popular package to the given name.
 * Returns { closest: string, distance: number, score: 0-1 }
 */
export function findClosestPackage(name, popularPackages) {
  const lower = name.toLowerCase();
  let closest = null;
  let minDist = Infinity;

  for (const pkg of popularPackages) {
    // Skip exact matches — that means the package IS popular
    if (pkg === lower) return { closest: pkg, distance: 0, score: 0 };

    const dist = levenshtein(lower, pkg);
    if (dist < minDist) {
      minDist = dist;
      closest = pkg;
    }
  }

  // Score based on distance relative to name length
  // Distance 1-2 on a package with length > 4 is very suspicious
  let score = 0;
  const reasons = [];

  if (minDist === 1) {
    score = 0.5;
    reasons.push(`1 character away from popular package "${closest}"`);
  } else if (minDist === 2 && lower.length > 5) {
    score = 0.3;
    reasons.push(`2 characters away from popular package "${closest}"`);
  } else if (minDist === 3 && lower.length > 8) {
    score = 0.1;
    reasons.push(`Similar to popular package "${closest}" (distance: ${minDist})`);
  }

  return { closest, distance: minDist, score, reasons };
}
