use crate::muxer_core::models::Chapter;
use quick_xml::events::{BytesDecl, BytesEnd, BytesStart, BytesText, Event};
use quick_xml::{Reader, Writer};
use std::collections::BTreeMap;
use std::fs;
use std::io::Cursor;
use std::path::Path;
use thiserror::Error;

#[derive(Debug, Error)]
pub enum ChapterError {
    #[error("Failed to read chapter file '{path}': {source}")]
    Read {
        path: String,
        source: std::io::Error,
    },
    #[error("Failed to write chapter file '{path}': {source}")]
    Write {
        path: String,
        source: std::io::Error,
    },
    #[error("Invalid chapter timestamp: '{0}'")]
    InvalidTimestamp(String),
    #[error("XML chapter error: {0}")]
    Xml(String),
}

/// Format milliseconds as `HH:MM:SS.mmm`.
pub fn format_timestamp_ms(ms: u64) -> String {
    let hours = ms / 3_600_000;
    let minutes = (ms % 3_600_000) / 60_000;
    let seconds = (ms % 60_000) / 1_000;
    let millis = ms % 1_000;
    format!("{hours:02}:{minutes:02}:{seconds:02}.{millis:03}")
}

/// Parse `HH:MM:SS.mmm` (or `HH:MM:SS,mmm` or `HH:MM:SS.nnnnnnnnn`) into milliseconds.
pub fn parse_timestamp_ms(s: &str) -> Result<u64, ChapterError> {
    let trimmed = s.trim();
    let (hms, frac_opt) = if let Some((a, b)) = trimmed.split_once('.') {
        (a, Some(b))
    } else if let Some((a, b)) = trimmed.split_once(',') {
        (a, Some(b))
    } else {
        (trimmed, None)
    };

    let parts: Vec<&str> = hms.split(':').collect();
    if parts.len() != 3 {
        return Err(ChapterError::InvalidTimestamp(trimmed.to_string()));
    }
    let h: u64 = parts[0]
        .parse()
        .map_err(|_| ChapterError::InvalidTimestamp(trimmed.to_string()))?;
    let m: u64 = parts[1]
        .parse()
        .map_err(|_| ChapterError::InvalidTimestamp(trimmed.to_string()))?;
    let sec: u64 = parts[2]
        .parse()
        .map_err(|_| ChapterError::InvalidTimestamp(trimmed.to_string()))?;

    let ms = if let Some(frac) = frac_opt {
        let digits: String = frac.chars().take_while(|c| c.is_ascii_digit()).collect();
        if digits.is_empty() {
            0
        } else if digits.len() >= 3 {
            digits[..3]
                .parse::<u64>()
                .map_err(|_| ChapterError::InvalidTimestamp(trimmed.to_string()))?
        } else {
            let padded = format!("{digits:0<3}");
            padded
                .parse::<u64>()
                .map_err(|_| ChapterError::InvalidTimestamp(trimmed.to_string()))?
        }
    } else {
        0
    };

    Ok(h * 3_600_000 + m * 60_000 + sec * 1_000 + ms)
}

/// Parse OGM-style `.txt` chapters (`CHAPTER01=00:00:00.000`, `CHAPTER01NAME=Intro`).
pub fn parse_ogm_txt(content: &str) -> Result<Vec<Chapter>, ChapterError> {
    let mut times: BTreeMap<String, u64> = BTreeMap::new();
    let mut names: BTreeMap<String, String> = BTreeMap::new();

    for raw_line in content.lines() {
        let line = raw_line.trim().trim_start_matches('\u{feff}');
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let Some((key, val)) = line.split_once('=') else {
            continue;
        };
        let key_upper = key.trim().to_ascii_uppercase();
        if !key_upper.starts_with("CHAPTER") {
            continue;
        }
        let rest = &key_upper["CHAPTER".len()..];
        if let Some(num) = rest.strip_suffix("NAME") {
            names.insert(num.to_string(), val.trim().to_string());
        } else if rest.chars().all(|c| c.is_ascii_digit()) && !rest.is_empty() {
            times.insert(rest.to_string(), parse_timestamp_ms(val)?);
        }
    }

    let mut chapters: Vec<Chapter> = times
        .into_iter()
        .enumerate()
        .map(|(i, (num, start_ms))| {
            let title = names
                .remove(&num)
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| format!("Chapter {}", i + 1));
            Chapter {
                id: format!("ch-{}", i + 1),
                title,
                start_ms,
                end_ms: None,
            }
        })
        .collect();

    chapters.sort_by_key(|c| c.start_ms);
    Ok(chapters)
}

