pub mod commands;
pub mod muxer_core;
pub mod preferences;
pub mod tmdb;

use commands::AppState;
use std::path::Path;
use tauri::{Emitter, Manager};

fn extract_file_arg_from(args: &[String]) -> Option<String> {
    let mut i = 0;
    while i < args.len() {
        let arg = &args[i];
        if arg == "--file" {
            if let Some(val) = args.get(i + 1) {
                if Path::new(val).is_file() {
                    return Some(val.clone());
                }
            }
            i += 2;
            continue;
        }
        if let Some(val) = arg.strip_prefix("--file=") {
            if Path::new(val).is_file() {
                return Some(val.to_string());
            }
            i += 1;
            continue;
        }
        if !arg.starts_with('-') && Path::new(arg).is_file() {
            return Some(arg.clone());
        }
        i += 1;
    }
    None
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let startup_args: Vec<String> = std::env::args().skip(1).collect();
    let state = AppState::new(extract_file_arg_from(&startup_args));

    let mut builder = tauri::Builder::default();

    #[cfg(desktop)]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.show();
                let _ = window.set_focus();
            }
            let forwarded: Vec<String> = argv.into_iter().skip(1).collect();
            if let Some(file_path) = extract_file_arg_from(&forwarded) {
                let _ = app.emit("app://open-file", serde_json::json!({ "path": file_path }));
            }
        }));
    }

    builder
        .plugin(tauri_plugin_dialog::init())
        .manage(state)
        .invoke_handler(tauri::generate_handler![
            commands::get_initial_file,
            commands::detect_binaries,
            commands::is_directory,
            commands::read_image_data_url,
            commands::probe_media,
            commands::scan_companion_subtitles,
            commands::scan_season_folder,
            commands::preview_mux_plan,
            commands::start_mux_job,
            commands::cancel_mux_job,
            commands::enqueue_jobs,
            commands::build_and_enqueue_season,
            commands::queue_control,
            commands::get_queue_state,
            commands::import_chapters_file,
            commands::export_chapters_file,
            commands::tmdb_search,
            commands::itunes_search,
            commands::tmdb_download_poster,
            commands::get_preferences,
            commands::save_preferences,
            commands::open_in_explorer,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Subbs application");
}
