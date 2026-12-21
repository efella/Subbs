# Contributing to Subbs

Check [existing issues](https://github.com/efella/Subbs/issues) before starting a change. Follow the [Code of Conduct](CODE_OF_CONDUCT.md) and report security problems [privately](SECURITY.md).

## Build and test

Use Node.js 22 (as in CI), npm, stable Rust and the [Tauri 2 prerequisites](https://v2.tauri.app/start/prerequisites/) for your platform. Install Visual Studio C++ Build Tools and WebView2 on Windows or Xcode Command Line Tools on macOS.

Put `ffmpeg` and `ffprobe` on PATH. Integration tests can skip without them. For subtitle burn-in, use an FFmpeg build with libass and libx264.

Run from the repository root in order.

```sh
npm ci
cargo check --manifest-path src-tauri/Cargo.toml
cargo test --manifest-path src-tauri/Cargo.toml
npm run build
npm run tauri dev
```

The Rust muxing core lives in `src-tauri/src/muxer_core/` within the `subbs` crate. Add regression tests there for changes to probing or command construction. For React or TypeScript changes, try opening a short video, adding an SRT track and saving to a new file. Check the output tracks with ffprobe.

## Submit a pull request

- Branch from current `main`. Keep commits focused and use short, descriptive subjects.
- Link the issue, describe the user-visible change and list platforms, test results and any skipped checks. Redact personal paths in logs.
- Preserve `package-lock.json` and `src-tauri/Cargo.lock` unless intentionally updating dependencies.
- [release.yml](.github/workflows/release.yml) checks that `package.json`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml` agree and that the release tag matches (e.g. `v0.2.0`). Leave version changes to release work.
- Preserve the pinned SHA-256 checks for each macOS FFmpeg and ffprobe archive. If a check fails, investigate the source before changing any digest.