/// Serialize chapters as OGM `.txt`.
pub fn format_ogm_txt(chapters: &[Chapter]) -> String {
    let mut sorted = chapters.to_vec();
    sorted.sort_by_key(|c| c.start_ms);
    let mut out = String::new();
    for (i, ch) in sorted.iter().enumerate() {
        let num = i + 1;
        out.push_str(&format!(
            "CHAPTER{num:02}={}\nCHAPTER{num:02}NAME={}\n",
            format_timestamp_ms(ch.start_ms),
            ch.title.replace(['\r', '\n'], " ")
        ));
    }
    out
}

/// Parse Matroska XML chapters (`<Chapters>...<ChapterAtom>...</ChapterAtom></Chapters>`).
pub fn parse_matroska_xml(content: &str) -> Result<Vec<Chapter>, ChapterError> {
    let mut reader = Reader::from_str(content);
    reader.config_mut().trim_text(true);

    let mut buf = Vec::new();
    let mut chapters = Vec::new();
    let mut in_atom = false;
    let mut current_tag = String::new();
    let mut cur_start: Option<u64> = None;
    let mut cur_end: Option<u64> = None;
    let mut cur_title: Option<String> = None;

    loop {
        match reader.read_event_into(&mut buf) {
            Ok(Event::Start(e)) => {
                let name = String::from_utf8_lossy(e.name().as_ref()).to_string();
                if name == "ChapterAtom" {
                    in_atom = true;
                    cur_start = None;
                    cur_end = None;
                    cur_title = None;
                }
                current_tag = name;
            }
            Ok(Event::Text(t)) if in_atom => {
                let text = t
                    .unescape()
                    .map_err(|e| ChapterError::Xml(e.to_string()))?
                    .to_string();
                match current_tag.as_str() {
                    "ChapterTimeStart" => cur_start = Some(parse_timestamp_ms(&text)?),
                    "ChapterTimeEnd" => cur_end = Some(parse_timestamp_ms(&text)?),
                    "ChapterString" => {
                        if cur_title.is_none() && !text.trim().is_empty() {
                            cur_title = Some(text.trim().to_string());
                        }
                    }
                    _ => {}
                }
            }
            Ok(Event::End(e)) => {
                let name = String::from_utf8_lossy(e.name().as_ref()).to_string();
                if name == "ChapterAtom" && in_atom {
                    if let Some(start_ms) = cur_start {
                        let idx = chapters.len() + 1;
                        chapters.push(Chapter {
                            id: format!("ch-{idx}"),
                            title: cur_title
                                .take()
                                .unwrap_or_else(|| format!("Chapter {idx}")),
                            start_ms,
                            end_ms: cur_end,
                        });
                    }
                    in_atom = false;
                }
                current_tag.clear();
            }
            Ok(Event::Eof) => break,
            Err(e) => return Err(ChapterError::Xml(e.to_string())),
            _ => {}
        }
        buf.clear();
    }

    chapters.sort_by_key(|c| c.start_ms);
    Ok(chapters)
}

/// Serialize chapters as Matroska `.xml`.
pub fn format_matroska_xml(chapters: &[Chapter]) -> String {
    let mut sorted = chapters.to_vec();
    sorted.sort_by_key(|c| c.start_ms);

    let mut writer = Writer::new_with_indent(Cursor::new(Vec::new()), b' ', 2);
    let _ = writer.write_event(Event::Decl(BytesDecl::new("1.0", Some("UTF-8"), None)));
    let _ = writer.write_event(Event::Start(BytesStart::new("Chapters")));
    let _ = writer.write_event(Event::Start(BytesStart::new("EditionEntry")));

    for (i, ch) in sorted.iter().enumerate() {
        let _ = writer.write_event(Event::Start(BytesStart::new("ChapterAtom")));

        let _ = writer.write_event(Event::Start(BytesStart::new("ChapterUID")));
        let _ = writer.write_event(Event::Text(BytesText::new(&(i + 1).to_string())));
        let _ = writer.write_event(Event::End(BytesEnd::new("ChapterUID")));

        let _ = writer.write_event(Event::Start(BytesStart::new("ChapterTimeStart")));
        let _ = writer.write_event(Event::Text(BytesText::new(&format_timestamp_ms(ch.start_ms))));
        let _ = writer.write_event(Event::End(BytesEnd::new("ChapterTimeStart")));

        if let Some(end_ms) = ch.end_ms {
            let _ = writer.write_event(Event::Start(BytesStart::new("ChapterTimeEnd")));
            let _ = writer.write_event(Event::Text(BytesText::new(&format_timestamp_ms(end_ms))));
            let _ = writer.write_event(Event::End(BytesEnd::new("ChapterTimeEnd")));
        }

        let _ = writer.write_event(Event::Start(BytesStart::new("ChapterDisplay")));
        let _ = writer.write_event(Event::Start(BytesStart::new("ChapterString")));
        let _ = writer.write_event(Event::Text(BytesText::new(&ch.title)));
        let _ = writer.write_event(Event::End(BytesEnd::new("ChapterString")));
        let _ = writer.write_event(Event::End(BytesEnd::new("ChapterDisplay")));

        let _ = writer.write_event(Event::End(BytesEnd::new("ChapterAtom")));
    }

    let _ = writer.write_event(Event::End(BytesEnd::new("EditionEntry")));
    let _ = writer.write_event(Event::End(BytesEnd::new("Chapters")));

    let bytes = writer.into_inner().into_inner();
    String::from_utf8(bytes).unwrap_or_default()
}

