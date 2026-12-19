use crate::muxer_core::compat::{evaluate_job_compatibility, is_bitmap_subtitle, is_text_subtitle};
use crate::muxer_core::models::{
    AudioAction, BurnInStyle, CompatSeverity, MuxJobSpec, MuxPlanPreview, SubtitleMode,
    TrackPlanBadge, TrackSpec, TrackType,
};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use thiserror::Error;

#[derive(Debug, Error)]
pub enum BuildError {
    #[error("Cannot build ffmpeg command due to blocking compatibility errors: {0}")]
    Incompatible(String),
}

fn format_itsoffset(delay_ms: i64) -> String {
    let secs = delay_ms as f64 / 1000.0;
    format!("{secs:.3}")
}

fn build_disposition_value(track: &TrackSpec) -> String {
    let mut flags = Vec::new();
    if track.is_default {
        flags.push("default");
    }
    if track.is_forced {
        flags.push("forced");
    }
    if track.is_hearing_impaired {
        flags.push("hearing_impaired");
    }
    if flags.is_empty() {
        "0".to_string()
    } else {
        flags.join("+")
    }
}

fn artwork_mime_and_name(path: &Path) -> (&'static str, &'static str) {
    match path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .as_deref()
    {
        Some("png") => ("image/png", "cover.png"),
        _ => ("image/jpeg", "cover.jpg"),
    }
}

/// Convert `#RRGGBB` + alpha (`00` = opaque, `FF` = transparent) into ASS `&HAABBGGRR` byte order.
pub fn hex_to_ass_color(hex: &str, alpha: u8) -> String {
    let cleaned = hex.trim().trim_start_matches('#');
    let (r, g, b) = if cleaned.len() == 6 {
        let r = u8::from_str_radix(&cleaned[0..2], 16).unwrap_or(0xFF);
        let g = u8::from_str_radix(&cleaned[2..4], 16).unwrap_or(0xFF);
        let b = u8::from_str_radix(&cleaned[4..6], 16).unwrap_or(0xFF);
        (r, g, b)
    } else {
        (0xFF, 0xFF, 0xFF)
    };
    format!("&H{alpha:02X}{b:02X}{g:02X}{r:02X}")
}

/// Format a `BurnInStyle` into an FFmpeg `subtitles` `force_style` ASS override string.
pub fn format_ass_force_style(style: &BurnInStyle) -> String {
    let font_clean: String = style
        .font_name
        .chars()
        .filter(|c| !matches!(c, '\'' | ',' | ':' | ';' | '\\' | '\r' | '\n'))
        .collect();
    let font_name = if font_clean.trim().is_empty() {
        "Arial"
    } else {
        font_clean.trim()
    };
    let bold = if style.bold { -1 } else { 0 };
    let italic = if style.italic { -1 } else { 0 };
    let primary = hex_to_ass_color(&style.primary_color, 0);
    let alignment = match style.alignment {
        2 | 5 | 8 => style.alignment,
        _ => 2,
    };

    let (border_style, outline_colour, back_colour, outline, shadow) = if style.opaque_box {
        let opacity = style.box_opacity.min(100) as u32;
        let box_alpha = (((100 - opacity) * 255) / 100) as u8;
        let box_col = hex_to_ass_color(&style.outline_color, box_alpha);
        (3, box_col.clone(), box_col, style.outline_width.max(3), 0)
    } else {
        let out_col = hex_to_ass_color(&style.outline_color, 0);
        (
            1,
            out_col,
            "&H80000000".to_string(),
            style.outline_width,
            style.shadow_depth,
        )
    };

    format!(
        "FontName={font_name},FontSize={},PrimaryColour={primary},OutlineColour={outline_colour},BackColour={back_colour},Bold={bold},Italic={italic},BorderStyle={border_style},Outline={outline},Shadow={shadow},Alignment={alignment},MarginV={}",
        style.font_size.clamp(8, 120),
        style.margin_v.min(300)
    )
}

/// Escape a filesystem path for use inside FFmpeg's single-quoted `subtitles=filename='...'` filter option.
pub fn escape_ffmpeg_filter_path(path: &str) -> String {
    let mut out = String::with_capacity(path.len() + 8);
    for ch in path.chars() {
        match ch {
            '\\' => out.push('/'),
            '\'' => out.push_str("\\'"),
            ':' => out.push_str("\\:"),
            '[' => out.push_str("\\["),
            ']' => out.push_str("\\]"),
            ',' => out.push_str("\\,"),
            ';' => out.push_str("\\;"),
            _ => out.push(ch),
        }
    }
    out
}

