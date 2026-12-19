use crate::muxer_core::models::{CompanionSubtitle, SeasonMatchRow};
use regex::Regex;
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;

const SUBTITLE_EXTS: &[&str] = &["srt", "ass", "ssa", "vtt"];
const VIDEO_EXTS: &[&str] = &["mp4", "m4v", "mkv", "mov", "webm"];

fn episode_regex_se() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"(?i)(?:^|[^a-z0-9])s(\d{1,2})\s*e(\d{1,3})(?:[^a-z0-9]|$)").unwrap())
}

fn episode_regex_x() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"(?i)(?:^|[^a-z0-9])(\d{1,2})x(\d{1,3})(?:[^a-z0-9]|$)").unwrap())
}

/// Extract normalized TV episode key like `S01E01` from a filename or folder name.
pub fn extract_episode_key(name: &str) -> Option<String> {
    if let Some(caps) = episode_regex_se().captures(name) {
        let s: u32 = caps[1].parse().ok()?;
        let e: u32 = caps[2].parse().ok()?;
        return Some(format!("S{s:02}E{e:02}"));
    }
    if let Some(caps) = episode_regex_x().captures(name) {
        let s: u32 = caps[1].parse().ok()?;
        let e: u32 = caps[2].parse().ok()?;
        return Some(format!("S{s:02}E{e:02}"));
    }
    None
}

/// Infer ISO 639-2 language code from subtitle filename tokens.
pub fn detect_language_from_filename(name: &str) -> Option<String> {
    let lower = name.to_ascii_lowercase();
    let stem = Path::new(&lower)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or(&lower);
    let tokens: Vec<&str> = stem
        .split(|c: char| !c.is_alphanumeric())
        .filter(|t| !t.is_empty())
        .collect();

    for tok in tokens.iter().rev() {
        let code = match *tok {
            "tr" | "tur" | "turkish" | "turkce" | "turk" => Some("tur"),
            "en" | "eng" | "english" => Some("eng"),
            "ja" | "jp" | "jpn" | "japanese" => Some("jpn"),
            "de" | "deu" | "ger" | "german" => Some("deu"),
            "fr" | "fra" | "fre" | "french" => Some("fra"),
            "es" | "spa" | "spanish" => Some("spa"),
            "it" | "ita" | "italian" => Some("ita"),
            "pt" | "por" | "portuguese" => Some("por"),
            "ru" | "rus" | "russian" => Some("rus"),
            "ar" | "ara" | "arabic" => Some("ara"),
            "ko" | "kor" | "korean" => Some("kor"),
            "zh" | "zho" | "chi" | "chinese" => Some("zho"),
            "nl" | "nld" | "dut" | "dutch" => Some("nld"),
            "pl" | "pol" | "polish" => Some("pol"),
            "sv" | "swe" | "swedish" => Some("swe"),
            "uk" | "ukr" | "ukrainian" => Some("ukr"),
            _ => None,
        };
        if let Some(c) = code {
            return Some(c.to_string());
        }
    }
    None
}

fn language_display_label(code: Option<&str>) -> String {
    match code {
        Some("tur") => "Turkish".to_string(),
        Some("eng") => "English".to_string(),
        Some("jpn") => "Japanese".to_string(),
        Some("deu") => "German".to_string(),
        Some("fra") => "French".to_string(),
        Some("spa") => "Spanish".to_string(),
        Some("ita") => "Italian".to_string(),
        Some("por") => "Portuguese".to_string(),
        Some("rus") => "Russian".to_string(),
        Some("ara") => "Arabic".to_string(),
        Some("kor") => "Korean".to_string(),
        Some("zho") => "Chinese".to_string(),
        Some(other) => other.to_uppercase(),
        None => "Subtitle".to_string(),
    }
}

fn is_subtitle_file(path: &Path) -> bool {
    path.is_file()
        && path
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| SUBTITLE_EXTS.contains(&e.to_ascii_lowercase().as_str()))
            .unwrap_or(false)
}

fn is_video_file(path: &Path) -> bool {
    path.is_file()
        && path
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| VIDEO_EXTS.contains(&e.to_ascii_lowercase().as_str()))
            .unwrap_or(false)
}

