//! Decoupled lossless remuxing core for Subbs.
//!
//! Strictly free of Tauri or UI imports so it can be reused as a Rust library
//! or standalone CLI tool.

pub mod binary;
pub mod builder;
pub mod chapters;
pub mod compat;
pub mod companion;
pub mod encoding;
pub mod models;
pub mod probe;
pub mod queue;
pub mod runner;

/// Suppress flashing console windows when spawning subprocesses on Windows.
#[cfg(windows)]
pub fn configure_no_window_std(cmd: &mut std::process::Command) {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    cmd.creation_flags(CREATE_NO_WINDOW);
}

#[cfg(not(windows))]
pub fn configure_no_window_std(_cmd: &mut std::process::Command) {}

/// Suppress flashing console windows when spawning async subprocesses on Windows.
#[cfg(windows)]
pub fn configure_no_window_tokio(cmd: &mut tokio::process::Command) {
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    cmd.creation_flags(CREATE_NO_WINDOW);
}

#[cfg(not(windows))]
pub fn configure_no_window_tokio(_cmd: &mut tokio::process::Command) {}