/// Build the exact `ffmpeg` argument array for a mux job.
///
/// Key guarantees:
/// - Input `0` is always `job.primary_input` at delay `0`.
/// - Tracks are grouped into inputs by `(resolved_path, delay_ms)` so `-itsoffset`
///   only shifts the intended track(s) and never sibling tracks from the same file.
/// - Dispositions are always emitted explicitly (`0` when cleared, or `default+forced`).
/// - When writing edited chapters via `-f ffmetadata`, `-map_metadata 0` and
///   `-map_chapters <meta_input_idx>` are emitted explicitly so global tags are preserved.
pub fn build_ffmpeg_args(
    job: &MuxJobSpec,
    resolved_sub_paths: &HashMap<String, PathBuf>,
    ffmetadata_path: Option<&Path>,
    output_target_path: &Path,
) -> Result<Vec<String>, BuildError> {
    let is_mp4 = job.output_container.is_mp4_family();
    let mut args = vec![
        "-hide_banner".to_string(),
        "-y".to_string(),
        "-nostdin".to_string(),
    ];

    // Map (resolved_path_string, delay_ms) -> ffmpeg input index.
    let mut input_map: HashMap<(String, i64), usize> = HashMap::new();
    let mut next_input_idx: usize = 0;

    // Input 0 is always primary_input at delay 0.
    args.push("-i".to_string());
    args.push(job.primary_input.clone());
    input_map.insert((job.primary_input.clone(), 0), next_input_idx);
    next_input_idx += 1;

    // Partition enabled burn-in subtitle tracks (never mapped as soft -c:s outputs).
    let burn_in_text_tracks: Vec<&TrackSpec> = job
        .tracks
        .iter()
        .filter(|t| {
            t.enabled
                && t.track_type == TrackType::Subtitle
                && t.subtitle_mode == Some(SubtitleMode::BurnIn)
                && !is_bitmap_subtitle(t)
        })
        .collect();
    let burn_in_bitmap_tracks: Vec<&TrackSpec> = job
        .tracks
        .iter()
        .filter(|t| {
            t.enabled
                && t.track_type == TrackType::Subtitle
                && t.subtitle_mode == Some(SubtitleMode::BurnIn)
                && is_bitmap_subtitle(t)
        })
        .collect();
    let has_burn_in = !burn_in_text_tracks.is_empty() || !burn_in_bitmap_tracks.is_empty();

    // Register deduplicated inputs for every enabled track (skip text burn-in subs,
    // which are read via libass `subtitles=filename='...'`).
    let mut track_input_indices: Vec<usize> = Vec::with_capacity(job.tracks.len());
    for track in &job.tracks {
        if !track.enabled {
            track_input_indices.push(0);
            continue;
        }
        let is_text_burn_in = track.track_type == TrackType::Subtitle
            && track.subtitle_mode == Some(SubtitleMode::BurnIn)
            && !is_bitmap_subtitle(track);
        if is_text_burn_in {
            track_input_indices.push(0);
            continue;
        }
        let resolved = resolved_sub_paths
            .get(&track.id)
            .map(|p| p.to_string_lossy().to_string())
            .unwrap_or_else(|| track.source_path.clone());
        let key = (resolved.clone(), track.delay_ms);
        let idx = if let Some(&existing) = input_map.get(&key) {
            existing
        } else {
            if track.delay_ms != 0 {
                args.push("-itsoffset".to_string());
                args.push(format_itsoffset(track.delay_ms));
            }
            args.push("-i".to_string());
            args.push(resolved);
            let assigned = next_input_idx;
            input_map.insert(key, assigned);
            next_input_idx += 1;
            assigned
        };
        track_input_indices.push(idx);
    }

    // Cover artwork input for MP4/M4V (MKV uses -attach output option instead).
    let mp4_artwork_input_idx = if is_mp4 {
        job.artwork_path
            .as_deref()
            .filter(|p| !p.trim().is_empty())
            .map(|art_path| {
                args.push("-i".to_string());
                args.push(art_path.to_string());
                let assigned = next_input_idx;
                next_input_idx += 1;
                assigned
            })
    } else {
        None
    };

    // Edited chapters input via ffmetadata.
    let meta_input_idx = ffmetadata_path.map(|meta_path| {
        args.push("-f".to_string());
        args.push("ffmetadata".to_string());
        args.push("-i".to_string());
        args.push(meta_path.to_string_lossy().to_string());
        let assigned = next_input_idx;
        next_input_idx += 1;
        assigned
    });

    // Preserve global metadata from input 0 explicitly (especially crucial when
    // ffmetadata is used for chapters).
    args.push("-map_metadata".to_string());
    args.push("0".to_string());
    if let Some(meta_idx) = meta_input_idx {
        args.push("-map_chapters".to_string());
        args.push(meta_idx.to_string());
    } else {
        args.push("-map_chapters".to_string());
        args.push("0".to_string());
    }

    // Map enabled tracks with explicit type-qualified stream indices.
    let mut v_idx: usize = 0;
    let mut a_idx: usize = 0;
    let mut s_idx: usize = 0;

    // Precompute text subtitle filter chain for burn-in mode.
    let text_burn_filters: Vec<String> = burn_in_text_tracks
        .iter()
        .map(|t| {
            let resolved = resolved_sub_paths
                .get(&t.id)
                .map(|p| p.to_string_lossy().to_string())
                .unwrap_or_else(|| t.source_path.clone());
            let escaped = escape_ffmpeg_filter_path(&resolved);
            if let Some(style) = &t.burn_in_style {
                format!(
                    "subtitles=filename='{escaped}':charenc=UTF-8:force_style='{}'",
                    format_ass_force_style(style)
                )
            } else {
                format!("subtitles=filename='{escaped}':charenc=UTF-8")
            }
        })
        .collect();

    // Collect (input_idx, stream_idx) for bitmap overlay burn-in tracks.
    let bitmap_burn_inputs: Vec<(usize, usize)> = job
        .tracks
        .iter()
        .zip(track_input_indices.iter())
        .filter(|(t, _)| {
            t.enabled
                && t.track_type == TrackType::Subtitle
                && t.subtitle_mode == Some(SubtitleMode::BurnIn)
                && is_bitmap_subtitle(t)
        })
        .map(|(t, &in_idx)| (in_idx, t.source_stream_index))
        .collect();

    for (track, &in_idx) in job.tracks.iter().zip(track_input_indices.iter()) {
        if !track.enabled {
            continue;
        }
        // Burned-in subtitles are painted into the video frames — never double-map as soft streams.
        if track.track_type == TrackType::Subtitle && track.subtitle_mode == Some(SubtitleMode::BurnIn)
        {
            continue;
        }
        let map_spec = format!("{in_idx}:{}", track.source_stream_index);

        match track.track_type {
            TrackType::Video => {
                if has_burn_in && v_idx == 0 {
                    if bitmap_burn_inputs.is_empty() {
                        args.push("-map".to_string());
                        args.push(map_spec);
                        args.push("-vf".to_string());
                        args.push(text_burn_filters.join(","));
                    } else {
                        let mut fc_parts: Vec<String> = Vec::new();
                        let mut cur_label = format!("[{in_idx}:{}]", track.source_stream_index);
                        for (b_i, (b_in, b_sidx)) in bitmap_burn_inputs.iter().enumerate() {
                            let is_last_op =
                                b_i + 1 == bitmap_burn_inputs.len() && text_burn_filters.is_empty();
                            let out_label = if is_last_op {
                                "[vout]".to_string()
                            } else {
                                format!("[vov{b_i}]")
                            };
                            fc_parts.push(format!("{cur_label}[{b_in}:{b_sidx}]overlay{out_label}"));
                            cur_label = out_label;
                        }
                        if !text_burn_filters.is_empty() {
                            fc_parts.push(format!(
                                "{cur_label}{}[vout]",
                                text_burn_filters.join(",")
                            ));
                        }
                        args.push("-filter_complex".to_string());
                        args.push(fc_parts.join(";"));
                        args.push("-map".to_string());
                        args.push("[vout]".to_string());
                    }
                    args.push(format!("-c:v:{v_idx}"));
                    args.push("libx264".to_string());
                    args.push(format!("-crf:v:{v_idx}"));
                    args.push("18".to_string());
                    args.push(format!("-preset:v:{v_idx}"));
                    args.push("veryfast".to_string());
                    args.push(format!("-pix_fmt:v:{v_idx}"));
                    args.push("yuv420p".to_string());
                } else {
                    args.push("-map".to_string());
                    args.push(map_spec);
                    args.push(format!("-c:v:{v_idx}"));
                    args.push("copy".to_string());
                    if is_mp4
                        && matches!(
                            track.codec_name.to_ascii_lowercase().as_str(),
                            "hevc" | "h265"
                        )
                    {
                        args.push(format!("-tag:v:{v_idx}"));
                        args.push("hvc1".to_string());
                    }
                }
                args.push(format!("-disposition:v:{v_idx}"));
                args.push(build_disposition_value(track));
                if let Some(lang) = track.language.as_deref().filter(|s| !s.trim().is_empty()) {
                    args.push(format!("-metadata:s:v:{v_idx}"));
                    args.push(format!("language={}", lang.trim()));
                }
                if let Some(title) = track.title.as_deref().filter(|s| !s.trim().is_empty()) {
                    args.push(format!("-metadata:s:v:{v_idx}"));
                    args.push(format!("title={}", title.trim()));
                }
                v_idx += 1;
            }
            TrackType::Audio => {
                let action = track.audio_action.clone().unwrap_or(AudioAction::Copy);
                match action {
                    AudioAction::Copy => {
                        args.push("-map".to_string());
                        args.push(map_spec);
                        args.push(format!("-c:a:{a_idx}"));
                        args.push("copy".to_string());
                        args.push(format!("-disposition:a:{a_idx}"));
                        args.push(build_disposition_value(track));
                        if let Some(lang) =
                            track.language.as_deref().filter(|s| !s.trim().is_empty())
                        {
                            args.push(format!("-metadata:s:a:{a_idx}"));
                            args.push(format!("language={}", lang.trim()));
                        }
                        if let Some(title) =
                            track.title.as_deref().filter(|s| !s.trim().is_empty())
                        {
                            args.push(format!("-metadata:s:a:{a_idx}"));
                            args.push(format!("title={}", title.trim()));
                        }
                        a_idx += 1;
                    }
                    AudioAction::ConvertAac { bitrate_kbps } => {
                        let kbps = bitrate_kbps.unwrap_or(192);
                        args.push("-map".to_string());
                        args.push(map_spec);
                        args.push(format!("-c:a:{a_idx}"));
                        args.push("aac".to_string());
                        args.push(format!("-b:a:{a_idx}"));
                        args.push(format!("{kbps}k"));
                        args.push(format!("-disposition:a:{a_idx}"));
                        args.push(build_disposition_value(track));
                        if let Some(lang) =
                            track.language.as_deref().filter(|s| !s.trim().is_empty())
                        {
                            args.push(format!("-metadata:s:a:{a_idx}"));
                            args.push(format!("language={}", lang.trim()));
                        }
                        if let Some(title) =
                            track.title.as_deref().filter(|s| !s.trim().is_empty())
                        {
                            args.push(format!("-metadata:s:a:{a_idx}"));
                            args.push(format!("title={}", title.trim()));
                        }
                        a_idx += 1;
                    }
                    AudioAction::PassthruPlusAacFallback { bitrate_kbps } => {
                        let kbps = bitrate_kbps.unwrap_or(192);
                        // First stream: original lossless passthru
                        args.push("-map".to_string());
                        args.push(map_spec.clone());
                        args.push(format!("-c:a:{a_idx}"));
                        args.push("copy".to_string());
                        args.push(format!("-disposition:a:{a_idx}"));
                        args.push(build_disposition_value(track));
                        if let Some(lang) =
                            track.language.as_deref().filter(|s| !s.trim().is_empty())
                        {
                            args.push(format!("-metadata:s:a:{a_idx}"));
                            args.push(format!("language={}", lang.trim()));
                        }
                        if let Some(title) =
                            track.title.as_deref().filter(|s| !s.trim().is_empty())
                        {
                            args.push(format!("-metadata:s:a:{a_idx}"));
                            args.push(format!("title={}", title.trim()));
                        }
                        a_idx += 1;

                        // Second stream: AAC fallback track
                        args.push("-map".to_string());
                        args.push(map_spec);
                        args.push(format!("-c:a:{a_idx}"));
                        args.push("aac".to_string());
                        args.push(format!("-b:a:{a_idx}"));
                        args.push(format!("{kbps}k"));
                        if track.channels.unwrap_or(2) > 2 {
                            args.push(format!("-ac:a:{a_idx}"));
                            args.push("2".to_string());
                        }
                        args.push(format!("-disposition:a:{a_idx}"));
                        args.push("0".to_string());
                        if let Some(lang) =
                            track.language.as_deref().filter(|s| !s.trim().is_empty())
                        {
                            args.push(format!("-metadata:s:a:{a_idx}"));
                            args.push(format!("language={}", lang.trim()));
                        }
                        let fb_title = match track.title.as_deref().filter(|s| !s.trim().is_empty())
                        {
                            Some(t) => format!("{t} (AAC Fallback)"),
                            None => "AAC Fallback".to_string(),
                        };
                        args.push(format!("-metadata:s:a:{a_idx}"));
                        args.push(format!("title={fb_title}"));
                        a_idx += 1;
                    }
                }
            }
            TrackType::Subtitle => {
                args.push("-map".to_string());
                args.push(map_spec);
                let target_codec = if is_mp4
                    && !track.codec_name.eq_ignore_ascii_case("mov_text")
                    && is_text_subtitle(&track.codec_name, Path::new(&track.source_path))
                {
                    "mov_text"
                } else {
                    "copy"
                };
                args.push(format!("-c:s:{s_idx}"));
                args.push(target_codec.to_string());
                args.push(format!("-disposition:s:{s_idx}"));
                args.push(build_disposition_value(track));
                if let Some(lang) = track.language.as_deref().filter(|s| !s.trim().is_empty()) {
                    args.push(format!("-metadata:s:s:{s_idx}"));
                    args.push(format!("language={}", lang.trim()));
                }
                if let Some(title) = track.title.as_deref().filter(|s| !s.trim().is_empty()) {
                    args.push(format!("-metadata:s:s:{s_idx}"));
                    args.push(format!("title={}", title.trim()));
                    if is_mp4 {
                        args.push(format!("-metadata:s:s:{s_idx}"));
                        args.push(format!("handler_name={}", title.trim()));
                    }
                }
                s_idx += 1;
            }
            _ => {
                args.push("-map".to_string());
                args.push(map_spec);
                args.push("-c".to_string());
                args.push("copy".to_string());
            }
        }
    }

    // Cover artwork attachment
    if let Some(art_in) = mp4_artwork_input_idx {
        args.push("-map".to_string());
        args.push(format!("{art_in}:0"));
        args.push(format!("-c:v:{v_idx}"));
        args.push("copy".to_string());
        args.push(format!("-disposition:v:{v_idx}"));
        args.push("attached_pic".to_string());
    } else if !is_mp4 {
        if let Some(art_path) = job.artwork_path.as_deref().filter(|p| !p.trim().is_empty()) {
            let (mime, fname) = artwork_mime_and_name(Path::new(art_path));
            args.push("-attach".to_string());
            args.push(art_path.to_string());
            args.push("-metadata:s:t:0".to_string());
            args.push(format!("mimetype={mime}"));
            args.push("-metadata:s:t:0".to_string());
            args.push(format!("filename={fname}"));
        }
    }

    // Global metadata overrides
    if let Some(meta) = &job.metadata {
        let mut push_meta = |key: &str, val: Option<&str>| {
            if let Some(v) = val.filter(|s| !s.trim().is_empty()) {
                args.push("-metadata".to_string());
                args.push(format!("{key}={}", v.trim()));
            }
        };
        push_meta("title", meta.title.as_deref());
        push_meta("show", meta.show.as_deref());
        push_meta("date", meta.year.as_deref());
        push_meta("genre", meta.genre.as_deref());
        push_meta("comment", meta.comment.as_deref());
        drop(push_meta);
        if let Some(s) = meta.season_number {
            args.push("-metadata".to_string());
            args.push(format!("season_number={s}"));
        }
        if let Some(e) = meta.episode_number {
            args.push("-metadata".to_string());
            args.push(format!("episode_sort={e}"));
        }
    }

    // Container flags
    if is_mp4 {
        args.push("-movie_timescale".to_string());
        args.push("1000".to_string());
        if job.faststart {
            args.push("-movflags".to_string());
            args.push("+faststart".to_string());
        }
    }
    args.push("-f".to_string());
    args.push(job.output_container.ffmpeg_format().to_string());
    args.push(output_target_path.to_string_lossy().to_string());

    Ok(args)
}

