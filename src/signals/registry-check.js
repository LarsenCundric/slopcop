/**
 * Registry metadata signals — age, downloads, author, code indicators
 */

/**
 * Analyze registry metadata and return risk signals.
 * @param {object} meta — parsed metadata from npm or pypi
 * @param {number} downloads — monthly download count (npm only, 0 for pypi)
 * @returns {{ score: number, reasons: string[] }}
 */
export function analyzeRegistryMetadata(meta, downloads = 0) {
  if (!meta) return { score: 0, reasons: [] };

  const reasons = [];
  let score = 0;

  // 1. Package age
  if (meta.created) {
    const ageMs = Date.now() - meta.created.getTime();
    const ageDays = ageMs / (1000 * 60 * 60 * 24);

    if (ageDays < 7) {
      score += 0.3;
      reasons.push(`Created ${Math.floor(ageDays)} day${Math.floor(ageDays) === 1 ? "" : "s"} ago`);
    } else if (ageDays < 30) {
      score += 0.15;
      reasons.push(`Created ${Math.floor(ageDays)} days ago`);
    } else if (ageDays < 90) {
      score += 0.05;
      reasons.push(`Created ${Math.floor(ageDays)} days ago`);
    }
  }

  // 2. Download count (npm)
  if (downloads !== undefined) {
    if (downloads < 100 && meta.created) {
      const ageDays = (Date.now() - meta.created.getTime()) / (1000 * 60 * 60 * 24);
      if (ageDays > 30) {
        score += 0.15;
        reasons.push(`Only ${downloads} downloads/month despite being ${Math.floor(ageDays)} days old`);
      }
    }
  }

  // 3. Version count
  if (meta.versionCount <= 1) {
    score += 0.15;
    reasons.push("Only 1 published version");
  } else if (meta.versionCount === 2) {
    score += 0.05;
    reasons.push("Only 2 published versions");
  }

  // 4. Postinstall script (BIG red flag)
  if (meta.hasPostinstall) {
    score += 0.3;
    reasons.push("Has pre/post-install script (common malware vector)");
  }

  // 5. No source repository
  if (!meta.hasRepo) {
    score += 0.15;
    reasons.push("No source repository linked");
  }

  // 6. README quality
  if (meta.readmeLength < 100) {
    score += 0.1;
    reasons.push("No meaningful README");
  } else if (meta.readmeLength < 300) {
    score += 0.05;
    reasons.push("Very short README");
  }

  // 7. Tiny package with install script
  if (meta.unpackedSize > 0 && meta.unpackedSize < 5000 && meta.hasPostinstall) {
    score += 0.2;
    reasons.push(`Tiny package (${formatSize(meta.unpackedSize)}) with install script`);
  }

  // 8. Zero dependencies (most legit packages have at least one)
  // This is a weak signal on its own but combines well
  if (meta.depCount === 0 && meta.hasPostinstall) {
    score += 0.1;
    reasons.push("Zero dependencies with install script");
  }

  return { score: Math.min(score, 1), reasons };
}

function formatSize(bytes) {
  if (bytes > 1048576) return `${(bytes / 1048576).toFixed(1)} MB`;
  if (bytes > 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}
