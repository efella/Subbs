use crate::muxer_core::configure_no_window_std;
use crate::muxer_core::models::{BinaryInfo, BinaryPaths, BinaryStatus};
use std::path::{Path, PathBuf};
use std::process::Command;

#[cfg(windows)]
fn exe_name(base: &str) -> String {
    format!("{base}.exe")
}

#[cfg(not(windows))]
fn exe_name(base: &str) -> String {
    base.to_string()
}

fn read_binary_version(path: &Path) -> Option<String> {
    let mut cmd = Command::new(path);
    cmd.arg("-version");
    configure_no_window_std(&mut cmd);
    let output = cmd.output().ok()?;
    if !output.status.success() {
        return None;
    }
    let stdout = String::from_utf8_lossy(&output.stdout);
    let first_line = stdout.lines().next()?.trim();
    if first_line.is_empty() {
        return None;
    }
    Some(first_line.to_string())
}

fn find_on_path(base: &str) -> Option<PathBuf> {
    let name = exe_name(base);
    let path_var = std::env::var_os("PATH")?;
    for dir in std::env::split_paths(&path_var) {
        let candidate = dir.join(&name);
        if candidate.is_file() {
            return Some(candidate);
        }
    }
    None
}

fn build_candidate_paths(
    base: &str,
    manual_override: Option<&Path>,
    sidecar_dir: Option<&Path>,
    path_bin: Option<PathBuf>,
) -> Vec<(PathBuf, &'static str)> {
    let mut candidates: Vec<(PathBuf, &'static str)> = Vec::new();
    let filename = exe_name(base);

    // 1. User preference manual override
    if let Some(ov) = manual_override {
        if !ov.as_os_str().is_empty() {
            candidates.push((ov.to_path_buf(), "override"));
        }
    }

    // 2. App-bundled bin/ sidecar folder (including macOS .app/Contents/Resources/bin/)
    if let Some(dir) = sidecar_dir {
        candidates.push((dir.join("bin").join(&filename), "sidecar"));
        #[cfg(target_os = "macos")]
        candidates.push((dir.join("../Resources/bin").join(&filename), "sidecar"));
        candidates.push((dir.join(&filename), "sidecar"));
    }

    // 3–6. macOS Finder doesn't inherit shell PATH — prefer Homebrew ffmpeg-full (includes libass for Burn-In),
    // then standard Homebrew paths.
    #[cfg(target_os = "macos")]
    {
        candidates.push((
            PathBuf::from("/opt/homebrew/opt/ffmpeg-full/bin").join(&filename),
            "homebrew-full-arm64",
        ));
        candidates.push((PathBuf::from("/opt/homebrew/bin").join(&filename), "homebrew-arm64"));
        candidates.push((
            PathBuf::from("/usr/local/opt/ffmpeg-full/bin").join(&filename),
            "homebrew-full-x64",
        ));
        candidates.push((PathBuf::from("/usr/local/bin").join(&filename), "homebrew-x64"));
    }

    // 5. System PATH
    if let Some(pb) = path_bin {
        candidates.push((pb, "path"));
    }

    candidates
}

fn locate_one(
    base: &str,
    manual_override: Option<&Path>,
    sidecar_dir: Option<&Path>,
) -> Option<BinaryInfo> {
    let candidates = build_candidate_paths(base, manual_override, sidecar_dir, find_on_path(base));

    for (path, source) in candidates {
        if !path.is_file() {
            continue;
        }
        if let Some(version) = read_binary_version(&path) {
            return Some(BinaryInfo {
                path: path.to_string_lossy().to_string(),
                version,
                source: source.to_string(),
            });
        }
    }
    None
}

/// Discover `ffmpeg` and `ffprobe` in priority order:
/// manual override -> sidecar `bin/` -> macOS Homebrew dirs -> system `PATH`.
pub fn discover_binaries(
    ffmpeg_override: Option<&Path>,
    ffprobe_override: Option<&Path>,
    sidecar_dir: Option<&Path>,
) -> BinaryStatus {
    let ffmpeg = locate_one("ffmpeg", ffmpeg_override, sidecar_dir);
    let ffprobe = locate_one("ffprobe", ffprobe_override, sidecar_dir);

    let (ready, message) = match (&ffmpeg, &ffprobe) {
        (Some(ff), Some(_)) => {
            let short = ff
                .version
                .split_whitespace()
                .take(3)
                .collect::<Vec<_>>()
                .join(" ");
            (true, format!("{short} detected"))
        }
        (None, None) => (
            false,
            "ffmpeg and ffprobe were not found on PATH or sidecar bin/. Configure paths in Preferences.".to_string(),
        ),
        (None, Some(_)) => (
            false,
            "ffmpeg was not found. Configure the ffmpeg path in Preferences.".to_string(),
        ),
        (Some(_), None) => (
            false,
            "ffprobe was not found. Configure the ffprobe path in Preferences.".to_string(),
        ),
    };

    BinaryStatus {
        ffmpeg,
        ffprobe,
        ready,
        message,
    }
}

pub fn resolve_paths(status: &BinaryStatus) -> Option<BinaryPaths> {
    Some(BinaryPaths {
        ffmpeg: PathBuf::from(&status.ffmpeg.as_ref()?.path),
        ffprobe: PathBuf::from(&status.ffprobe.as_ref()?.path),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn binary_candidate_order_prioritizes_override_then_sidecar_then_path() {
        let ov = Path::new("custom_ffmpeg");
        let sidecar = Path::new("app_dir");
        let path_bin = Some(PathBuf::from("sys_ffmpeg"));

        let cands = build_candidate_paths("ffmpeg", Some(ov), Some(sidecar), path_bin);
        assert_eq!(cands[0].1, "override");
        assert_eq!(cands[1].1, "sidecar");
        assert_eq!(cands[2].1, "sidecar");
        assert_eq!(cands.last().unwrap().1, "path");

        #[cfg(target_os = "macos")]
        {
            assert_eq!(
                cands[2].0,
                sidecar.join("../Resources/bin").join("ffmpeg")
            );
            assert_eq!(
                cands[4].0,
                PathBuf::from("/opt/homebrew/opt/ffmpeg-full/bin/ffmpeg")
            );
            assert_eq!(cands[5].0, PathBuf::from("/opt/homebrew/bin/ffmpeg"));
            assert_eq!(
                cands[6].0,
                PathBuf::from("/usr/local/opt/ffmpeg-full/bin/ffmpeg")
            );
            assert_eq!(cands[7].0, PathBuf::from("/usr/local/bin/ffmpeg"));
        }
    }
}