/// Format an argv list for display/copying in the Preview FFmpeg Command drawer.
pub fn format_display_command(argv: &[String]) -> String {
    let mut parts = Vec::with_capacity(argv.len() + 1);
    parts.push("ffmpeg".to_string());
    for arg in argv {
        if arg.contains(' ') || arg.contains('\t') || arg.contains('"') {
            let escaped = arg.replace('"', "\\\"");
            parts.push(format!("\"{escaped}\""));
        } else {
            parts.push(arg.clone());
        }
    }
    parts.join(" ")
}

/// Produce a dry-run mux plan preview for the UI footer, badges, and command drawer.
pub fn preview_mux_plan(job: &MuxJobSpec) -> MuxPlanPreview {
    let (track_plans, issues) = evaluate_job_compatibility(job);
    let has_blocking_errors = issues.iter().any(|i| i.severity == CompatSeverity::Error);

    let ffmeta_placeholder = job
        .chapters
        .as_ref()
        .filter(|c| !c.is_empty())
        .map(|_| PathBuf::from("<chapters.ffmetadata>"));

    let argv = build_ffmpeg_args(
        job,
        &HashMap::new(),
        ffmeta_placeholder.as_deref(),
        Path::new(&job.output_path),
    )
    .unwrap_or_default();

    let display_command = format_display_command(&argv);

    let mut summary_pills = Vec::new();
    let convert_subs = track_plans
        .iter()
        .filter(|p| p.badge == TrackPlanBadge::Convert && p.detail.contains("mov_text"))
        .count();
    let convert_audio = track_plans
        .iter()
        .filter(|p| p.badge == TrackPlanBadge::Convert && p.detail.contains("AAC"))
        .count();
    let incompat = track_plans
        .iter()
        .filter(|p| p.badge == TrackPlanBadge::Incompatible)
        .count();

    let has_burn_in = job.tracks.iter().any(|t| {
        t.enabled
            && t.track_type == TrackType::Subtitle
            && t.subtitle_mode == Some(SubtitleMode::BurnIn)
    });

    if incompat > 0 {
        summary_pills.push(format!("{incompat} incompatible"));
    } else if has_burn_in {
        summary_pills.push("Burn-In (H.264 re-encode)".to_string());
        if convert_audio > 0 {
            summary_pills.push(format!("{convert_audio} audio → AAC"));
        }
    } else if convert_audio == 0 {
        summary_pills.push("Lossless Copy".to_string());
    } else {
        summary_pills.push(format!("{convert_audio} audio → AAC"));
    }

    if convert_subs > 0 {
        let noun = if convert_subs == 1 {
            "subtitle"
        } else {
            "subtitles"
        };
        summary_pills.push(format!("{convert_subs} {noun} → mov_text"));
    }

    if job.output_container.is_mp4_family() && job.faststart {
        summary_pills.push("faststart".to_string());
    }

    MuxPlanPreview {
        argv,
        display_command,
        summary_pills,
        track_plans,
        issues,
        has_blocking_errors,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::muxer_core::models::{Chapter, ContainerFormat, MediaMetadata};

    fn mk_track(
        id: &str,
        src: &str,
        sidx: usize,
        tt: TrackType,
        codec: &str,
        lang: Option<&str>,
    ) -> TrackSpec {
        TrackSpec {
            id: id.to_string(),
            enabled: true,
            is_original: true,
            source_path: src.to_string(),
            source_stream_index: sidx,
            track_type: tt,
            codec_name: codec.to_string(),
            title: None,
            language: lang.map(|s| s.to_string()),
            is_default: false,
            is_forced: false,
            is_hearing_impaired: false,
            delay_ms: 0,
            audio_action: None,
            subtitle_mode: None,
            burn_in_style: None,
            width: None,
            height: None,
            channels: Some(6),
            channel_layout: None,
            bit_rate: None,
            sample_rate: None,
            fps: None,
        }
    }

    #[test]
    fn mp4_builder_uses_mov_text_faststart_chapters_and_preserves_metadata() {
        let mut sub = mk_track("s1", "movie.tur.srt", 0, TrackType::Subtitle, "subrip", Some("tur"));
        sub.title = Some("Türkçe".to_string());
        sub.is_default = true;

        let mut aud = mk_track("a1", "movie.mkv", 1, TrackType::Audio, "dts", Some("eng"));
        aud.audio_action = Some(AudioAction::PassthruPlusAacFallback {
            bitrate_kbps: Some(160),
        });

        let job = MuxJobSpec {
            id: "job1".to_string(),
            primary_input: "movie.mkv".to_string(),
            output_path: "out.mp4".to_string(),
            output_container: ContainerFormat::Mp4,
            replace_original: false,
            faststart: true,
            auto_utf8_subtitles: true,
            total_duration_ms: 120_000,
            tracks: vec![
                mk_track("v1", "movie.mkv", 0, TrackType::Video, "h264", Some("und")),
                aud,
                sub,
            ],
            chapters: Some(vec![Chapter {
                id: "c1".to_string(),
                title: "Intro".to_string(),
                start_ms: 0,
                end_ms: Some(5_000),
            }]),
            metadata: Some(MediaMetadata {
                title: Some("Sample Movie".to_string()),
                ..Default::default()
            }),
            artwork_path: Some("cover.jpg".to_string()),
        };

        let args = build_ffmpeg_args(
            &job,
            &HashMap::new(),
            Some(Path::new("chapters.ffmetadata")),
            Path::new("out.mp4"),
        )
        .unwrap();

        assert!(args.windows(2).any(|w| w == ["-c:s:0", "mov_text"]));
        assert!(args.windows(2).any(|w| w == ["-movie_timescale", "1000"]));
        assert!(args.windows(2).any(|w| w == ["-movflags", "+faststart"]));
        assert!(args.windows(2).any(|w| w == ["-map_metadata", "0"]));
        // Input 0: movie.mkv, 1: movie.tur.srt, 2: cover.jpg, 3: chapters.ffmetadata
        assert!(args.windows(2).any(|w| w == ["-map_chapters", "3"]));
        assert!(args.windows(2).any(|w| w == ["-c:a:0", "copy"]));
        assert!(args.windows(2).any(|w| w == ["-c:a:1", "aac"]));
        assert!(args.windows(2).any(|w| w == ["-b:a:1", "160k"]));
        assert!(args.windows(2).any(|w| w == ["-ac:a:1", "2"]));
        assert!(args.windows(2).any(|w| w == ["-disposition:v:1", "attached_pic"]));
        assert!(args.windows(2).any(|w| w == ["-disposition:s:0", "default"]));
        assert!(args.windows(2).any(|w| w == ["-disposition:v:0", "0"]));
        assert!(args.windows(2).any(|w| w == ["-metadata:s:s:0", "handler_name=Türkçe"]));
    }

    #[test]
    fn per_track_delay_isolates_itsoffset_input() {
        let vid = mk_track("v1", "movie.mkv", 0, TrackType::Video, "h264", Some("und"));
        let mut aud = mk_track("a1", "movie.mkv", 1, TrackType::Audio, "aac", Some("eng"));
        aud.delay_ms = 250;
        let sub = mk_track("s1", "movie.mkv", 2, TrackType::Subtitle, "subrip", Some("tur"));

        let job = MuxJobSpec {
            id: "delay".to_string(),
            primary_input: "movie.mkv".to_string(),
            output_path: "out.mkv".to_string(),
            output_container: ContainerFormat::Mkv,
            replace_original: false,
            faststart: false,
            auto_utf8_subtitles: true,
            total_duration_ms: 10_000,
            tracks: vec![vid, aud, sub],
            chapters: None,
            metadata: None,
            artwork_path: None,
        };

        let args = build_ffmpeg_args(&job, &HashMap::new(), None, Path::new("out.mkv")).unwrap();

        // Video and subtitle map from input 0; delayed audio maps from input 1 with +0.250 offset.
        assert!(args.windows(4).any(|w| w == ["-itsoffset", "0.250", "-i", "movie.mkv"]));
        assert!(args.windows(2).any(|w| w == ["-map", "0:0"]));
        assert!(args.windows(2).any(|w| w == ["-map", "1:1"]));
        assert!(args.windows(2).any(|w| w == ["-map", "0:2"]));
        assert!(args.windows(2).any(|w| w == ["-c:s:0", "copy"]));
        assert!(!args.iter().any(|a| a == "+faststart"));
    }

    #[test]
    fn mkv_attaches_artwork_with_mime() {
        let job = MuxJobSpec {
            id: "art".to_string(),
            primary_input: "movie.mkv".to_string(),
            output_path: "out.mkv".to_string(),
            output_container: ContainerFormat::Mkv,
            replace_original: false,
            faststart: false,
            auto_utf8_subtitles: true,
            total_duration_ms: 5_000,
            tracks: vec![mk_track("v1", "movie.mkv", 0, TrackType::Video, "hevc", None)],
            chapters: None,
            metadata: None,
            artwork_path: Some("poster.png".to_string()),
        };
        let args = build_ffmpeg_args(&job, &HashMap::new(), None, Path::new("out.mkv")).unwrap();
        assert!(args.windows(2).any(|w| w == ["-attach", "poster.png"]));
        assert!(args.windows(2).any(|w| w == ["-metadata:s:t:0", "mimetype=image/png"]));
        assert!(!args.iter().any(|a| a == "-movie_timescale"));
    }

    #[test]
    fn mp4_builder_tags_hevc_as_hvc1() {
        let job = MuxJobSpec {
            id: "hevc".to_string(),
            primary_input: "movie.mkv".to_string(),
            output_path: "out.mp4".to_string(),
            output_container: ContainerFormat::Mp4,
            replace_original: false,
            faststart: true,
            auto_utf8_subtitles: true,
            total_duration_ms: 5_000,
            tracks: vec![mk_track("v1", "movie.mkv", 0, TrackType::Video, "hevc", None)],
            chapters: None,
            metadata: None,
            artwork_path: None,
        };
        let args = build_ffmpeg_args(&job, &HashMap::new(), None, Path::new("out.mp4")).unwrap();
        assert!(args.windows(2).any(|w| w == ["-tag:v:0", "hvc1"]));
        assert!(args.windows(2).any(|w| w == ["-movie_timescale", "1000"]));
    }

    #[test]
    fn burn_in_subtitle_reencodes_h264_without_soft_stream() {
        let vid = mk_track("v1", "movie.mkv", 0, TrackType::Video, "hevc", Some("und"));
        let aud = mk_track("a1", "movie.mkv", 1, TrackType::Audio, "aac", Some("eng"));
        let mut sub = mk_track("s1", "C:\\Subs\\movie.tur.srt", 0, TrackType::Subtitle, "subrip", Some("tur"));
        sub.subtitle_mode = Some(SubtitleMode::BurnIn);

        let job = MuxJobSpec {
            id: "burn".to_string(),
            primary_input: "movie.mkv".to_string(),
            output_path: "out.mp4".to_string(),
            output_container: ContainerFormat::Mp4,
            replace_original: false,
            faststart: true,
            auto_utf8_subtitles: true,
            total_duration_ms: 10_000,
            tracks: vec![vid, aud, sub],
            chapters: None,
            metadata: None,
            artwork_path: None,
        };

        let args = build_ffmpeg_args(&job, &HashMap::new(), None, Path::new("out.mp4")).unwrap();
        assert!(args.windows(2).any(|w| w == ["-c:v:0", "libx264"]));
        assert!(args.windows(2).any(|w| w == ["-c:a:0", "copy"]));
        assert!(!args.iter().any(|a| a == "-tag:v:0" || a == "hvc1"));
        assert!(!args.iter().any(|a| a == "mov_text" || a.starts_with("-c:s:")));
        assert!(args
            .windows(2)
            .any(|w| w[0] == "-vf" && w[1].contains("subtitles=filename='C\\:/Subs/movie.tur.srt':charenc=UTF-8")));
    }

    #[test]
    fn ass_color_and_force_style_formatting() {
        assert_eq!(hex_to_ass_color("#FFE066", 0), "&H0066E0FF");
        assert_eq!(hex_to_ass_color("#000000", 0x40), "&H40000000");

        let outline_style = BurnInStyle {
            font_name: "Segoe UI".to_string(),
            font_size: 28,
            primary_color: "#FFE066".to_string(),
            outline_color: "#000000".to_string(),
            outline_width: 3,
            shadow_depth: 1,
            opaque_box: false,
            box_opacity: 75,
            bold: true,
            italic: false,
            alignment: 2,
            margin_v: 32,
        };
        let s1 = format_ass_force_style(&outline_style);
        assert!(s1.contains("FontName=Segoe UI,FontSize=28"));
        assert!(s1.contains("PrimaryColour=&H0066E0FF"));
        assert!(s1.contains("Bold=-1,Italic=0,BorderStyle=1,Outline=3,Shadow=1,Alignment=2,MarginV=32"));

        let box_style = BurnInStyle {
            opaque_box: true,
            box_opacity: 80,
            outline_width: 2,
            ..outline_style.clone()
        };
        let s2 = format_ass_force_style(&box_style);
        assert!(s2.contains("BorderStyle=3"));
        assert!(s2.contains("Outline=3,Shadow=0"));

        let vid = mk_track("v1", "movie.mkv", 0, TrackType::Video, "hevc", Some("und"));
        let mut sub = mk_track("s1", "movie.tur.srt", 0, TrackType::Subtitle, "subrip", Some("tur"));
        sub.subtitle_mode = Some(SubtitleMode::BurnIn);
        sub.burn_in_style = Some(outline_style);
        let job = MuxJobSpec {
            id: "styled".to_string(),
            primary_input: "movie.mkv".to_string(),
            output_path: "out.mp4".to_string(),
            output_container: ContainerFormat::Mp4,
            replace_original: false,
            faststart: true,
            auto_utf8_subtitles: true,
            total_duration_ms: 5_000,
            tracks: vec![vid, sub],
            chapters: None,
            metadata: None,
            artwork_path: None,
        };
        let args = build_ffmpeg_args(&job, &HashMap::new(), None, Path::new("out.mp4")).unwrap();
        assert!(args
            .windows(2)
            .any(|w| w[0] == "-vf" && w[1].contains("force_style='FontName=Segoe UI")));
    }
}
