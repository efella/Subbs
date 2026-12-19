use encoding_rs::WINDOWS_1254;
use std::fs;
use std::process::Command;
use std::sync::atomic::AtomicBool;
use std::sync::Arc;
use subbs_lib::muxer_core::binary::{discover_binaries, resolve_paths};
use subbs_lib::muxer_core::configure_no_window_std;
use subbs_lib::muxer_core::models::{
    AudioAction, Chapter, ContainerFormat, MuxJobSpec, TrackSpec, TrackType,
};
use subbs_lib::muxer_core::probe::probe_media;
use subbs_lib::muxer_core::runner::run_mux_job;
use tempfile::tempdir;

#[tokio::test]
async fn end_to_end_real_ffmpeg_mp4_and_mkv_with_turkish_windows_1254_srt() {
    let status = discover_binaries(None, None, None);
    let Some(bins) = resolve_paths(&status) else {
        eprintln!("SKIPPING integration test: ffmpeg/ffprobe not found on PATH");
        return;
    };

    let dir = tempdir().unwrap();
    let input_mp4 = dir.path().join("source.mp4");
    let tur_srt = dir.path().join("source.tur.srt");
    let out_mp4 = dir.path().join("muxed.mp4");
    let out_mkv = dir.path().join("muxed.mkv");

    // 1. Synthesize a 2-second H.264 + AAC test video with a global title tag.
    let mut gen_cmd = Command::new(&bins.ffmpeg);
    gen_cmd.args([
        "-hide_banner",
        "-y",
        "-f",
        "lavfi",
        "-i",
        "color=c=black:s=320x180:d=2:r=24",
        "-f",
        "lavfi",
        "-i",
        "anullsrc=r=48000:cl=stereo",
        "-t",
        "2",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-metadata",
        "title=Original Title",
        "-movflags",
        "+faststart",
    ]);
    gen_cmd.arg(&input_mp4);
    configure_no_window_std(&mut gen_cmd);
    let gen_out = gen_cmd.output().expect("failed to run ffmpeg generator");
    assert!(
        gen_out.status.success(),
        "ffmpeg generator failed: {}",
        String::from_utf8_lossy(&gen_out.stderr)
    );

    // 2. Write a Windows-1254 encoded Turkish SRT containing all Turkish special chars.
    let srt_utf8 = "1\n00:00:00,200 --> 00:00:01,800\nğ ş ı İ ö ü ç — Türkçe test!\n";
    let (srt_win1254, _, had_errors) = WINDOWS_1254.encode(srt_utf8);
    assert!(!had_errors);
    fs::write(&tur_srt, srt_win1254.as_ref()).unwrap();

    // Probe source video.
    let probed = probe_media(&bins.ffprobe, &input_mp4).unwrap();
    assert_eq!(probed.metadata.title.as_deref(), Some("Original Title"));

    let vid_stream = probed
        .streams
        .iter()
        .find(|s| s.track_type == TrackType::Video)
        .unwrap();
    let aud_stream = probed
        .streams
        .iter()
        .find(|s| s.track_type == TrackType::Audio)
        .unwrap();

    let base_tracks = vec![
        TrackSpec {
            id: "v0".to_string(),
            enabled: true,
            is_original: true,
            source_path: input_mp4.to_string_lossy().to_string(),
            source_stream_index: vid_stream.index,
            track_type: TrackType::Video,
            codec_name: vid_stream.codec_name.clone(),
            title: None,
            language: Some("und".to_string()),
            is_default: true,
            is_forced: false,
            is_hearing_impaired: false,
            delay_ms: 0,
            audio_action: None,
            subtitle_mode: None,
            burn_in_style: None,
            width: vid_stream.width,
            height: vid_stream.height,
            channels: None,
            channel_layout: None,
            bit_rate: None,
            sample_rate: None,
            fps: None,
        },
        TrackSpec {
            id: "a0".to_string(),
            enabled: true,
            is_original: true,
            source_path: input_mp4.to_string_lossy().to_string(),
            source_stream_index: aud_stream.index,
            track_type: TrackType::Audio,
            codec_name: aud_stream.codec_name.clone(),
            title: Some("English".to_string()),
            language: Some("eng".to_string()),
            is_default: true,
            is_forced: false,
            is_hearing_impaired: false,
            delay_ms: 0,
            audio_action: Some(AudioAction::Copy),
            subtitle_mode: None,
            burn_in_style: None,
            width: None,
            height: None,
            channels: aud_stream.channels,
            channel_layout: aud_stream.channel_layout.clone(),
            bit_rate: None,
            sample_rate: aud_stream.sample_rate,
            fps: None,
        },
        TrackSpec {
            id: "s0".to_string(),
            enabled: true,
            is_original: false,
            source_path: tur_srt.to_string_lossy().to_string(),
            source_stream_index: 0,
            track_type: TrackType::Subtitle,
            codec_name: "subrip".to_string(),
            title: Some("Türkçe".to_string()),
            language: Some("tur".to_string()),
            is_default: true,
            is_forced: false,
            is_hearing_impaired: false,
            delay_ms: 0,
            audio_action: None,
            subtitle_mode: None,
            burn_in_style: None,
            width: None,
            height: None,
            channels: None,
            channel_layout: None,
            bit_rate: None,
            sample_rate: None,
            fps: None,
        },
    ];

    // 3. Remux to MP4 with mov_text, faststart, and 2 edited chapters (verifying global title stays intact).
    let mp4_job = MuxJobSpec {
        id: "test-mp4".to_string(),
        primary_input: input_mp4.to_string_lossy().to_string(),
        output_path: out_mp4.to_string_lossy().to_string(),
        output_container: ContainerFormat::Mp4,
        replace_original: false,
        faststart: true,
        auto_utf8_subtitles: true,
        total_duration_ms: probed.duration_ms,
        tracks: base_tracks.clone(),
        chapters: Some(vec![
            Chapter {
                id: "c1".to_string(),
                title: "Intro".to_string(),
                start_ms: 0,
                end_ms: Some(1_000),
            },
            Chapter {
                id: "c2".to_string(),
                title: "Scene 1".to_string(),
                start_ms: 1_000,
                end_ms: Some(2_000),
            },
        ]),
        metadata: None,
        artwork_path: None,
    };

    let mp4_result = run_mux_job(
        &bins,
        &mp4_job,
        Arc::new(AtomicBool::new(false)),
        |_| {},
        |_| {},
    )
    .await
    .expect("MP4 remux failed");
    assert_eq!(mp4_result, out_mp4);

    let probed_mp4 = probe_media(&bins.ffprobe, &out_mp4).unwrap();
    assert_eq!(
        probed_mp4.metadata.title.as_deref(),
        Some("Original Title"),
        "Global title must not be wiped when writing ffmetadata chapters"
    );
    assert_eq!(probed_mp4.chapters.len(), 2);
    assert_eq!(probed_mp4.chapters[0].title, "Intro");
    assert_eq!(probed_mp4.chapters[1].title, "Scene 1");

    let mp4_sub = probed_mp4
        .streams
        .iter()
        .find(|s| s.track_type == TrackType::Subtitle)
        .expect("MP4 missing subtitle stream");
    assert_eq!(mp4_sub.codec_name, "mov_text");
    assert_eq!(mp4_sub.language.as_deref(), Some("tur"));
    assert!(mp4_sub.is_default);

    // 4. Remux to MKV with forced Turkish subtitle and verify exact UTF-8 round-trip.
    let mut mkv_tracks = base_tracks;
    mkv_tracks[2].is_default = false;
    mkv_tracks[2].is_forced = true;

    let mkv_job = MuxJobSpec {
        id: "test-mkv".to_string(),
        primary_input: input_mp4.to_string_lossy().to_string(),
        output_path: out_mkv.to_string_lossy().to_string(),
        output_container: ContainerFormat::Mkv,
        replace_original: false,
        faststart: false,
        auto_utf8_subtitles: true,
        total_duration_ms: probed.duration_ms,
        tracks: mkv_tracks,
        chapters: None,
        metadata: None,
        artwork_path: None,
    };

    let mkv_result = run_mux_job(
        &bins,
        &mkv_job,
        Arc::new(AtomicBool::new(false)),
        |_| {},
        |_| {},
    )
    .await
    .expect("MKV remux failed");
    assert_eq!(mkv_result, out_mkv);

    let probed_mkv = probe_media(&bins.ffprobe, &out_mkv).unwrap();
    let mkv_sub = probed_mkv
        .streams
        .iter()
        .find(|s| s.track_type == TrackType::Subtitle)
        .expect("MKV missing subtitle stream");
    assert_eq!(mkv_sub.codec_name, "subrip");
    assert_eq!(mkv_sub.language.as_deref(), Some("tur"));
    assert!(mkv_sub.is_forced);

    // Extract subtitle stream back out to confirm Turkish characters survived intact.
    let mut ext_cmd = Command::new(&bins.ffmpeg);
    ext_cmd.args(["-v", "quiet", "-i"]).arg(&out_mkv).args([
        "-map", "0:s:0", "-f", "srt", "-",
    ]);
    configure_no_window_std(&mut ext_cmd);
    let ext_out = ext_cmd.output().expect("failed to extract mkv subtitle");
    assert!(ext_out.status.success());
    let extracted_text = String::from_utf8(ext_out.stdout).expect("extracted srt not valid UTF-8");
    assert!(
        extracted_text.contains("ğ ş ı İ ö ü ç — Türkçe test!"),
        "Turkish characters corrupted: {extracted_text:?}"
    );
}

