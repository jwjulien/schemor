import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { SEMVER_REGEX } from "./verify-version.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

function run(cmd, args, options = {}) {
  return execFileSync(cmd, args, {
    cwd: rootDir,
    stdio: "pipe",
    encoding: "utf8",
    ...options,
  });
}

export function updateCargoTomlVersion(content, nextVersion) {
  const pkgSectionMatch = content.match(/(\[package\][\s\S]*?)(?=\r?\n\[|$)/);
  if (!pkgSectionMatch) {
    throw new Error("Could not locate [package] section in src-tauri/Cargo.toml");
  }
  const originalSection = pkgSectionMatch[1];
  const versionLineRegex = /^(\s*version\s*=\s*)"([^"]+)"/m;
  if (!versionLineRegex.test(originalSection)) {
    throw new Error("Could not find version in [package] of src-tauri/Cargo.toml");
  }
  const updatedSection = originalSection.replace(
    versionLineRegex,
    `$1"${nextVersion}"`
  );
  return content.replace(originalSection, updatedSection);
}

function main() {
  const rawArgs = process.argv.slice(2);
  const noGit = rawArgs.includes("--no-git");
  const versionArg = rawArgs.find((a) => !a.startsWith("--"));

  if (!versionArg) {
    console.error(
      "Usage: npm run release:bump <version> [-- --no-git]\n" +
        "Example: npm run release:bump 0.2.0"
    );
    process.exit(1);
  }

  const nextVersion = versionArg.replace(/^v/, "").trim();
  if (!SEMVER_REGEX.test(nextVersion)) {
    console.error(
      `Invalid semver "${versionArg}". Expected format like 0.2.0 or 0.2.0-rc.1.`
    );
    process.exit(1);
  }

  const tagName = `v${nextVersion}`;

  if (!noGit) {
    const status = run("git", ["status", "--porcelain"]).trim();
    if (status) {
      console.error(
        "Working tree has uncommitted changes. Commit or stash your work before running release:bump.\n" +
          status
      );
      process.exit(1);
    }

    const existingTag = run("git", ["tag", "-l", tagName]).trim();
    if (existingTag === tagName) {
      console.error(`Git tag "${tagName}" already exists.`);
      process.exit(1);
    }
  }

  // 1. Update package.json (only if version changed)
  const pkgPath = path.join(rootDir, "package.json");
  const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
  if (pkg.version !== nextVersion) {
    pkg.version = nextVersion;
    fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n", "utf8");
  }

  // 2. Update package-lock.json root version directly (avoids npm 11 --package-lock-only optional-dep pruning bug)
  const pkgLockPath = path.join(rootDir, "package-lock.json");
  if (fs.existsSync(pkgLockPath)) {
    const pkgLock = JSON.parse(fs.readFileSync(pkgLockPath, "utf8"));
    let lockChanged = false;
    if (pkgLock.version !== nextVersion) {
      pkgLock.version = nextVersion;
      lockChanged = true;
    }
    if (pkgLock.packages?.[""] && pkgLock.packages[""].version !== nextVersion) {
      pkgLock.packages[""].version = nextVersion;
      lockChanged = true;
    }
    if (lockChanged) {
      fs.writeFileSync(
        pkgLockPath,
        JSON.stringify(pkgLock, null, 2) + "\n",
        "utf8"
      );
    }
  }

  // 3. Update src-tauri/tauri.conf.json (only if version changed)
  const tauriConfPath = path.join(rootDir, "src-tauri", "tauri.conf.json");
  const tauriConf = JSON.parse(fs.readFileSync(tauriConfPath, "utf8"));
  if (tauriConf.version !== nextVersion) {
    tauriConf.version = nextVersion;
    fs.writeFileSync(
      tauriConfPath,
      JSON.stringify(tauriConf, null, 2) + "\n",
      "utf8"
    );
  }

  // 4. Update src-tauri/Cargo.toml & src-tauri/Cargo.lock (only if version changed)
  const cargoTomlPath = path.join(rootDir, "src-tauri", "Cargo.toml");
  const cargoToml = fs.readFileSync(cargoTomlPath, "utf8");
  const updatedCargoToml = updateCargoTomlVersion(cargoToml, nextVersion);
  if (updatedCargoToml !== cargoToml) {
    fs.writeFileSync(cargoTomlPath, updatedCargoToml, "utf8");
    run(
      "cargo",
      [
        "update",
        "-p",
        "schemor",
        "--offline",
        "--manifest-path",
        "src-tauri/Cargo.toml",
      ],
      { stdio: "inherit" }
    );
  }

  console.log(`Version files and lockfiles synchronized to ${nextVersion}.`);

  if (noGit) {
    console.log("Skipped git commit and tag (--no-git).");
    return;
  }

  // 5. Stage version files, commit if changed, and create annotated tag
  run("git", [
    "add",
    "package.json",
    "package-lock.json",
    "src-tauri/tauri.conf.json",
    "src-tauri/Cargo.toml",
    "src-tauri/Cargo.lock",
  ]);
  const stagedDiff = run("git", ["diff", "--cached", "--name-only"]).trim();
  if (stagedDiff) {
    run("git", ["commit", "-m", `chore: release ${tagName}`]);
    console.log(`\nCreated release commit and annotated tag ${tagName}.`);
  } else {
    console.log(
      `\nVersion was already ${nextVersion}; created annotated tag ${tagName} on HEAD.`
    );
  }
  run("git", ["tag", "-a", tagName, "-m", `Release ${tagName}`]);

  console.log("Next step — push to GitHub to build the Draft Release:");
  console.log("  git push origin main --follow-tags\n");
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  main();
}