fn collect_subtitles_recursive(root: &Path, max_depth: usize, out: &mut Vec<PathBuf>) {
    if max_depth == 0 || !root.is_dir() {
        return;
    }
    let Ok(entries) = fs::read_dir(root) else {
        return;
    };
    for entry in entries.flatten() {
        let p = entry.path();
        if p.is_file() && is_subtitle_file(&p) {
            out.push(p);
        } else if p.is_dir() && max_depth > 1 {
            collect_subtitles_recursive(&p, max_depth - 1, out);
        }
    }
}

fn build_companion(sub_path: &Path, base_dir: &Path) -> CompanionSubtitle {
    let file_name = sub_path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("")
        .to_string();
    let extension = sub_path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    let lower = file_name.to_ascii_lowercase();
    let is_forced = lower.contains("forced");
    let is_hearing_impaired = lower.contains("sdh")
        || lower.contains(".hi.")
        || lower.contains("_hi.")
        || lower.contains(".cc.");
    let language = detect_language_from_filename(&file_name);
    let mut label = language_display_label(language.as_deref());
    if is_forced {
        label.push_str(" (Forced)");
    } else if is_hearing_impaired {
        label.push_str(" (SDH)");
    }
    let relative_dir = sub_path
        .parent()
        .and_then(|p| p.strip_prefix(base_dir).ok())
        .map(|p| p.to_string_lossy().replace('\\', "/"))
        .unwrap_or_default();

    CompanionSubtitle {
        path: sub_path.to_string_lossy().to_string(),
        file_name,
        extension,
        language,
        label,
        is_forced,
        is_hearing_impaired,
        relative_dir,
    }
}