#[tokio::test]
async fn batch_queue_runs_real_ffmpeg_job_sequentially() {
    use subbs_lib::muxer_core::models::JobStatus;
    use subbs_lib::muxer_core::queue::{QueueEvent, QueueManager};
    use tokio::sync::mpsc;

    let status = discover_binaries(None, None, None);
    let Some(bins) = resolve_paths(&status) else {
        eprintln!("SKIPPING queue integration test: ffmpeg/ffprobe not found on PATH");
        return;
    };

    let dir = tempdir().unwrap();
    let input_mp4 = dir.path().join("ep1.mp4");
    let out_mkv = dir.path().join("ep1.subbs.mkv");

    let mut gen_cmd = Command::new(&bins.ffmpeg);
    gen_cmd.args([
        "-hide_banner",
        "-y",
        "-f",
        "lavfi",
        "-i",
        "color=c=blue:s=160x120:d=1:r=24",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
    ]);
    gen_cmd.arg(&input_mp4);
    configure_no_window_std(&mut gen_cmd);
    let gen_out = gen_cmd.output().expect("failed to generate clip");
    assert!(gen_out.status.success());

    let probed = probe_media(&bins.ffprobe, &input_mp4).unwrap();
    let vid = probed
        .streams
        .iter()
        .find(|s| s.track_type == TrackType::Video)
        .unwrap();

    let job = MuxJobSpec {
        id: "qjob-1".to_string(),
        primary_input: input_mp4.to_string_lossy().to_string(),
        output_path: out_mkv.to_string_lossy().to_string(),
        output_container: ContainerFormat::Mkv,
        replace_original: false,
        faststart: false,
        auto_utf8_subtitles: true,
        total_duration_ms: probed.duration_ms,
        tracks: vec![TrackSpec {
            id: "v0".to_string(),
            enabled: true,
            is_original: true,
            source_path: input_mp4.to_string_lossy().to_string(),
            source_stream_index: vid.index,
            track_type: TrackType::Video,
            codec_name: vid.codec_name.clone(),
            title: None,
            language: Some("und".to_string()),
            is_default: true,
            is_forced: false,
            is_hearing_impaired: false,
            delay_ms: 0,
            audio_action: None,
            subtitle_mode: None,
            burn_in_style: None,
            width: vid.width,
            height: vid.height,
            channels: None,
            channel_layout: None,
            bit_rate: None,
            sample_rate: None,
            fps: None,
        }],
        chapters: None,
        metadata: None,
        artwork_path: None,
    };

    let qm = QueueManager::new();
    let snap = qm.enqueue(vec![job]).await;
    assert_eq!(snap.len(), 1);
    assert_eq!(snap[0].status, JobStatus::Pending);

    let (tx, mut rx) = mpsc::unbounded_channel();
    qm.start(bins.clone(), move |ev| {
        if let QueueEvent::Status { job_id, status, .. } = ev {
            let _ = tx.send((job_id, status));
        }
    })
    .await;

    let mut saw_done = false;
    let deadline = tokio::time::Instant::now() + std::time::Duration::from_secs(20);
    while tokio::time::Instant::now() < deadline {
        if let Ok(Some((id, st))) = tokio::time::timeout(
            std::time::Duration::from_secs(5),
            rx.recv(),
        )
        .await
        {
            if id == "qjob-1" && st == JobStatus::Done {
                saw_done = true;
                break;
            }
            if id == "qjob-1" && matches!(st, JobStatus::Failed | JobStatus::Cancelled) {
                panic!("Queue job unexpectedly ended with {st:?}");
            }
        }
    }

    assert!(saw_done, "Queue job did not complete with Done");
    assert!(out_mkv.is_file());
    let out_info = probe_media(&bins.ffprobe, &out_mkv).unwrap();
    assert_eq!(out_info.streams.len(), 1);
    assert_eq!(out_info.streams[0].codec_name, "h264");
}

