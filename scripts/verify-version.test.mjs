import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it, expect } from "vitest";
import { verifyVersions } from "./verify-version.mjs";
import { updateCargoTomlVersion } from "./release-bump.mjs";

function makeTempProject(pkgVer, tauriVer, cargoVer) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "schemor-ver-"));
  fs.mkdirSync(path.join(dir, "src-tauri"), { recursive: true });
  fs.writeFileSync(
    path.join(dir, "package.json"),
    JSON.stringify({ name: "schemor", version: pkgVer })
  );
  fs.writeFileSync(
    path.join(dir, "src-tauri", "tauri.conf.json"),
    JSON.stringify({ productName: "Schemor", version: tauriVer })
  );
  fs.writeFileSync(
    path.join(dir, "src-tauri", "Cargo.toml"),
    `[package]\nname = "schemor"\nversion = "${cargoVer}"\n\n[dependencies]\nserde = "1"\n`
  );
  return dir;
}

describe("verify-version script", () => {
  it("passes when all three project files and the v* tag match", () => {
    const dir = makeTempProject("0.2.0", "0.2.0", "0.2.0");
    try {
      const res = verifyVersions("v0.2.0", dir);
      expect(res.ok).toBe(true);
      expect(res.errors).toEqual([]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("fails when any version file drifts or does not match the tag", () => {
    const dir = makeTempProject("0.2.0", "0.1.0", "0.2.0");
    try {
      const res = verifyVersions("v0.3.0", dir);
      expect(res.ok).toBe(false);
      expect(res.errors.length).toBe(2);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("supports prerelease semver tags and rejects invalid tags", () => {
    const dir = makeTempProject("0.2.0-beta.1", "0.2.0-beta.1", "0.2.0-beta.1");
    try {
      expect(verifyVersions("v0.2.0-beta.1", dir).ok).toBe(true);
      expect(verifyVersions("vnot-a-version", dir).ok).toBe(false);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("updates Cargo.toml package version idempotently for same-version tags and CRLF files", () => {
    const crlfToml =
      '[package]\r\nname = "schemor"\r\nversion = "0.1.0"\r\n\r\n[dependencies]\r\nserde = "1"\r\n';
    // Re-tagging same version (e.g., initial 0.1.0 release) must not throw
    expect(updateCargoTomlVersion(crlfToml, "0.1.0")).toBe(crlfToml);
    // Bumping to a new version updates only [package].version
    expect(updateCargoTomlVersion(crlfToml, "0.2.0")).toContain(
      'version = "0.2.0"'
    );
  });
});
