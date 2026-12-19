# Subbs — Project Rules & Architecture

Standalone Windows-first (cross-platform ready) lossless video track muxer, audio/subtitle embedder, chapter editor, and batch queue inspired by Subler, built with **Tauri v2 (Rust) + React + TypeScript + Tailwind CSS v4** and powered by `ffmpeg`/`ffprobe`.

## Build & Test Commands

```powershell
# Run Rust core unit + real ffmpeg integration tests
cargo test --manifest-path src-tauri/Cargo.toml

# Type-check and build frontend
npm run build

# Launch desktop app in dev mode
npm run tauri dev

# Build production Windows installer/executable (always use this instead of bare `cargo build --release` so `dist/` is embedded via Tauri's custom protocol)
npm run tauri build
```

> On Windows PowerShell 5.1, chain commands with `;` (not `&&`). If `cargo` is not on the default shell `PATH`, prepend `$env:PATH = "$env:USERPROFILE\.cargo\bin;$env:PATH"`.

## Architecture Rules

1. **Decoupled Core (`src-tauri/src/muxer_core/`):**
   - Zero Tauri or UI imports inside `muxer_core/`.
   - All `ffprobe` parsing, `ffmpeg` command generation, UTF-8 subtitle normalization, companion/season matching, chapter I/O, compatibility checks, execution, and queue logic live here so it can be reused as a library or CLI tool.
2. **Real `ffmpeg`/`ffprobe` Only:**
   - Never mock or fake probe/mux calls. Always execute real binaries with proper argv arrays (no shell string concatenation).
   - On Windows, always apply `CREATE_NO_WINDOW` (`0x08000000`) to `std::process::Command` and `tokio::process::Command` so no console window flashes.
3. **Tauri v2 Drag-and-Drop Guardrail:**
   - Use `getCurrentWebviewWindow().onDragDropEvent(...)` with `dragDropEnabled: true` in `src-tauri/tauri.conf.json` to receive real OS file paths. Do not rely on browser `onDrop` for filesystem paths.
4. **Container & Compatibility Guardrails:**
   - Default to lossless stream copy (`-c copy`) for untouched tracks.
   - **MP4/M4V:**
     - Convert text subtitles (`.srt`, `.ass`, `.ssa`, `.vtt`) to `mov_text`.
     - Flag bitmap subtitles (`hdmv_pgs_subtitle`, `dvd_subtitle`, `dvb_subtitle`, `xsub`, `.sup`, `.sub`, `.idx`) as **incompatible (`Error`)** — prompt the user to exclude them or switch to `.mkv`.
     - Detect MP4-incompatible audio (`dts`, `dca`, `truehd`, `mlp`, `vorbis`, `flac`, `pcm_*`) and offer per-track **Convert to AAC** or **Passthru + AAC fallback** (for muxable codecs).
     - Apply `-movflags +faststart` when enabled.
   - **MKV:** Keep audio, `.ass` styling, bitmap subtitles, and attachments lossless (`-c copy`).
5. **Chapters & Metadata Guardrail:**
   - When writing edited chapters via `-f ffmetadata`, always emit `-map_metadata 0` and `-map_chapters <meta_input_idx>` explicitly so global tags are never wiped.
6. **Per-Track Delay Grouping:**
   - `-itsoffset` applies per `-i` input in `ffmpeg`. Always group tracks by `(source_path, delay_ms)` so shifting one track never shifts sibling tracks from the same file.
7. **Turkish Subtitle UTF-8 Normalization:**
   - Validate raw bytes as UTF-8 first (and handle UTF-8/UTF-16 BOMs).
   - When filename/language indicates Turkish (`.tr`/`.tur`), pass `Some(b"tr")` to `chardetng::EncodingDetector::guess` and safeguard short files misdetected as `Windows-1252` by using `Windows-1254`.
8. **Safe Atomic Saving:**
   - Write to `<stem>.subbs_tmp_<id>.<ext>` in the target directory.
   - On cancel or error, kill child `ffmpeg`, wait for exit, and delete partial output + temp files immediately.
   - Only swap into the target file (backup-and-swap with rollback on Windows) after `ffmpeg` exits with code `0`.

## Design Tokens (Spectrum Dark)

- App background: `#181818`
- Panels / toolbars: `#1E1E1E`
- Inputs / table headers: `#262626`
- Hover surface: `#2E2E2E`
- Hairline border: `1px solid #383838`
- Radii: `3px–4px`
- Primary accent: `#E59A38` (amber)
- Status badges:
  - Lossless Copy: `#3FB950` (green)
  - Will Convert: `#E59A38` (amber)
  - Incompatible / Error: `#F85149` (red)
- Telemetry typography: monospace with `tabular-nums` for durations, bitrates, file sizes, delays, and progress metrics.