#[tokio::test]
async fn burn_in_subtitle_paints_turkish_text_onto_video_frames() {
    use subbs_lib::muxer_core::models::{BurnInStyle, SubtitleMode};

    let status = discover_binaries(None, None, None);
    let Some(bins) = resolve_paths(&status) else {
        eprintln!("SKIPPING burn-in integration test: ffmpeg/ffprobe not found on PATH");
        return;
    };

    // Skip gracefully if the runner's ffmpeg build lacks libass (`subtitles` filter).
    let mut flt_cmd = Command::new(&bins.ffmpeg);
    flt_cmd.args(["-hide_banner", "-filters"]);
    configure_no_window_std(&mut flt_cmd);
    let flt_out = flt_cmd.output().expect("failed to query ffmpeg filters");
    let flt_text = String::from_utf8_lossy(&flt_out.stdout);
    if !flt_text.contains(" subtitles ") {
        eprintln!(
            "SKIPPING burn-in integration test: ffmpeg build lacks 'subtitles' (libass) filter (on macOS install ffmpeg-full)"
        );
        return;
    }

    let dir = tempdir().unwrap();
    let input_mp4 = dir.path().join("black source [test].mp4");
    let tur_srt = dir.path().join("burn test.tur.srt");
    let out_mp4 = dir.path().join("burned.mp4");

    // 1. Synthesize a 2-second pure-black H.264 + AAC video.
    let mut gen_cmd = Command::new(&bins.ffmpeg);
    gen_cmd.args([
        "-hide_banner",
        "-y",
        "-f",
        "lavfi",
        "-i",
        "color=c=black:s=640x360:d=2:r=24",
        "-f",
        "lavfi",
        "-i",
        "anullsrc=r=48000:cl=stereo",
        "-t",
        "2",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
    ]);
    gen_cmd.arg(&input_mp4);
    configure_no_window_std(&mut gen_cmd);
    let gen_out = gen_cmd.output().expect("failed to generate black clip");
    assert!(gen_out.status.success());

    // 2. Write a Windows-1254 Turkish SRT active around t=1.0s.
    let srt_utf8 = "1\n00:00:00,200 --> 00:00:01,800\nğ ş ı İ ö ü ç — Burn-In Test!\n";
    let (srt_win1254, _, _) = WINDOWS_1254.encode(srt_utf8);
    fs::write(&tur_srt, srt_win1254.as_ref()).unwrap();

    let probed = probe_media(&bins.ffprobe, &input_mp4).unwrap();
    let vid = probed
        .streams
        .iter()
        .find(|s| s.track_type == TrackType::Video)
        .unwrap();
    let aud = probed
        .streams
        .iter()
        .find(|s| s.track_type == TrackType::Audio)
        .unwrap();

    let job = MuxJobSpec {
        id: "burn-test".to_string(),
        primary_input: input_mp4.to_string_lossy().to_string(),
        output_path: out_mp4.to_string_lossy().to_string(),
        output_container: ContainerFormat::Mp4,
        replace_original: false,
        faststart: true,
        auto_utf8_subtitles: true,
        total_duration_ms: probed.duration_ms,
        tracks: vec![
            TrackSpec {
                id: "v0".to_string(),
                enabled: true,
                is_original: true,
                source_path: input_mp4.to_string_lossy().to_string(),
                source_stream_index: vid.index,
                track_type: TrackType::Video,
                codec_name: vid.codec_name.clone(),
                title: None,
                language: Some("und".to_string()),
                is_default: true,
                is_forced: false,
                is_hearing_impaired: false,
                delay_ms: 0,
                audio_action: None,
                subtitle_mode: None,
                burn_in_style: None,
                width: vid.width,
                height: vid.height,
                channels: None,
                channel_layout: None,
                bit_rate: None,
                sample_rate: None,
                fps: None,
            },
            TrackSpec {
                id: "a0".to_string(),
                enabled: true,
                is_original: true,
                source_path: input_mp4.to_string_lossy().to_string(),
                source_stream_index: aud.index,
                track_type: TrackType::Audio,
                codec_name: aud.codec_name.clone(),
                title: None,
                language: Some("eng".to_string()),
                is_default: true,
                is_forced: false,
                is_hearing_impaired: false,
                delay_ms: 0,
                audio_action: Some(AudioAction::Copy),
                subtitle_mode: None,
                burn_in_style: None,
                width: None,
                height: None,
                channels: aud.channels,
                channel_layout: aud.channel_layout.clone(),
                bit_rate: None,
                sample_rate: aud.sample_rate,
                fps: None,
            },
            TrackSpec {
                id: "s0".to_string(),
                enabled: true,
                is_original: false,
                source_path: tur_srt.to_string_lossy().to_string(),
                source_stream_index: 0,
                track_type: TrackType::Subtitle,
                codec_name: "subrip".to_string(),
                title: Some("Turkish".to_string()),
                language: Some("tur".to_string()),
                is_default: true,
                is_forced: false,
                is_hearing_impaired: false,
                delay_ms: 0,
                audio_action: None,
                subtitle_mode: Some(SubtitleMode::BurnIn),
                burn_in_style: Some(BurnInStyle {
                    font_name: "Segoe UI".to_string(),
                    font_size: 28,
                    primary_color: "#FFE066".to_string(),
                    outline_color: "#000000".to_string(),
                    outline_width: 2,
                    shadow_depth: 1,
                    opaque_box: false,
                    box_opacity: 75,
                    bold: true,
                    italic: false,
                    alignment: 2,
                    margin_v: 28,
                }),
                width: None,
                height: None,
                channels: None,
                channel_layout: None,
                bit_rate: None,
                sample_rate: None,
                fps: None,
            },
        ],
        chapters: None,
        metadata: None,
        artwork_path: None,
    };

    run_mux_job(
        &bins,
        &job,
        Arc::new(AtomicBool::new(false)),
        |_| {},
        |_| {},
    )
    .await
    .expect("burn-in remux failed");

    // Verify no soft subtitle stream was duplicated — only video + audio.
    let out_info = probe_media(&bins.ffprobe, &out_mp4).unwrap();
    assert_eq!(out_info.streams.len(), 2);
    assert_eq!(out_info.streams[0].codec_name, "h264");
    assert_eq!(out_info.streams[1].codec_name, "aac");

    // Verify bright white subtitle pixels were actually painted onto the black frame at t=1.0s.
    let mut sig_cmd = Command::new(&bins.ffmpeg);
    sig_cmd
        .args(["-v", "error", "-ss", "1", "-i"])
        .arg(&out_mp4)
        .args([
            "-vframes",
            "1",
            "-vf",
            "signalstats,metadata=mode=print:file=-",
            "-f",
            "null",
            "-",
        ]);
    configure_no_window_std(&mut sig_cmd);
    let sig_out = sig_cmd.output().expect("failed to run signalstats");
    assert!(sig_out.status.success());
    let stdout = String::from_utf8_lossy(&sig_out.stdout);
    let ymax: u32 = stdout
        .lines()
        .find_map(|l| l.strip_prefix("lavfi.signalstats.YMAX="))
        .and_then(|v| v.trim().parse().ok())
        .expect("missing YMAX metric in signalstats output");
    let vmax: u32 = stdout
        .lines()
        .find_map(|l| l.strip_prefix("lavfi.signalstats.VMAX="))
        .and_then(|v| v.trim().parse().ok())
        .expect("missing VMAX metric in signalstats output");
    assert!(
        ymax > 180,
        "Expected bright burned-in subtitle pixels on black frame, got YMAX={ymax}"
    );
    assert!(
        vmax > 140,
        "Expected colored (yellow #FFE066) burned-in subtitle pixels, got VMAX={vmax}"
    );
}
