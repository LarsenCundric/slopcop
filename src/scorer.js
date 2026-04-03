/**
 * Composite risk scorer — combines all signals into a single verdict.
 */

import { analyzeNamePatterns, findClosestPackage } from "./signals/name-analysis.js";
import { analyzeRegistryMetadata } from "./signals/registry-check.js";
import { checkNpmAuthorReputation, checkPypiAuthorReputation } from "./signals/author-check.js";
import { verifyRepository } from "./signals/repo-check.js";
import { fetchNpmPackage, fetchNpmDownloads, parseNpmMetadata } from "./registries/npm.js";
import { fetchPypiPackage, parsePypiMetadata } from "./registries/pypi.js";
import { POPULAR_NPM, POPULAR_PYPI } from "./data/popular-packages.js";

/**
 * Score a package and return a full risk assessment.
 * @param {string} name — package name
 * @param {"npm"|"pypi"} registry
 * @returns {Promise<RiskAssessment>}
 */
export async function scorePackage(name, registry = "npm") {
  const result = {
    name,
    registry,
    exists: false,
    score: 0,
    verdict: "pass",
    signals: [],
    meta: null,
  };

  // 1. Local name analysis (instant)
  const nameSignals = analyzeNamePatterns(name);
  result.score += nameSignals.score;
  result.signals.push(...nameSignals.reasons);

  const popularList = registry === "npm" ? POPULAR_NPM : POPULAR_PYPI;
  const similarity = findClosestPackage(name, popularList);

  // If the package IS a popular package, it's safe
  if (similarity.distance === 0) {
    return {
      ...result,
      exists: true,
      score: 0,
      verdict: "pass",
      signals: ["This is a well-known package"],
    };
  }

  result.score += similarity.score;
  if (similarity.reasons.length > 0) {
    result.signals.push(...similarity.reasons);
  }

  // 2. Registry API checks
  try {
    let rawData;
    let meta;
    let downloads = 0;

    if (registry === "npm") {
      rawData = await fetchNpmPackage(name);
      if (!rawData) {
        return {
          ...result,
          exists: false,
          score: 0,
          verdict: "not_found",
          signals: [`Package "${name}" does not exist on npm`],
        };
      }
      meta = parseNpmMetadata(rawData);
      downloads = await fetchNpmDownloads(name);
    } else {
      rawData = await fetchPypiPackage(name);
      if (!rawData) {
        return {
          ...result,
          exists: false,
          score: 0,
          verdict: "not_found",
          signals: [`Package "${name}" does not exist on PyPI`],
        };
      }
      meta = parsePypiMetadata(rawData);
    }

    result.exists = true;
    result.meta = meta;

    // Run registry metadata analysis
    const registrySignals = analyzeRegistryMetadata(meta, downloads);
    result.score += registrySignals.score;
    result.signals.push(...registrySignals.reasons);

    // 3. Author reputation + repo verification (in parallel)
    const [authorResult, repoResult] = await Promise.all([
      registry === "npm"
        ? checkNpmAuthorReputation(meta.maintainers)
        : Promise.resolve(checkPypiAuthorReputation(meta.maintainers?.[0]?.name)),
      verifyRepository(meta.repoUrl),
    ]);

    result.score += authorResult.score;
    result.signals.push(...authorResult.reasons);

    result.score += repoResult.score;
    result.signals.push(...repoResult.reasons);

    // 4. If the GitHub repo is verified (real code + activity), discount weak signals.
    // A legit fork with low downloads shouldn't be penalized the same as a slopsquat trap.
    if (repoResult.verified) {
      result.score *= 0.5;
      result.signals.push("Score reduced — verified GitHub repo with real code and activity");
    }
  } catch (err) {
    result.signals.push(`Registry check failed: ${err.message}`);
  }

  // 4. Clamp and determine verdict
  result.score = Math.min(result.score, 1);

  if (result.score >= 0.7) {
    result.verdict = "dangerous";
  } else if (result.score >= 0.4) {
    result.verdict = "suspicious";
  } else {
    result.verdict = "pass";
  }

  return result;
}

/**
 * Score multiple packages in parallel.
 */
export async function scorePackages(names, registry = "npm") {
  return Promise.all(names.map((name) => scorePackage(name, registry)));
}