fn escape_ffmetadata(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    for ch in value.chars() {
        match ch {
            '=' | ';' | '#' | '\\' | '\n' => {
                out.push('\\');
                out.push(ch);
            }
            '\r' => {}
            _ => out.push(ch),
        }
    }
    out
}

/// Serialize chapters to FFmpeg `FFMETADATA1` format (`TIMEBASE=1/1000`).
pub fn to_ffmetadata(chapters: &[Chapter], total_duration_ms: u64) -> String {
    let mut sorted = chapters.to_vec();
    sorted.sort_by_key(|c| c.start_ms);

    let mut out = String::from(";FFMETADATA1\n");
    for (i, ch) in sorted.iter().enumerate() {
        let inferred_end = ch
            .end_ms
            .or_else(|| sorted.get(i + 1).map(|next| next.start_ms))
            .unwrap_or(total_duration_ms.max(ch.start_ms + 1));
        let end_ms = inferred_end.max(ch.start_ms);

        out.push_str("[CHAPTER]\n");
        out.push_str("TIMEBASE=1/1000\n");
        out.push_str(&format!("START={}\n", ch.start_ms));
        out.push_str(&format!("END={end_ms}\n"));
        out.push_str(&format!("title={}\n", escape_ffmetadata(&ch.title)));
    }
    out
}

pub fn import_chapters_from_file(path: &Path) -> Result<Vec<Chapter>, ChapterError> {
    let content = fs::read_to_string(path).map_err(|source| ChapterError::Read {
        path: path.to_string_lossy().to_string(),
        source,
    })?;
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    if ext == "xml" || content.trim_start().starts_with('<') {
        parse_matroska_xml(&content)
    } else {
        parse_ogm_txt(&content)
    }
}

pub fn export_chapters_to_file(
    path: &Path,
    format: &str,
    chapters: &[Chapter],
) -> Result<(), ChapterError> {
    let content = if format.eq_ignore_ascii_case("xml") {
        format_matroska_xml(chapters)
    } else {
        format_ogm_txt(chapters)
    };
    fs::write(path, content.as_bytes()).map_err(|source| ChapterError::Write {
        path: path.to_string_lossy().to_string(),
        source,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_chapters() -> Vec<Chapter> {
        vec![
            Chapter {
                id: "1".to_string(),
                title: "Intro & Title".to_string(),
                start_ms: 0,
                end_ms: Some(1_000),
            },
            Chapter {
                id: "2".to_string(),
                title: "Act 1 = Start".to_string(),
                start_ms: 1_000,
                end_ms: Some(2_000),
            },
        ]
    }

    #[test]
    fn ogm_txt_round_trip() {
        let txt = format_ogm_txt(&sample_chapters());
        let parsed = parse_ogm_txt(&txt).unwrap();
        assert_eq!(parsed.len(), 2);
        assert_eq!(parsed[0].start_ms, 0);
        assert_eq!(parsed[0].title, "Intro & Title");
        assert_eq!(parsed[1].start_ms, 1_000);
        assert_eq!(parsed[1].title, "Act 1 = Start");
    }

    #[test]
    fn matroska_xml_round_trip() {
        let xml = format_matroska_xml(&sample_chapters());
        let parsed = parse_matroska_xml(&xml).unwrap();
        assert_eq!(parsed.len(), 2);
        assert_eq!(parsed[0].start_ms, 0);
        assert_eq!(parsed[0].title, "Intro & Title");
        assert_eq!(parsed[1].start_ms, 1_000);
        assert_eq!(parsed[1].end_ms, Some(2_000));
    }

    #[test]
    fn ffmetadata_escapes_special_chars() {
        let meta = to_ffmetadata(&sample_chapters(), 2_000);
        assert!(meta.starts_with(";FFMETADATA1\n"));
        assert!(meta.contains("START=0\nEND=1000\n"));
        assert!(meta.contains("title=Act 1 \\= Start\n"));
    }
}
