# Subbs

A fast, lightweight, open-source **Windows & macOS desktop video track muxer, audio/subtitle embedder, chapter editor, and batch queue** inspired by [Subler](https://github.com/SublerApp/Subler) — built with **Tauri v2 (Rust)**, **React 19**, **TypeScript**, and **Tailwind CSS v4**, powered by `ffmpeg` and `ffprobe`.

Subbs remuxes **`.mp4`/`.m4v` and `.mkv`** losslessly (`-c copy`) by default, and includes optional **Burn-In (Hardcode)** subtitles with live visual styling and presets.

## Key Features

- **Lossless stream copy by default (`-c copy`):** Instant remuxing of multi-GB video files without re-encoding untouched tracks. Probes `.mp4`, `.m4v`, `.mkv`, `.mov`, and `.webm` containers.
- **Smart container compatibility guardrails:**
  - **MP4 / M4V:** Converts text subtitles to `mov_text`, sets `-movie_timescale 1000`, `-tag:v hvc1` for HEVC, and optional `-movflags +faststart`. Flags bitmap subtitles (`PGS`, `VobSub`, `DVB`, `xsub`, `.sup`/`.sub`/`.idx`) as blocking errors unless burned in or switched to `.mkv`. Detects incompatible audio (`dts`, `dca`, `truehd`, `mlp`, `vorbis`, `flac`, `pcm_*`) with per-track **Copy**, **Convert to AAC**, or **Passthru + AAC fallback**.
  - **MKV:** Keeps audio, `.ass` styling, bitmap subtitles, and attachments lossless.
- **Per-track Subtitle Mode (Soft or Burn-In):** Choose **CC Menu / Soft (Lossless)** or **Burn-In / Hardcode** (`libx264` with `libass` for text or overlay filter for bitmap subs). Includes a live visual preview style editor (font, size, bold/italic, color, outline/shadow or opaque box, opacity, alignment, margin) with 4 built-in presets (*Classic White*, *Cinema Yellow*, *Netflix Box*, *Large*).
- **Automatic UTF-8 subtitle normalization:** Validates UTF-8 and handles UTF-8/UTF-16 BOMs; uses `chardetng` + `encoding_rs` with Turkish `Windows-1254` safeguards for short files.
- **Full track editing:** Enable/disable, drag-reorder, ISO 639-2 language picker, title, `default` / `forced` / `hearing impaired` dispositions, per-track millisecond delay (`-itsoffset` grouped per source and delay), and 50-step Undo/Redo.
- **Drag-and-drop & multi-file import:** Supports video containers, raw elementary video (`.h264`, `.264`, `.h265`, `.hevc`), raw audio (`.aac`, `.ac3`, `.eac3`, `.mp3`, `.flac`, `.opus`, `.mka`, `.dts`, `.wav`, `.m4a`), subtitles (`.srt`, `.ass`, `.ssa`, `.vtt`, `.sup`, `.sub`, `.idx`), cover images (`.jpg`, `.jpeg`, `.png`), and folders (opens the Batch Season modal). Includes a multi-track picker when importing from another container file.
- **Companion subtitles & Batch TV Season Auto-Embedder:** Detects adjacent and nested subtitles (`subs/`, `Subtitles/`) with language, Forced, and SDH inference, matches episodes (`S01E01` / `1x01`), and bulk-enqueues entire seasons (Soft or Burn-In).
- **Metadata, cover artwork & chapters:** Edit title, show, season/episode, year, genre, and comment; embed JPEG/PNG cover artwork; search the free **iTunes Store API** (no key required) or optional **TMDB API** (v3 key or v4 Bearer token); import/export OGM `.txt` and Matroska `.xml` chapters written via `-f ffmetadata` while preserving global tags.
- **Safe atomic saving & batch queue (`Ctrl+J` / `⌘J`):** Live FFmpeg command preview, `ffmpeg -progress pipe:1` telemetry, stderr log view, working Cancel with temp-file cleanup, and backup-and-swap replace (including optional **Replace Original**).

## Installation & Requirements

Download the latest release from [GitHub Releases](https://github.com/efella/Subbs/releases). Every release ships **two editions**:

### Option A — Full (FFmpeg Included, Zero Setup)

Bundles standalone `ffmpeg` and `ffprobe` (with `libx264` and `libass` for Burn-In) inside `bin/` so everything works out of the box. Those bundled binaries are redistributed under **GPL-3.0** — see [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md) and the bundled `THIRD-PARTY-LICENSES.txt`.

- **Windows x64:** `Subbs_<version>_x64_ffmpeg-included.zip` *(extract and run `Subbs.exe`)*
- **macOS Apple Silicon (M1–M4):** `Subbs_<version>_aarch64_ffmpeg-included.dmg`
- **macOS Intel (x64):** `Subbs_<version>_x64_ffmpeg-included.dmg`

### Option B — Lite (~3–5 MB, MIT)

Uses your system-installed `ffmpeg` and `ffprobe` (no GPL binaries bundled):

- **Install FFmpeg once:**
  - **Windows (PowerShell):**
    ```powershell
    winget install Gyan.FFmpeg
    ```
  - **macOS (Homebrew):**
    ```bash
    # Lossless remuxing (soft subtitles):
    brew install ffmpeg

    # With libass for Burn-In (hardcoded) subtitles:
    brew install ffmpeg-full
    ```
- **Download Lite installer:**
  - **Windows x64:** `Subbs_<version>_x64-setup.exe` (NSIS) or `.msi`
  - **macOS Apple Silicon (M1–M4):** `Subbs_<version>_aarch64.dmg`
  - **macOS Intel (x64):** `Subbs_<version>_x64.dmg`

### Binary Discovery Order

Subbs locates `ffmpeg` and `ffprobe` in this order:
1. Custom paths set in **Preferences**
2. Sidecar `bin/` directory next to the executable (macOS: `Subbs.app/Contents/Resources/bin/`)
3. macOS Homebrew directories (`/opt/homebrew/opt/ffmpeg-full/bin`, `/opt/homebrew/bin`, `/usr/local/opt/ffmpeg-full/bin`, `/usr/local/bin`)
4. System `PATH`

### First-Time Open (Unsigned Builds)

- **Windows SmartScreen:** If prompted with *"Windows protected your PC"*, click **More info → Run anyway**.
- **macOS Gatekeeper:** Right-click **Subbs.app → Open** (or allow in **System Settings → Privacy & Security → Open Anyway**). If Finder reports *"Subbs is damaged and can't be opened"* on Apple Silicon, run once in Terminal:
  ```bash
  xattr -cr /Applications/Subbs.app
  ```

## Usage

### Desktop Workflow

1. **Open or drop a video file** onto the window (`.mp4`, `.m4v`, `.mkv`, `.mov`, `.webm`).
2. **Add tracks** by dragging audio, subtitle, container, or cover image files onto the window, clicking **Add Tracks**, or accepting auto-detected companion subtitles.
3. **Configure** output container (`.mp4` / `.m4v` / `.mkv`), subtitle mode (Soft or Burn-In), language, dispositions, per-track delays, chapters, and metadata.
4. **Inspect the preview** in the bottom bar to review the exact `ffmpeg` command, then click **Save**, enable **Replace Original**, or send the job to the **Queue**.
5. For TV series, click **Batch Season** (or drag a season folder onto the window) to auto-match episodes and subtitles and enqueue them all at once.

Subbs also supports single-instance file opening via OS file associations or a command-line file argument:

```powershell
Subbs.exe --file "path\to\video.mkv"
```

### Keyboard Shortcuts

| Shortcut (Windows / macOS) | Action |
| :--- | :--- |
| `Ctrl+O` / `⌘O` | Open video file |
| `Ctrl+J` / `⌘J` | Toggle Queue drawer |
| `Ctrl+,` / `⌘,` | Open Preferences |
| `Ctrl+Z` / `⌘Z` | Undo track edit |
| `Ctrl+Y` / `⌘⇧Z` | Redo track edit |

## Architecture

- **`src-tauri/src/muxer_core/`** — Decoupled Rust core with zero Tauri or UI imports (`binary`, `builder`, `chapters`, `companion`, `compat`, `encoding`, `models`, `probe`, `queue`, `runner`).
- **`src-tauri/src/`** — Tauri v2 desktop shell, IPC commands, preferences persistence, and iTunes/TMDB metadata lookup.
- **`src/`** — React 19 + TypeScript + Tailwind CSS v4 frontend with native Tauri v2 drag-and-drop.

## Building & Testing from Source

### Prerequisites

- **Node.js** 20+ (CI uses 22) and `npm`
- **Rust** (`stable`) — plus Visual Studio C++ Build Tools on Windows or Xcode Command Line Tools on macOS
- **`ffmpeg` and `ffprobe`** installed locally (integration tests run real `ffmpeg`/`ffprobe` binaries and skip gracefully if absent)

### Commands

```powershell
npm install
cargo check --manifest-path src-tauri/Cargo.toml
cargo test --manifest-path src-tauri/Cargo.toml
npm run build
npm run tauri dev
npm run tauri build
```

> On Windows PowerShell 5.1, chain commands with `;` rather than `&&`. If `cargo` is not on your default `PATH`, prepend `$env:PATH = "$env:USERPROFILE\.cargo\bin;$env:PATH"`.

### Cutting a Release

GitHub Actions builds both Lite and Full release artifacts for Windows x64, macOS Apple Silicon, and macOS Intel and publishes them as a **draft GitHub Release** when a version tag is pushed:

```bash
git tag v0.2.0
git push origin v0.2.0
```

Review the generated draft release notes and artifacts on GitHub Releases, then click **Publish release**.

## License

Subbs source code and Lite releases are licensed under the **MIT License** — see [LICENSE](LICENSE). Direct dependency licenses and the **GPL-3.0** notice for the standalone `ffmpeg` and `ffprobe` executables included in Full (`*_ffmpeg-included.*`) release archives are documented in [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md) (and [THIRD-PARTY-LICENSES.txt](THIRD-PARTY-LICENSES.txt), which is bundled inside Full release archives).
