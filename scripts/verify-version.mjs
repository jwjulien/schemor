import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const defaultRoot = path.resolve(__dirname, "..");

export const SEMVER_REGEX =
  /^\d+\.\d+\.\d+(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;

export function readCargoPackageVersion(cargoTomlContent) {
  const pkgSection = cargoTomlContent.match(
    /\[package\][\s\S]*?(?=\r?\n\[|$)/
  );
  if (!pkgSection) {
    throw new Error("Could not find [package] section in src-tauri/Cargo.toml");
  }
  const versionMatch = pkgSection[0].match(/^\s*version\s*=\s*"([^"]+)"/m);
  if (!versionMatch) {
    throw new Error("Could not find version in [package] of src-tauri/Cargo.toml");
  }
  return versionMatch[1];
}

export function readProjectVersions(rootDir = defaultRoot) {
  const pkgPath = path.join(rootDir, "package.json");
  const tauriConfPath = path.join(rootDir, "src-tauri", "tauri.conf.json");
  const cargoTomlPath = path.join(rootDir, "src-tauri", "Cargo.toml");

  const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
  const tauriConf = JSON.parse(fs.readFileSync(tauriConfPath, "utf8"));
  const cargoToml = fs.readFileSync(cargoTomlPath, "utf8");

  return {
    packageJson: pkg.version,
    tauriConf: tauriConf.version,
    cargoToml: readCargoPackageVersion(cargoToml),
  };
}

export function verifyVersions(expectedTagOrVersion = null, rootDir = defaultRoot) {
  const versions = readProjectVersions(rootDir);
  const errors = [];

  if (
    versions.packageJson !== versions.tauriConf ||
    versions.packageJson !== versions.cargoToml
  ) {
    errors.push(
      `Version mismatch across files:\n` +
        `  package.json:            ${versions.packageJson}\n` +
        `  src-tauri/tauri.conf.json: ${versions.tauriConf}\n` +
        `  src-tauri/Cargo.toml:      ${versions.cargoToml}`
    );
  }

  if (expectedTagOrVersion) {
    const normalizedExpected = expectedTagOrVersion.replace(/^v/, "");
    if (!SEMVER_REGEX.test(normalizedExpected)) {
      errors.push(
        `Tag/version "${expectedTagOrVersion}" is not valid semver (expected e.g. v0.2.0 or v0.2.0-beta.1).`
      );
    } else if (versions.packageJson !== normalizedExpected) {
      errors.push(
        `Git tag "${expectedTagOrVersion}" (version ${normalizedExpected}) does not match project version ${versions.packageJson}.\n` +
          `Run: npm run release:bump ${normalizedExpected}`
      );
    }
  }

  return { ok: errors.length === 0, versions, errors };
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const expected = process.argv[2] || null;
  const result = verifyVersions(expected);
  if (!result.ok) {
    console.error("Version verification failed:\n" + result.errors.join("\n"));
    process.exit(1);
  }
  console.log(
    `Version check passed: ${result.versions.packageJson}` +
      (expected ? ` (matches ${expected})` : "")
  );
}
