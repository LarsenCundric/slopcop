#!/usr/bin/env node

import { scorePackage, scorePackages } from "./scorer.js";
import { renderHeader, renderResult, renderInstallPrompt, renderScanTable } from "./display.js";
import chalk from "chalk";
import { createInterface } from "readline";
import { execFileSync } from "child_process";
import { readFileSync, existsSync } from "fs";
import { join } from "path";

const args = process.argv.slice(2);
const jsonMode = args.includes("--json");
const command = args[0];

function detectRegistry() {
  if (args.includes("--pypi") || args.includes("--pip")) return "pypi";
  if (args.includes("--npm")) return "npm";
  return "npm";
}

async function handleInstall() {
  // slopcop install <package> [<package2>...] [--pypi] [--npm]
  const packages = args.slice(1).filter((a) => !a.startsWith("-"));
  const registry = detectRegistry();

  if (packages.length === 0) {
    console.log(chalk.red("\n  Usage: slopcop install <package> [--pypi|--npm]\n"));
    process.exit(1);
  }

  renderHeader();

  for (const pkg of packages) {
    console.log(chalk.gray(`  Checking ${pkg}...`));
    const result = await scorePackage(pkg, registry);
    console.log();
    renderResult(result);

    if (result.verdict === "not_found") {
      console.log(
        chalk.cyan("  Skipping install — package doesn't exist.\n"),
      );
      continue;
    }

    if (result.verdict === "dangerous" || result.verdict === "suspicious") {
      renderInstallPrompt(result);

      const proceed = await askUser(
        result.verdict === "dangerous"
          ? chalk.red("  Install anyway? This looks dangerous. [y/N] ")
          : chalk.yellow("  Install anyway? [y/N] "),
      );

      if (!proceed) {
        console.log(chalk.gray("  Skipped.\n"));
        continue;
      }
    }

    // Run the actual install
    const installer = registry === "npm" ? "npm" : "pip";
    console.log(chalk.gray(`  Running: ${installer} install ${pkg}\n`));
    try {
      execFileSync(installer, ["install", pkg], { stdio: "inherit" });
    } catch {
      console.log(chalk.red(`\n  Install failed.\n`));
    }
  }
}

async function handleCheck() {
  // slopcop check <package> [--pypi] [--npm] [--json]
  const packages = args.slice(1).filter((a) => !a.startsWith("-"));
  const registry = detectRegistry();

  if (packages.length === 0) {
    if (!jsonMode) console.log(chalk.red("\n  Usage: slopcop check <package> [--pypi|--npm] [--json]\n"));
    process.exit(1);
  }

  if (jsonMode) {
    const results = await Promise.all(packages.map((p) => scorePackage(p, registry)));
    console.log(JSON.stringify(results.length === 1 ? results[0] : results, null, 2));
    return;
  }

  renderHeader();

  for (const pkg of packages) {
    console.log(chalk.gray(`  Checking ${pkg}...`));
    const result = await scorePackage(pkg, registry);
    console.log();
    renderResult(result);
  }
}

async function handleScan() {
  // slopcop scan — scan package.json or requirements.txt in cwd
  const cwd = process.cwd();
  let packages = [];
  let registry = "npm";

  const pkgJsonPath = join(cwd, "package.json");
  const requirementsPath = join(cwd, "requirements.txt");
  const pyprojectPath = join(cwd, "pyproject.toml");

  if (args.includes("--pypi") || args.includes("--pip")) {
    registry = "pypi";
  }

  if (registry === "npm" && existsSync(pkgJsonPath)) {
    try {
      const pkgJson = JSON.parse(readFileSync(pkgJsonPath, "utf8"));
      const deps = {
        ...pkgJson.dependencies,
        ...pkgJson.devDependencies,
      };
      packages = Object.keys(deps);
    } catch (e) {
      console.log(chalk.red(`\n  Failed to parse package.json: ${e.message}\n`));
      process.exit(1);
    }
  } else if (registry === "pypi" && existsSync(requirementsPath)) {
    try {
      const content = readFileSync(requirementsPath, "utf8");
      packages = content
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line && !line.startsWith("#") && !line.startsWith("-"))
        .map((line) => line.split(/[>=<!\[;]/)[0].trim())
        .filter(Boolean);
    } catch (e) {
      console.log(chalk.red(`\n  Failed to parse requirements.txt: ${e.message}\n`));
      process.exit(1);
    }
  } else {
    console.log(chalk.red("\n  No package.json or requirements.txt found in current directory."));
    console.log(chalk.gray("  Use --pypi to scan requirements.txt or --npm for package.json.\n"));
    process.exit(1);
  }

  if (packages.length === 0) {
    console.log(chalk.gray("\n  No dependencies found to scan.\n"));
    return;
  }

  // Check packages in batches of 5 for speed
  const results = [];
  const batchSize = 5;

  if (!jsonMode) {
    renderHeader();
    console.log(chalk.gray(`  Scanning ${packages.length} ${registry} packages...\n`));
  }

  for (let i = 0; i < packages.length; i += batchSize) {
    const batch = packages.slice(i, i + batchSize);
    const batchResults = await scorePackages(batch, registry);
    results.push(...batchResults);

    if (!jsonMode) {
      const done = Math.min(i + batchSize, packages.length);
      process.stdout.write(
        chalk.gray(`\r  Checked ${done}/${packages.length} packages`),
      );
    }
  }

  if (jsonMode) {
    console.log(JSON.stringify(results, null, 2));
  } else {
    console.log("\n");
    renderScanTable(results);
  }
}

function showHelp() {
  console.log();
  console.log(chalk.red.bold("  SlopCop") + chalk.gray(" — protect yourself from slopsquatting"));
  console.log();
  console.log(chalk.white("  Usage:"));
  console.log(`    ${chalk.cyan("slopcop install <pkg>")}   Check & install a package`);
  console.log(`    ${chalk.cyan("slopcop check <pkg>")}     Check a package without installing`);
  console.log(`    ${chalk.cyan("slopcop scan")}             Scan all deps in package.json or requirements.txt`);
  console.log();
  console.log(chalk.white("  Flags:"));
  console.log(`    ${chalk.cyan("--npm")}                    Use npm registry (default)`);
  console.log(`    ${chalk.cyan("--pypi")}                   Use PyPI registry`);
  console.log(`    ${chalk.cyan("--json")}                   Output results as JSON (for agents/CI)`);
  console.log();
  console.log(chalk.white("  Examples:"));
  console.log(chalk.gray("    slopcop install flask-utils --pypi"));
  console.log(chalk.gray("    slopcop check react-native-helper"));
  console.log(chalk.gray("    slopcop scan"));
  console.log(chalk.gray("    slopcop scan --pypi"));
  console.log();
}

function askUser(prompt) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    rl.question(prompt, (answer) => {
      rl.close();
      resolve(answer.toLowerCase() === "y");
    });
  });
}

async function main() {
  switch (command) {
    case "install":
    case "i":
      await handleInstall();
      break;
    case "check":
    case "c":
      await handleCheck();
      break;
    case "scan":
    case "s":
      await handleScan();
      break;
    case "help":
    case "--help":
    case "-h":
      showHelp();
      break;
    default:
      if (!command) {
        showHelp();
      } else {
        // If first arg looks like a package name, treat as check
        await handleCheck();
      }
  }
}

main().catch((err) => {
  console.error(chalk.red(`\n  Error: ${err.message}\n`));
  process.exit(1);
});
