use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Preferences {
    pub default_container: String,
    pub default_output_dir: Option<String>,
    pub default_subtitle_language: String,
    pub auto_utf8_subtitles: bool,
    pub faststart: bool,
    pub ffmpeg_path: Option<String>,
    pub ffprobe_path: Option<String>,
    pub tmdb_api_key: Option<String>,
}

impl Default for Preferences {
    fn default() -> Self {
        Self {
            default_container: "keep".to_string(),
            default_output_dir: None,
            default_subtitle_language: "eng".to_string(),
            auto_utf8_subtitles: true,
            faststart: true,
            ffmpeg_path: None,
            ffprobe_path: None,
            tmdb_api_key: None,
        }
    }
}

pub fn preferences_path() -> Option<PathBuf> {
    let base = dirs::config_dir()?;
    Some(base.join("subbs").join("preferences.json"))
}

pub fn load_preferences() -> Preferences {
    let Some(path) = preferences_path() else {
        return Preferences::default();
    };
    let Ok(raw) = fs::read_to_string(&path) else {
        return Preferences::default();
    };
    serde_json::from_str(&raw).unwrap_or_default()
}

pub fn save_preferences(prefs: &Preferences) -> Result<(), String> {
    let path = preferences_path().ok_or_else(|| "Unable to resolve OS config directory.".to_string())?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create config directory '{}': {e}", parent.display()))?;
    }
    let json = serde_json::to_string_pretty(prefs)
        .map_err(|e| format!("Failed to serialize preferences: {e}"))?;
    fs::write(&path, json.as_bytes())
        .map_err(|e| format!("Failed to write preferences '{}': {e}", path.display()))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn preferences_default_and_serde_round_trip() {
        let def = Preferences::default();
        assert_eq!(def.default_container, "keep");
        assert_eq!(def.default_subtitle_language, "eng");
        assert!(def.auto_utf8_subtitles);
        assert!(def.faststart);
        assert!(def.tmdb_api_key.is_none());

        let json = serde_json::to_string(&def).unwrap();
        let back: Preferences = serde_json::from_str(&json).unwrap();
        assert_eq!(def, back);
    }
}
