# Building & Releasing Schemor on GitHub

Schemor uses **GitHub Actions** to automatically test commits and build Windows NSIS installers (`.exe`) whenever a version tag (`v*`) is pushed.

---

## 1. First-Time GitHub Setup

If you haven't published this repository to GitHub yet:

1. **Create a new repository on GitHub** (at https://github.com/new) named `schemor` (leave it empty — do not add a README, license, or `.gitignore` on GitHub since this repo already has them).
2. **Connect your local repo and push `main`**:
   ```powershell
   git remote add origin https://github.com/<your-username>/schemor.git
   git push -u origin main
   ```
3. **Verify CI runs automatically**:
   - Open your repository on GitHub and click the **Actions** tab.
   - You should see the **CI** workflow running on your `main` push (frontend typecheck/build, Vitest suite, and Rust `cargo test`).
   - *(Note: Public repositories get unlimited free GitHub Actions minutes. Private repositories include 2,000 free Linux minutes/month; Windows runners consume 2x minutes per minute of runtime.)*

No GitHub Secrets or signing certificates are needed — the release workflow uses GitHub's built-in `GITHUB_TOKEN` with `contents: write` permission declared directly in `.github/workflows/release.yml`.

---

## 2. Testing a Release Build Without Publishing (Dry Run)

Before cutting your first real version tag, you can test the full Windows installer build:

1. Go to your repo on GitHub → **Actions** tab.
2. Click **Release** in the left workflow list.
3. Click **Run workflow** → **Run workflow** (on `main`).
4. Once finished (~5–10 minutes on the first build; faster afterward due to Rust/npm caching), open the completed run and scroll down to **Artifacts**.
5. Download `schemor-windows-nsis-main` to test the `.exe` installer on your Windows PC.

Dry-run builds **never** create a GitHub Release or Git tag.

---

## 3. Cutting & Publishing a Tagged Release

Schemor stores its version in three places (`package.json`, `src-tauri/tauri.conf.json`, and `src-tauri/Cargo.toml`). The helper script keeps all of them (and lockfiles) synchronized and verifies them in CI.

1. Make sure all your changes are committed (`git status` is clean).
2. Run the bump helper with your desired SemVer version:
   ```powershell
   npm run release:bump 0.1.0
   ```
   *(For pre-releases, use e.g. `npm run release:bump 0.2.0-beta.1` — the workflow automatically marks tags containing `-` as GitHub Pre-releases.)*
3. Push both your release commit and tag to GitHub:
   ```powershell
   git push origin main --follow-tags
   ```
4. Watch the **Release** workflow in the **Actions** tab:
   - **Verify Version & Tests**: Confirms the `v*` tag matches all three version files and runs all frontend + Rust tests.
   - **Build Windows NSIS Installer**: Builds the per-user Windows `.exe` installer (`installMode: "currentUser"`, no Admin/UAC prompt required), generates `SHA256SUMS.txt`, and creates a **Draft GitHub Release** with auto-generated release notes.
5. Open your repository's **Releases** page, review/edit the draft release notes, download and test the attached `.exe` if desired, and click **Publish release**.

---

## 4. Notes on Unsigned Windows Installers

- Releases are currently **unsigned** (no paid code-signing certificate required).
- When users run an unsigned `.exe` for the first time, Windows Defender SmartScreen may show *"Windows protected your PC"*. Users can click **More info → Run anyway** to install.
- When you're ready later, you can add Windows code signing (e.g. Azure Trusted Signing), Linux targets (`ubuntu-latest` with `.deb`/`.AppImage`), or Tauri's in-app updater without restructuring the pipeline.
