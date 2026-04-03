import chalk from "chalk";
import Table from "cli-table3";

function riskColor(verdict) {
  if (verdict === "dangerous") return chalk.red;
  if (verdict === "suspicious") return chalk.yellow;
  if (verdict === "not_found") return chalk.cyan;
  return chalk.green;
}

function riskIcon(verdict) {
  if (verdict === "dangerous") return chalk.red("  DANGEROUS");
  if (verdict === "suspicious") return chalk.yellow("  SUSPICIOUS");
  if (verdict === "not_found") return chalk.cyan("  NOT FOUND");
  return chalk.green("  SAFE");
}

function scoreBar(score) {
  const filled = Math.round(score * 20);
  const empty = 20 - filled;
  let color;
  if (score >= 0.7) color = chalk.red;
  else if (score >= 0.4) color = chalk.yellow;
  else color = chalk.green;
  return color("█".repeat(filled)) + chalk.gray("░".repeat(empty)) + chalk.gray(` ${(score * 100).toFixed(0)}%`);
}

export function renderHeader() {
  console.log();
  console.log(chalk.red.bold(" ┌─────────────────────────────────────┐"));
  console.log(chalk.red.bold(" │") + chalk.white.bold("  SlopCop                            ") + chalk.red.bold("│"));
  console.log(chalk.red.bold(" │") + chalk.gray("  protecting you from slopsquatting  ") + chalk.red.bold("│"));
  console.log(chalk.red.bold(" └─────────────────────────────────────┘"));
  console.log();
}

export function renderResult(result) {
  const color = riskColor(result.verdict);

  console.log(color.bold(`  ${result.name}`) + chalk.gray(` (${result.registry})`));
  console.log();

  if (result.verdict === "not_found") {
    console.log(chalk.cyan("  This package does not exist on the registry."));
    console.log(chalk.gray("  If an AI suggested this package, it was hallucinated."));
    console.log();
    return;
  }

  if (result.verdict === "pass" && result.signals.length <= 1) {
    console.log(chalk.green("  ✓ No suspicious signals detected"));
    console.log();
    return;
  }

  // Risk score bar
  console.log(`  Risk: ${scoreBar(result.score)}`);
  console.log(`  Verdict: ${riskIcon(result.verdict)}`);
  console.log();

  // Signals
  if (result.signals.length > 0) {
    console.log(chalk.white.bold("  Signals:"));
    for (const signal of result.signals) {
      const icon = result.score >= 0.4 ? chalk.yellow("  ⚠") : chalk.gray("  ·");
      console.log(`${icon} ${chalk.gray(signal)}`);
    }
    console.log();
  }

  // Metadata summary
  if (result.meta) {
    const m = result.meta;
    console.log(chalk.white.bold("  Package info:"));
    if (m.created) {
      const ageDays = Math.floor((Date.now() - m.created.getTime()) / (1000 * 60 * 60 * 24));
      console.log(chalk.gray(`  · Created: ${ageDays} day${ageDays === 1 ? "" : "s"} ago`));
    }
    console.log(chalk.gray(`  · Versions: ${m.versionCount}`));
    if (m.description) {
      console.log(chalk.gray(`  · Description: ${m.description.slice(0, 80)}`));
    }
    if (m.hasRepo) {
      console.log(chalk.gray(`  · Repository: ${m.repoUrl || "linked"}`));
    } else {
      console.log(chalk.gray("  · Repository: none"));
    }
    console.log();
  }
}

export function renderInstallPrompt(result) {
  if (result.verdict === "dangerous") {
    console.log(chalk.red.bold("  This package has multiple high-risk signals."));
    console.log(chalk.red("  It may be a slopsquatting attack — a malicious package"));
    console.log(chalk.red("  registered under a name that AI models hallucinate."));
    console.log();
  } else if (result.verdict === "suspicious") {
    console.log(chalk.yellow("  This package has some suspicious signals."));
    console.log(chalk.yellow("  Verify it's the package you intended to install."));
    console.log();
  }
}

export function renderScanTable(results) {
  renderHeader();

  if (results.length === 0) {
    console.log(chalk.green("  No dependencies to scan."));
    console.log();
    return;
  }

  const table = new Table({
    chars: {
      top: "─", "top-mid": "┬", "top-left": "┌", "top-right": "┐",
      bottom: "─", "bottom-mid": "┴", "bottom-left": "└", "bottom-right": "┘",
      left: "│", "left-mid": "├", mid: "─", "mid-mid": "┼",
      right: "│", "right-mid": "┤", middle: "│",
    },
    style: { head: [], border: ["gray"], "padding-left": 1, "padding-right": 1 },
    head: [
      chalk.cyan.bold("PACKAGE"),
      chalk.cyan.bold("RISK"),
      chalk.cyan.bold("VERDICT"),
      chalk.cyan.bold("TOP SIGNAL"),
    ],
  });

  let dangerCount = 0;
  let warnCount = 0;

  for (const r of results) {
    const color = riskColor(r.verdict);
    const pct = `${(r.score * 100).toFixed(0)}%`;
    const topSignal = r.signals[0] || "—";

    if (r.verdict === "dangerous") dangerCount++;
    if (r.verdict === "suspicious") warnCount++;

    table.push([
      color.bold(r.name),
      r.score >= 0.7 ? chalk.red(pct) : r.score >= 0.4 ? chalk.yellow(pct) : chalk.green(pct),
      riskIcon(r.verdict).trim(),
      chalk.gray(topSignal.length > 45 ? topSignal.slice(0, 44) + "…" : topSignal),
    ]);
  }

  console.log(table.toString());
  console.log();

  if (dangerCount > 0) {
    console.log(chalk.red.bold(`  ${dangerCount} dangerous package${dangerCount > 1 ? "s" : ""} found!`));
  }
  if (warnCount > 0) {
    console.log(chalk.yellow(`  ${warnCount} suspicious package${warnCount > 1 ? "s" : ""} found.`));
  }
  if (dangerCount === 0 && warnCount === 0) {
    console.log(chalk.green("  ✓ All dependencies look clean."));
  }
  console.log();
}
