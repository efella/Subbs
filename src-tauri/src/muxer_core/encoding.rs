use chardetng::EncodingDetector;
use encoding_rs::{Encoding, UTF_16BE, UTF_16LE, WINDOWS_1252, WINDOWS_1254};
use std::fs;
use std::path::{Path, PathBuf};
use thiserror::Error;
use uuid::Uuid;

#[derive(Debug, Error)]
pub enum EncodingError {
    #[error("Failed to read subtitle file '{path}': {source}")]
    Read {
        path: String,
        source: std::io::Error,
    },
    #[error("Failed to write normalized UTF-8 subtitle '{path}': {source}")]
    Write {
        path: String,
        source: std::io::Error,
    },
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NormalizedSubtitle {
    pub path: PathBuf,
    pub was_converted: bool,
    pub detected_encoding: String,
}

fn is_binary_subtitle(path: &Path) -> bool {
    matches!(
        path.extension()
            .and_then(|e| e.to_str())
            .map(|s| s.to_ascii_lowercase())
            .as_deref(),
        Some("sup") | Some("sub") | Some("idx")
    )
}

fn indicates_turkish(path: &Path, lang_hint: Option<&str>) -> bool {
    if let Some(lang) = lang_hint {
        let lower = lang.trim().to_ascii_lowercase();
        if matches!(lower.as_str(), "tr" | "tur" | "turkish" | "türkçe" | "turkce") {
            return true;
        }
    }

    let file_name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();

    let stem = path
        .file_stem()
        .and_then(|n| n.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();

    let tokens: Vec<&str> = stem
        .split(|c: char| !c.is_alphanumeric())
        .filter(|t| !t.is_empty())
        .collect();

    tokens.iter().any(|t| {
        matches!(
            *t,
            "tr" | "tur" | "turkish" | "turkce" | "turk" | "trdub" | "trsub"
        )
    }) || file_name.contains(".tr.")
        || file_name.contains(".tur.")
        || file_name.contains("türkçe")
}

fn write_utf8_temp(src_path: &Path, temp_dir: &Path, content: &str) -> Result<PathBuf, EncodingError> {
    fs::create_dir_all(temp_dir).map_err(|source| EncodingError::Write {
        path: temp_dir.to_string_lossy().to_string(),
        source,
    })?;
    let ext = src_path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("srt");
    let stem = src_path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("subtitle");
    let short_id = &Uuid::new_v4().simple().to_string()[..8];
    let out_path = temp_dir.join(format!("{stem}.utf8_{short_id}.{ext}"));
    fs::write(&out_path, content.as_bytes()).map_err(|source| EncodingError::Write {
        path: out_path.to_string_lossy().to_string(),
        source,
    })?;
    Ok(out_path)
}

/// Normalize external text subtitle files to UTF-8.
///
/// Order of checks:
/// 1. Binary bitmap subtitles (`.sup`, `.sub`, `.idx`) are passed through untouched.
/// 2. UTF-8 BOM (`EF BB BF`) -> strip BOM if valid UTF-8 and write temp file.
/// 3. UTF-16 LE/BE BOM -> decode to UTF-8 temp file.
/// 4. Strict UTF-8 validation -> return original path untouched if already valid UTF-8.
/// 5. `chardetng` detection with `Some(b"tr")` TLD hint when filename/language indicates Turkish,
///    plus a short-file safeguard overriding `Windows-1252`/`ISO-8859-1` to `Windows-1254`.
pub fn normalize_subtitle_to_utf8(
    src_path: &Path,
    lang_hint: Option<&str>,
    temp_dir: &Path,
) -> Result<NormalizedSubtitle, EncodingError> {
    if is_binary_subtitle(src_path) {
        return Ok(NormalizedSubtitle {
            path: src_path.to_path_buf(),
            was_converted: false,
            detected_encoding: "binary".to_string(),
        });
    }

    let bytes = fs::read(src_path).map_err(|source| EncodingError::Read {
        path: src_path.to_string_lossy().to_string(),
        source,
    })?;

    // UTF-8 BOM
    if bytes.starts_with(&[0xEF, 0xBB, 0xBF]) {
        if let Ok(text) = std::str::from_utf8(&bytes[3..]) {
            let out = write_utf8_temp(src_path, temp_dir, text)?;
            return Ok(NormalizedSubtitle {
                path: out,
                was_converted: true,
                detected_encoding: "UTF-8-BOM".to_string(),
            });
        }
    }

    // UTF-16 LE BOM
    if bytes.starts_with(&[0xFF, 0xFE]) {
        let (decoded, _, _) = UTF_16LE.decode(&bytes[2..]);
        let out = write_utf8_temp(src_path, temp_dir, &decoded)?;
        return Ok(NormalizedSubtitle {
            path: out,
            was_converted: true,
            detected_encoding: "UTF-16LE".to_string(),
        });
    }

    // UTF-16 BE BOM
    if bytes.starts_with(&[0xFE, 0xFF]) {
        let (decoded, _, _) = UTF_16BE.decode(&bytes[2..]);
        let out = write_utf8_temp(src_path, temp_dir, &decoded)?;
        return Ok(NormalizedSubtitle {
            path: out,
            was_converted: true,
            detected_encoding: "UTF-16BE".to_string(),
        });
    }

    // Already valid UTF-8 -> leave untouched
    if std::str::from_utf8(&bytes).is_ok() {
        return Ok(NormalizedSubtitle {
            path: src_path.to_path_buf(),
            was_converted: false,
            detected_encoding: "UTF-8".to_string(),
        });
    }

    // Non-UTF-8: run chardetng with optional Turkish TLD hint
    let is_turkish = indicates_turkish(src_path, lang_hint);
    let mut detector = EncodingDetector::new();
    detector.feed(&bytes, true);
    let mut encoding: &'static Encoding =
        detector.guess(if is_turkish { Some(b"tr") } else { None }, true);

    // Short Turkish Windows-1254 files can occasionally look like Windows-1252.
    if is_turkish
        && (encoding == WINDOWS_1252 || encoding.name().eq_ignore_ascii_case("ISO-8859-1"))
    {
        encoding = WINDOWS_1254;
    }

    let (decoded, _, _) = encoding.decode(&bytes);
    let out = write_utf8_temp(src_path, temp_dir, &decoded)?;
    Ok(NormalizedSubtitle {
        path: out,
        was_converted: true,
        detected_encoding: encoding.name().to_string(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn valid_utf8_subtitle_is_untouched() {
        let dir = tempdir().unwrap();
        let src = dir.path().join("movie.eng.srt");
        fs::write(&src, "1\n00:00:01,000 --> 00:00:02,000\nHello world!\n").unwrap();

        let out_dir = dir.path().join("tmp");
        let res = normalize_subtitle_to_utf8(&src, Some("eng"), &out_dir).unwrap();
        assert!(!res.was_converted);
        assert_eq!(res.detected_encoding, "UTF-8");
        assert_eq!(res.path, src);
    }

    #[test]
    fn turkish_windows_1254_short_subtitle_converts_cleanly() {
        let dir = tempdir().unwrap();
        let src = dir.path().join("show.S01E01.tur.srt");
        let original = "1\n00:00:00,200 --> 00:00:01,800\nışık şehir çağrı ğ ş ı İ ö ü ç\n";
        let (encoded, _, had_errors) = WINDOWS_1254.encode(original);
        assert!(!had_errors);
        fs::write(&src, encoded.as_ref()).unwrap();

        let out_dir = dir.path().join("tmp");
        let res = normalize_subtitle_to_utf8(&src, Some("tur"), &out_dir).unwrap();
        assert!(res.was_converted);
        assert_eq!(res.detected_encoding, "windows-1254");
        let roundtrip = fs::read_to_string(&res.path).unwrap();
        assert_eq!(roundtrip, original);
    }

    #[test]
    fn turkish_filename_hint_works_without_lang_arg() {
        let dir = tempdir().unwrap();
        let src = dir.path().join("film.tr.srt");
        let original = "1\n00:00:00,100 --> 00:00:01,000\nÇok güzel bir akşam\n";
        let (encoded, _, _) = WINDOWS_1254.encode(original);
        fs::write(&src, encoded.as_ref()).unwrap();

        let out_dir = dir.path().join("tmp");
        let res = normalize_subtitle_to_utf8(&src, None, &out_dir).unwrap();
        assert!(res.was_converted);
        assert_eq!(fs::read_to_string(&res.path).unwrap(), original);
    }

    #[test]
    fn utf16_le_bom_converts_to_utf8() {
        let dir = tempdir().unwrap();
        let src = dir.path().join("anime.jpn.srt");
        let original = "1\n00:00:00,000 --> 00:00:01,000\nMerhaba dünya!\n";
        let mut bytes = vec![0xFF, 0xFE];
        for unit in original.encode_utf16() {
            bytes.extend_from_slice(&unit.to_le_bytes());
        }
        fs::write(&src, bytes).unwrap();

        let out_dir = dir.path().join("tmp");
        let res = normalize_subtitle_to_utf8(&src, Some("jpn"), &out_dir).unwrap();
        assert!(res.was_converted);
        assert_eq!(res.detected_encoding, "UTF-16LE");
        assert_eq!(fs::read_to_string(&res.path).unwrap(), original);
    }
}
