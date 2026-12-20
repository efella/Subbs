# Third-Party Licenses & Notices

Subbs source code and Lite releases are licensed under the **MIT License** — see [LICENSE](LICENSE).

---

## FFmpeg & FFprobe

Subbs does **not** link against FFmpeg libraries; it invokes `ffmpeg` and `ffprobe` strictly as separate child processes via command-line arguments.

- **Lite releases** do **not** bundle FFmpeg or FFprobe. They use your system-installed binaries or paths configured in Preferences.
- **Full (`*_ffmpeg-included.*`) release archives** redistribute unmodified, standalone executables of `ffmpeg` and `ffprobe` (built with GPL components such as `libx264` and `libass` for optional Burn-In subtitles) inside the `bin/` sidecar directory. Those bundled executables are licensed under the **GNU General Public License v3.0 (GPL-3.0)**.
  - License text: https://www.gnu.org/licenses/gpl-3.0.en.html
  - Upstream FFmpeg downloads: https://ffmpeg.org/download.html
  - Upstream FFmpeg source mirror: https://github.com/FFmpeg/FFmpeg
  - Prebuilt static binary providers used by GitHub Actions release builds:
    - **Windows x64:** https://www.gyan.dev/ffmpeg/builds/ (installed via `FedericoCarboni/setup-ffmpeg`)
    - **macOS arm64 / x64:** https://ffmpeg.martin-riedl.de/

> Note: [`THIRD-PARTY-LICENSES.txt`](THIRD-PARTY-LICENSES.txt) is packaged directly inside the Full release archives alongside the bundled executables.

---

## Direct Rust Dependencies (`src-tauri/Cargo.toml`)

Verified via `cargo metadata` (Windows target `x86_64-pc-windows-msvc`):

| Crate | Version | Scope | License |
| :--- | :--- | :--- | :--- |
| `tauri` | 2.x | Runtime | Apache-2.0 OR MIT |
| `tauri-plugin-dialog` | 2.x | Runtime | Apache-2.0 OR MIT |
| `tauri-plugin-single-instance` | 2.x | Runtime (desktop) | Apache-2.0 OR MIT |
| `serde` | 1.x | Runtime | MIT OR Apache-2.0 |
| `serde_json` | 1.x | Runtime | MIT OR Apache-2.0 |
| `tokio` | 1.x | Runtime | MIT |
| `encoding_rs` | 0.8.x | Runtime | (Apache-2.0 OR MIT) AND BSD-3-Clause |
| `chardetng` | 0.1.x | Runtime | Apache-2.0 OR MIT |
| `regex` | 1.x | Runtime | MIT OR Apache-2.0 |
| `thiserror` | 2.x | Runtime | MIT OR Apache-2.0 |
| `uuid` | 1.x | Runtime | Apache-2.0 OR MIT |
| `dirs` | 6.x | Runtime | MIT OR Apache-2.0 |
| `quick-xml` | 0.37.x | Runtime | MIT |
| `base64` | 0.22.x | Runtime | MIT OR Apache-2.0 |
| `reqwest` | 0.12.x | Runtime | MIT OR Apache-2.0 |
| `tauri-build` | 2.x | Build | Apache-2.0 OR MIT |
| `tempfile` | 3.x | Dev | MIT OR Apache-2.0 |

---

## Direct Frontend Dependencies (`package.json`)

Verified from installed `node_modules/*/package.json` metadata:

| Package | Range | Scope | License |
| :--- | :--- | :--- | :--- |
| `react` | ^19.0.0 | Runtime | MIT |
| `react-dom` | ^19.0.0 | Runtime | MIT |
| `lucide-react` | ^0.475.0 | Runtime | ISC |
| `@tauri-apps/api` | ^2.2.0 | Runtime | Apache-2.0 OR MIT |
| `@tauri-apps/plugin-dialog` | ^2.2.0 | Runtime | MIT OR Apache-2.0 |
| `@tauri-apps/cli` | ^2.2.0 | Dev | Apache-2.0 OR MIT |
| `typescript` | ^5.7.0 | Dev | Apache-2.0 |
| `vite` | ^6.1.0 | Dev | MIT |
| `@vitejs/plugin-react` | ^4.3.4 | Dev | MIT |
| `tailwindcss` | ^4.0.0 | Dev | MIT |
| `@tailwindcss/vite` | ^4.0.0 | Dev | MIT |
| `@types/react` | ^19.0.0 | Dev | MIT |
| `@types/react-dom` | ^19.0.0 | Dev | MIT |
