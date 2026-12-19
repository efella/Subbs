use crate::muxer_core::models::{
    AudioAction, CompatIssue, CompatSeverity, MuxJobSpec, SubtitleMode, TrackPlanBadge,
    TrackPlanSummary, TrackSpec, TrackType,
};
use std::path::Path;

pub fn is_bitmap_subtitle_codec(codec: &str) -> bool {
    matches!(
        codec.to_ascii_lowercase().as_str(),
        "hdmv_pgs_subtitle"
            | "pgssub"
            | "dvd_subtitle"
            | "dvdsub"
            | "dvb_subtitle"
            | "dvbsub"
            | "xsub"
            | "vobsub"
    )
}

pub fn is_bitmap_subtitle_path(path: &Path) -> bool {
    matches!(
        path.extension()
            .and_then(|e| e.to_str())
            .map(|s| s.to_ascii_lowercase())
            .as_deref(),
        Some("sup") | Some("sub") | Some("idx")
    )
}

pub fn is_bitmap_subtitle(track: &TrackSpec) -> bool {
    track.track_type == TrackType::Subtitle
        && (is_bitmap_subtitle_codec(&track.codec_name)
            || is_bitmap_subtitle_path(Path::new(&track.source_path)))
}

pub fn is_text_subtitle(codec: &str, path: &Path) -> bool {
    let codec_match = matches!(
        codec.to_ascii_lowercase().as_str(),
        "subrip" | "srt" | "ass" | "ssa" | "webvtt" | "vtt" | "mov_text" | "text" | "utf8"
    );
    if codec_match {
        return true;
    }
    matches!(
        path.extension()
            .and_then(|e| e.to_str())
            .map(|s| s.to_ascii_lowercase())
            .as_deref(),
        Some("srt") | Some("ass") | Some("ssa") | Some("vtt")
    )
}

pub fn is_mp4_incompatible_audio(codec: &str) -> bool {
    let c = codec.to_ascii_lowercase();
    matches!(c.as_str(), "dts" | "dca" | "truehd" | "mlp" | "vorbis" | "flac")
        || c.starts_with("pcm_")
}

pub fn is_mp4_strictly_unmuxable_audio(codec: &str) -> bool {
    let c = codec.to_ascii_lowercase();
    matches!(c.as_str(), "truehd" | "mlp" | "vorbis") || c.starts_with("pcm_")
}

