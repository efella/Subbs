# Subbs

A fast, lightweight, open-source **Windows & macOS desktop video track muxer, audio/subtitle embedder, chapter editor, and batch queue** inspired by macOS's [Subler](https://github.com/SublerApp/Subler) — built with **Tauri v2 (Rust)**, **React**, **TypeScript**, and **Tailwind CSS**, powered by `ffmpeg` and `ffprobe`.

Subbs supports **both `.mp4`/`.m4v` and `.mkv`** losslessly (`-c copy`) by default, and also includes optional **Burn-In (Hardcode)** subtitles with custom font, size, color, box/outline, and live visual preview.

## Features
- **Zero re-encoding by default (`-c copy`)** for instant remuxing of multi-GB video files.
- **Smart container compatibility:**
  - `.mp4`/`.m4v`: converts text subtitles to `mov_text`, sets `-movie_timescale 1000`, `-tag:v hvc1` for HEVC, `-movflags +faststart`, flags incompatible audio (with **Convert to AAC** or **Passthru + AAC fallback**), and flags bitmap subtitles (PGS/VobSub/DVB/SUP).
  - `.mkv`: keeps all audio, `.ass` styling, bitmap subtitles, and attachments lossless.
- **Subtitle Mode per track:** Choose **CC Menu / Soft (Lossless)** or **Burn-In / Hardcode (Re-encode)** with a live-preview style editor (font, size, bold/italic, color, outline/shadow or opaque box, position, margin, and presets).
- **Automatic UTF-8 subtitle normalization** with `chardetng` (including Turkish `Windows-1254` safeguards).
- **Multi-file Track Importer**, **Companion Subtitle Auto-Detection**, and **TV Season Batch Auto-Embedder** (`S01E01` / `1x01`, nested `subs/` / `Subtitles/`).
- **Metadata, Cover Artwork & Chapters:** JPEG/PNG artwork embedding, free **iTunes Store lookup (no API key)** + optional TMDB lookup, OGM `.txt` & Matroska `.xml` chapter import/export.
- **Raw elementary streams:** Direct import for raw video (`.h264`, `.264`, `.h265`, `.hevc`), audio (`.aac`, `.ac3`, `.eac3`, `.mp3`, `.flac`, `.opus`, `.dts`), and subtitle files.
- **Safe Atomic Saving & Batch Queue (`Ctrl+J` / `⌘J`):** Live `ffmpeg -progress pipe:1` telemetry, working Cancel, temp-file cleanup, and backup-and-swap replace.

## Installation

Download the latest release from [GitHub Releases](https://github.com/efella/Subbs/releases). Every release ships **two editions**:

### Option A — Full (FFmpeg Included, Zero Setup)
Includes standalone `ffmpeg` and `ffprobe` (with `libx264` and `libass` for Burn-In) inside `bin/` so everything works immediately with no terminal setup. Redistributed under **GPL-3.0** — see [THIRD-PARTY-LICENSES.txt](THIRD-PARTY-LICENSES.txt).

- **Windows x64:** `Subbs_<version>_x64_ffmpeg-included.zip` *(extract and run `Subbs.exe`)*
- **macOS Apple Silicon (M1–M4):** `Subbs_<version>_aarch64_ffmpeg-included.dmg`
- **macOS Intel (x64):** `Subbs_<version>_x64_ffmpeg-included.dmg`

### Option B — Lite (Tiny ~3–5 MB, MIT)
Uses your system `ffmpeg` and `ffprobe` (no GPL binaries bundled):

- **Install `ffmpeg` once:**
  - **Windows (PowerShell):**
    ```powershell
    winget install Gyan.FFmpeg
    ```
  - **macOS (Homebrew):**
    ```bash
    # Lossless remuxing (CC Menu / soft subtitles):
    brew install ffmpeg

    # With libass for Burn-In (Hardcode) subtitles:
    brew install ffmpeg-full
    ```
    *(Subbs automatically checks Homebrew `ffmpeg-full`, `/opt/homebrew/bin`, and `/usr/local/bin` on macOS even when launched from Finder. You can also set custom paths in Preferences.)*
- **Download Lite installer:**
  - **Windows x64:** `Subbs_<version>_x64-setup.exe` (NSIS) or `.msi`
  - **macOS Apple Silicon (M1–M4):** `Subbs_<version>_aarch64.dmg`
  - **macOS Intel (x64):** `Subbs_<version>_x64.dmg`

### First-Time Open (Unsigned Builds)
- **Windows SmartScreen:** If Windows warns *"Windows protected your PC"*, click **More info → Run anyway**.
- **macOS Gatekeeper:** Right-click **Subbs.app → Open** (or allow it in **System Settings → Privacy & Security → Open Anyway**). On Apple Silicon macOS, if Finder says *"Subbs is damaged and can't be opened"*, run once in Terminal:
  ```bash
  xattr -cr /Applications/Subbs.app
  ```

## Development

### Prerequisites
- **Node.js** 20+ and `npm`
- **Rust** (`stable`) — plus Visual Studio C++ Build Tools on Windows, or Xcode Command Line Tools on macOS
- **`ffmpeg` and `ffprobe`** installed locally

### Commands
```powershell
npm install
cargo check --manifest-path src-tauri/Cargo.toml
cargo test --manifest-path src-tauri/Cargo.toml
npm run build
npm run tauri dev
npm run tauri build
```

## Cutting a Release
GitHub Actions builds all three installers (Windows x64, macOS Apple Silicon, macOS Intel) and creates a **draft GitHub Release** automatically when a version tag is pushed:

```bash
git tag v0.1.0
git push origin v0.1.0
```

Review the generated release notes and attached installers in GitHub Releases, then click **Publish release**.

## License
MIT — see [LICENSE](LICENSE). `ffmpeg` and `ffprobe` are separate external tools and are not bundled with Subbs.