fn subtitle_matches_video(
    sub_path: &Path,
    video_stem_lower: &str,
    video_episode_key: Option<&str>,
    in_same_dir: bool,
) -> bool {
    let sub_stem_lower = sub_path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    let parent_name_lower = sub_path
        .parent()
        .and_then(|p| p.file_name())
        .and_then(|n| n.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();

    // Direct prefix match: `Movie.2024.mp4` <-> `Movie.2024.tur.srt`
    if sub_stem_lower == video_stem_lower
        || sub_stem_lower.starts_with(&format!("{video_stem_lower}."))
        || sub_stem_lower.starts_with(&format!("{video_stem_lower}_"))
        || sub_stem_lower.starts_with(&format!("{video_stem_lower}-"))
        || sub_stem_lower.starts_with(&format!("{video_stem_lower} "))
    {
        return true;
    }

    // Episode key match (in subtitle filename OR nested subfolder name)
    if let Some(ep_key) = video_episode_key {
        let sub_ep = extract_episode_key(&sub_stem_lower);
        let dir_ep = extract_episode_key(&parent_name_lower);
        if sub_ep.as_deref() == Some(ep_key) || dir_ep.as_deref() == Some(ep_key) {
            return true;
        }
    }

    // Single-movie `Subs/Turkish.srt` case (only when video isn't an episode)
    if !in_same_dir && video_episode_key.is_none() {
        let dir_is_subs_root = matches!(parent_name_lower.as_str(), "subs" | "subtitles" | "sub");
        if dir_is_subs_root && detect_language_from_filename(&sub_stem_lower).is_some() {
            return true;
        }
    }

    false
}

/// Find companion external subtitles for a single video file.
/// Scans the same folder plus any `subs/` / `Subtitles/` / `sub/` subfolder (nested up to depth 3).
pub fn find_companion_subtitles(video_path: &Path) -> Vec<CompanionSubtitle> {
    let Some(base_dir) = video_path.parent() else {
        return Vec::new();
    };
    let video_stem_lower = video_path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    let video_ep = extract_episode_key(&video_stem_lower);

    let mut candidates: Vec<(PathBuf, bool)> = Vec::new();
    if let Ok(entries) = fs::read_dir(base_dir) {
        for entry in entries.flatten() {
            let p = entry.path();
            if p.is_file() && is_subtitle_file(&p) {
                candidates.push((p, true));
            } else if p.is_dir() {
                let dname = p
                    .file_name()
                    .and_then(|n| n.to_str())
                    .unwrap_or("")
                    .to_ascii_lowercase();
                if matches!(dname.as_str(), "subs" | "subtitles" | "sub") {
                    let mut nested = Vec::new();
                    collect_subtitles_recursive(&p, 3, &mut nested);
                    for sub in nested {
                        candidates.push((sub, false));
                    }
                }
            }
        }
    }

    let mut matched: Vec<CompanionSubtitle> = candidates
        .into_iter()
        .filter(|(p, same_dir)| {
            subtitle_matches_video(p, &video_stem_lower, video_ep.as_deref(), *same_dir)
        })
        .map(|(p, _)| build_companion(&p, base_dir))
        .collect();

    matched.sort_by(|a, b| a.file_name.cmp(&b.file_name));
    matched.dedup_by(|a, b| a.path == b.path);
    matched
}

/// Scan a TV season folder and match every episode video file with its companion subtitles.
pub fn scan_season_folder(folder_path: &Path) -> Vec<SeasonMatchRow> {
    let mut videos = Vec::new();
    let mut all_subs = Vec::new();

    if let Ok(entries) = fs::read_dir(folder_path) {
        for entry in entries.flatten() {
            let p = entry.path();
            if is_video_file(&p) {
                videos.push(p);
            } else if is_subtitle_file(&p) {
                all_subs.push(p);
            } else if p.is_dir() {
                let dname = p
                    .file_name()
                    .and_then(|n| n.to_str())
                    .unwrap_or("")
                    .to_ascii_lowercase();
                if matches!(dname.as_str(), "subs" | "subtitles" | "sub") {
                    collect_subtitles_recursive(&p, 3, &mut all_subs);
                }
            }
        }
    }

    videos.sort();
    let mut rows = Vec::new();
    let mut seen_keys: BTreeMap<String, usize> = BTreeMap::new();

    for video_path in videos {
        let video_file_name = video_path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("")
            .to_string();
        let video_stem_lower = video_path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("")
            .to_ascii_lowercase();
        let ep_key = extract_episode_key(&video_stem_lower);
        let display_key = ep_key.clone().unwrap_or_else(|| video_stem_lower.clone());

        let mut matched: Vec<CompanionSubtitle> = all_subs
            .iter()
            .filter(|sub_path| {
                let same_dir = sub_path.parent() == video_path.parent();
                subtitle_matches_video(sub_path, &video_stem_lower, ep_key.as_deref(), same_dir)
            })
            .map(|p| build_companion(p, folder_path))
            .collect();

        matched.sort_by(|a, b| a.file_name.cmp(&b.file_name));
        let count = seen_keys.entry(display_key.clone()).or_insert(0);
        *count += 1;

        rows.push(SeasonMatchRow {
            episode_key: display_key,
            video_path: video_path.to_string_lossy().to_string(),
            video_file_name,
            missing_subtitle: matched.is_empty(),
            subtitles: matched,
        });
    }

    rows
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn extracts_episode_keys() {
        assert_eq!(
            extract_episode_key("My.Show.S01E03.1080p.WEB-DL.mkv"),
            Some("S01E03".to_string())
        );
        assert_eq!(
            extract_episode_key("anime_2x09_bluray.mp4"),
            Some("S02E09".to_string())
        );
        assert_eq!(extract_episode_key("Inception.2010.mkv"), None);
    }

    #[test]
    fn season_scan_matches_direct_nested_and_flags_missing() {
        let dir = tempdir().unwrap();
        let root = dir.path();

        fs::write(root.join("Show.S01E01.mp4"), b"v1").unwrap();
        fs::write(root.join("Show.S01E01.tur.srt"), b"s1").unwrap();
        fs::write(root.join("Show.S01E02.mp4"), b"v2").unwrap();
        fs::write(root.join("Show.S01E03.mp4"), b"v3").unwrap();

        let nested = root.join("Subs").join("Show.S01E02");
        fs::create_dir_all(&nested).unwrap();
        fs::write(nested.join("Turkish.forced.srt"), b"s2").unwrap();

        let rows = scan_season_folder(root);
        assert_eq!(rows.len(), 3);

        assert_eq!(rows[0].episode_key, "S01E01");
        assert!(!rows[0].missing_subtitle);
        assert_eq!(rows[0].subtitles.len(), 1);
        assert_eq!(rows[0].subtitles[0].language.as_deref(), Some("tur"));

        assert_eq!(rows[1].episode_key, "S01E02");
        assert!(!rows[1].missing_subtitle);
        assert_eq!(rows[1].subtitles.len(), 1);
        assert!(rows[1].subtitles[0].is_forced);
        assert_eq!(rows[1].subtitles[0].language.as_deref(), Some("tur"));

        assert_eq!(rows[2].episode_key, "S01E03");
        assert!(rows[2].missing_subtitle);
        assert!(rows[2].subtitles.is_empty());
    }
}