/// Evaluate container compatibility for every track in a mux job.
pub fn evaluate_job_compatibility(job: &MuxJobSpec) -> (Vec<TrackPlanSummary>, Vec<CompatIssue>) {
    let is_mp4 = job.output_container.is_mp4_family();
    let has_burn_in = job.tracks.iter().any(|t| {
        t.enabled
            && t.track_type == TrackType::Subtitle
            && t.subtitle_mode == Some(SubtitleMode::BurnIn)
    });
    let has_enabled_video = job
        .tracks
        .iter()
        .any(|t| t.enabled && t.track_type == TrackType::Video);
    let mut plans = Vec::with_capacity(job.tracks.len());
    let mut issues = Vec::new();

    for track in &job.tracks {
        if !track.enabled {
            plans.push(TrackPlanSummary {
                track_id: track.id.clone(),
                badge: TrackPlanBadge::Excluded,
                detail: "Excluded".to_string(),
            });
            continue;
        }

        match track.track_type {
            TrackType::Video => {
                if has_burn_in {
                    plans.push(TrackPlanSummary {
                        track_id: track.id.clone(),
                        badge: TrackPlanBadge::Convert,
                        detail: "Re-encode H.264 (Burn-In)".to_string(),
                    });
                } else {
                    plans.push(TrackPlanSummary {
                        track_id: track.id.clone(),
                        badge: TrackPlanBadge::Copy,
                        detail: "Lossless Copy".to_string(),
                    });
                }
            }
            TrackType::Audio => {
                let action = track.audio_action.clone().unwrap_or(AudioAction::Copy);
                match action {
                    AudioAction::Copy => {
                        if is_mp4 && is_mp4_incompatible_audio(&track.codec_name) {
                            if is_mp4_strictly_unmuxable_audio(&track.codec_name) {
                                plans.push(TrackPlanSummary {
                                    track_id: track.id.clone(),
                                    badge: TrackPlanBadge::Incompatible,
                                    detail: format!("{} incompatible with MP4", track.codec_name),
                                });
                                issues.push(CompatIssue {
                                    track_id: Some(track.id.clone()),
                                    severity: CompatSeverity::Error,
                                    code: "INCOMPATIBLE_AUDIO_IN_MP4".to_string(),
                                    message: format!(
                                        "Audio codec '{}' cannot be stream-copied into .{}",
                                        track.codec_name,
                                        job.output_container.extension()
                                    ),
                                    suggestion: "Choose 'Convert to AAC' for this track or switch output container to .mkv."
                                        .to_string(),
                                });
                            } else {
                                plans.push(TrackPlanSummary {
                                    track_id: track.id.clone(),
                                    badge: TrackPlanBadge::Convert,
                                    detail: format!("{} (MP4 warning)", track.codec_name),
                                });
                                issues.push(CompatIssue {
                                    track_id: Some(track.id.clone()),
                                    severity: CompatSeverity::Warning,
                                    code: "INCOMPATIBLE_AUDIO_IN_MP4".to_string(),
                                    message: format!(
                                        "Audio codec '{}' has poor MP4 player compatibility.",
                                        track.codec_name
                                    ),
                                    suggestion: "Consider 'Convert to AAC', 'Passthru + AAC fallback', or switching to .mkv."
                                        .to_string(),
                                });
                            }
                        } else {
                            plans.push(TrackPlanSummary {
                                track_id: track.id.clone(),
                                badge: TrackPlanBadge::Copy,
                                detail: "Lossless Copy".to_string(),
                            });
                        }
                    }
                    AudioAction::ConvertAac { bitrate_kbps } => {
                        let kbps = bitrate_kbps.unwrap_or(192);
                        plans.push(TrackPlanSummary {
                            track_id: track.id.clone(),
                            badge: TrackPlanBadge::Convert,
                            detail: format!("{} → AAC {}k", track.codec_name, kbps),
                        });
                    }
                    AudioAction::PassthruPlusAacFallback { bitrate_kbps } => {
                        if is_mp4 && is_mp4_strictly_unmuxable_audio(&track.codec_name) {
                            plans.push(TrackPlanSummary {
                                track_id: track.id.clone(),
                                badge: TrackPlanBadge::Incompatible,
                                detail: format!(
                                    "{} passthru unsupported in MP4",
                                    track.codec_name
                                ),
                            });
                            issues.push(CompatIssue {
                                track_id: Some(track.id.clone()),
                                severity: CompatSeverity::Error,
                                code: "PASSTHRU_UNSUPPORTED_IN_MP4".to_string(),
                                message: format!(
                                    "Audio codec '{}' cannot be passed through into .{} even with an AAC fallback.",
                                    track.codec_name,
                                    job.output_container.extension()
                                ),
                                suggestion: "Use 'Convert to AAC' or switch output container to .mkv."
                                    .to_string(),
                            });
                        } else {
                            let kbps = bitrate_kbps.unwrap_or(192);
                            plans.push(TrackPlanSummary {
                                track_id: track.id.clone(),
                                badge: TrackPlanBadge::Convert,
                                detail: format!("Passthru + AAC {}k fallback", kbps),
                            });
                        }
                    }
                }
            }
            TrackType::Subtitle => {
                if track.subtitle_mode == Some(SubtitleMode::BurnIn) {
                    if !has_enabled_video {
                        plans.push(TrackPlanSummary {
                            track_id: track.id.clone(),
                            badge: TrackPlanBadge::Incompatible,
                            detail: "No video track for Burn-In".to_string(),
                        });
                        issues.push(CompatIssue {
                            track_id: Some(track.id.clone()),
                            severity: CompatSeverity::Error,
                            code: "NO_VIDEO_FOR_BURN_IN".to_string(),
                            message: "Cannot burn in subtitles without an enabled video track."
                                .to_string(),
                            suggestion:
                                "Enable a video track or switch this subtitle to CC Menu / Soft."
                                    .to_string(),
                        });
                    } else if is_bitmap_subtitle(track) {
                        plans.push(TrackPlanSummary {
                            track_id: track.id.clone(),
                            badge: TrackPlanBadge::Convert,
                            detail: "Burn-In (Overlay)".to_string(),
                        });
                    } else {
                        plans.push(TrackPlanSummary {
                            track_id: track.id.clone(),
                            badge: TrackPlanBadge::Convert,
                            detail: "Burn-In (Hardcode)".to_string(),
                        });
                    }
                    if track.delay_ms != 0 {
                        issues.push(CompatIssue {
                            track_id: Some(track.id.clone()),
                            severity: CompatSeverity::Warning,
                            code: "BURN_IN_DELAY_NOTE".to_string(),
                            message: "Delay offset is not applied to burned-in subtitles."
                                .to_string(),
                            suggestion:
                                "Set delay to 0ms or switch to CC Menu / Soft to shift timing."
                                    .to_string(),
                        });
                    }
                } else if is_mp4 {
                    if is_bitmap_subtitle(track) {
                        plans.push(TrackPlanSummary {
                            track_id: track.id.clone(),
                            badge: TrackPlanBadge::Incompatible,
                            detail: "Bitmap sub incompatible with MP4".to_string(),
                        });
                        issues.push(CompatIssue {
                            track_id: Some(track.id.clone()),
                            severity: CompatSeverity::Error,
                            code: "BITMAP_SUB_IN_MP4".to_string(),
                            message: format!(
                                "Image-based subtitle '{}' cannot be converted to mov_text in .{}.",
                                track.codec_name,
                                job.output_container.extension()
                            ),
                            suggestion: "Exclude this subtitle track or switch output container to .mkv."
                                .to_string(),
                        });
                    } else if track.codec_name.eq_ignore_ascii_case("mov_text") {
                        plans.push(TrackPlanSummary {
                            track_id: track.id.clone(),
                            badge: TrackPlanBadge::Copy,
                            detail: "Lossless Copy (mov_text)".to_string(),
                        });
                    } else if is_text_subtitle(&track.codec_name, Path::new(&track.source_path)) {
                        plans.push(TrackPlanSummary {
                            track_id: track.id.clone(),
                            badge: TrackPlanBadge::Convert,
                            detail: format!("{} → mov_text", track.codec_name),
                        });
                    } else {
                        plans.push(TrackPlanSummary {
                            track_id: track.id.clone(),
                            badge: TrackPlanBadge::Incompatible,
                            detail: format!("{} unsupported in MP4", track.codec_name),
                        });
                        issues.push(CompatIssue {
                            track_id: Some(track.id.clone()),
                            severity: CompatSeverity::Error,
                            code: "UNSUPPORTED_SUB_IN_MP4".to_string(),
                            message: format!(
                                "Subtitle codec '{}' is not supported in .{}.",
                                track.codec_name,
                                job.output_container.extension()
                            ),
                            suggestion: "Exclude this track or switch output container to .mkv."
                                .to_string(),
                        });
                    }
                } else {
                    plans.push(TrackPlanSummary {
                        track_id: track.id.clone(),
                        badge: TrackPlanBadge::Copy,
                        detail: "Lossless Copy".to_string(),
                    });
                }
            }
            _ => {
                plans.push(TrackPlanSummary {
                    track_id: track.id.clone(),
                    badge: TrackPlanBadge::Copy,
                    detail: "Copy".to_string(),
                });
            }
        }
    }

    if is_mp4 {
        let has_mov_text_sub = job.tracks.iter().any(|t| {
            t.enabled
                && t.track_type == TrackType::Subtitle
                && t.subtitle_mode != Some(SubtitleMode::BurnIn)
                && !is_bitmap_subtitle(t)
                && (t.codec_name.eq_ignore_ascii_case("mov_text")
                    || is_text_subtitle(&t.codec_name, Path::new(&t.source_path)))
        });
        if has_mov_text_sub {
            issues.push(CompatIssue {
                track_id: None,
                severity: CompatSeverity::Info,
                code: "MP4_MOV_TEXT_WINDOWS_NOTE".to_string(),
                message: "Windows Media Player / Movies & TV do not display MP4 mov_text subtitles (VLC, mpv, QuickTime, and Apple TV do).".to_string(),
                suggestion: "Switch output container to .mkv for Windows Media Player CC subtitles, or choose 'Burn-In / Hardcode' on the subtitle track.".to_string(),
            });
        }
    }

    (plans, issues)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::muxer_core::models::ContainerFormat;

    fn sample_track(id: &str, track_type: TrackType, codec: &str, path: &str) -> TrackSpec {
        TrackSpec {
            id: id.to_string(),
            enabled: true,
            is_original: true,
            source_path: path.to_string(),
            source_stream_index: 0,
            track_type,
            codec_name: codec.to_string(),
            title: None,
            language: Some("eng".to_string()),
            is_default: false,
            is_forced: false,
            is_hearing_impaired: false,
            delay_ms: 0,
            audio_action: None,
            subtitle_mode: None,
            burn_in_style: None,
            width: None,
            height: None,
            channels: Some(2),
            channel_layout: None,
            bit_rate: None,
            sample_rate: None,
            fps: None,
        }
    }

    fn base_job(container: ContainerFormat, tracks: Vec<TrackSpec>) -> MuxJobSpec {
        MuxJobSpec {
            id: "j1".to_string(),
            primary_input: "in.mkv".to_string(),
            output_path: format!("out.{}", container.extension()),
            output_container: container,
            replace_original: false,
            faststart: true,
            auto_utf8_subtitles: true,
            total_duration_ms: 10_000,
            tracks,
            chapters: None,
            metadata: None,
            artwork_path: None,
        }
    }

    #[test]
    fn bitmap_subtitles_error_in_mp4_and_copy_in_mkv() {
        for (codec, path) in [
            ("hdmv_pgs_subtitle", "in.mkv"),
            ("dvd_subtitle", "in.mkv"),
            ("pgssub", "forced.sup"),
        ] {
            let mp4_job = base_job(
                ContainerFormat::Mp4,
                vec![sample_track("s1", TrackType::Subtitle, codec, path)],
            );
            let (plans, issues) = evaluate_job_compatibility(&mp4_job);
            assert_eq!(plans[0].badge, TrackPlanBadge::Incompatible);
            assert_eq!(issues.len(), 1);
            assert_eq!(issues[0].severity, CompatSeverity::Error);
            assert_eq!(issues[0].code, "BITMAP_SUB_IN_MP4");

            let mkv_job = base_job(
                ContainerFormat::Mkv,
                vec![sample_track("s1", TrackType::Subtitle, codec, path)],
            );
            let (mkv_plans, mkv_issues) = evaluate_job_compatibility(&mkv_job);
            assert_eq!(mkv_plans[0].badge, TrackPlanBadge::Copy);
            assert!(mkv_issues.is_empty());
        }
    }

    #[test]
    fn incompatible_audio_in_mp4_flags_correctly() {
        let mut t_truehd = sample_track("a1", TrackType::Audio, "truehd", "in.mkv");
        t_truehd.audio_action = Some(AudioAction::Copy);
        let job = base_job(ContainerFormat::Mp4, vec![t_truehd]);
        let (plans, issues) = evaluate_job_compatibility(&job);
        assert_eq!(plans[0].badge, TrackPlanBadge::Incompatible);
        assert_eq!(issues[0].severity, CompatSeverity::Error);

        let mut t_dts = sample_track("a2", TrackType::Audio, "dts", "in.mkv");
        t_dts.audio_action = Some(AudioAction::PassthruPlusAacFallback {
            bitrate_kbps: Some(192),
        });
        let job2 = base_job(ContainerFormat::Mp4, vec![t_dts]);
        let (plans2, issues2) = evaluate_job_compatibility(&job2);
        assert_eq!(plans2[0].badge, TrackPlanBadge::Convert);
        assert!(issues2.is_empty());
    }

    #[test]
    fn burn_in_subtitle_marks_video_reencode_and_allows_bitmap_in_mp4() {
        let vid = sample_track("v1", TrackType::Video, "hevc", "in.mkv");
        let mut sub = sample_track("s1", TrackType::Subtitle, "hdmv_pgs_subtitle", "sub.sup");
        sub.subtitle_mode = Some(SubtitleMode::BurnIn);

        let job = base_job(ContainerFormat::Mp4, vec![vid, sub]);
        let (plans, issues) = evaluate_job_compatibility(&job);
        assert_eq!(plans[0].badge, TrackPlanBadge::Convert);
        assert_eq!(plans[0].detail, "Re-encode H.264 (Burn-In)");
        assert_eq!(plans[1].badge, TrackPlanBadge::Convert);
        assert_eq!(plans[1].detail, "Burn-In (Overlay)");
        assert!(!issues.iter().any(|i| i.severity == CompatSeverity::Error));
    }
}
