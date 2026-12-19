use crate::muxer_core::models::{BinaryPaths, JobStatus, MuxJobSpec, MuxProgress};
use crate::muxer_core::runner::{run_mux_job, RunnerError};
use serde::{Deserialize, Serialize};
use std::collections::VecDeque;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use tokio::sync::Mutex;

const MAX_LOG_LINES: usize = 200;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QueueJobState {
    pub job_id: String,
    pub label: String,
    pub output_path: String,
    pub status: JobStatus,
    pub percent: f64,
    pub speed: Option<String>,
    pub eta_secs: Option<u64>,
    pub error: Option<String>,
    pub logs: Vec<String>,
    pub job: MuxJobSpec,
}

#[derive(Debug, Clone)]
pub enum QueueEvent {
    Status {
        job_id: String,
        status: JobStatus,
        output_path: Option<String>,
        error: Option<String>,
    },
    Progress(MuxProgress),
    Log {
        job_id: String,
        line: String,
    },
}

struct QueueInner {
    items: VecDeque<QueueJobState>,
    is_running: bool,
    paused: bool,
    current_cancel: Option<Arc<AtomicBool>>,
}

/// Sequential batch queue manager for Subbs.
#[derive(Clone)]
pub struct QueueManager {
    inner: Arc<Mutex<QueueInner>>,
}

impl Default for QueueManager {
    fn default() -> Self {
        Self::new()
    }
}

impl QueueManager {
    pub fn new() -> Self {
        Self {
            inner: Arc::new(Mutex::new(QueueInner {
                items: VecDeque::new(),
                is_running: false,
                paused: false,
                current_cancel: None,
            })),
        }
    }

    pub async fn enqueue(&self, jobs: Vec<MuxJobSpec>) -> Vec<QueueJobState> {
        let mut guard = self.inner.lock().await;
        for job in jobs {
            let label = std::path::Path::new(&job.output_path)
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or(&job.output_path)
                .to_string();
            guard.items.push_back(QueueJobState {
                job_id: job.id.clone(),
                label,
                output_path: job.output_path.clone(),
                status: JobStatus::Pending,
                percent: 0.0,
                speed: None,
                eta_secs: None,
                error: None,
                logs: Vec::new(),
                job,
            });
        }
        guard.items.iter().cloned().collect()
    }

    pub async fn snapshot(&self) -> Vec<QueueJobState> {
        self.inner.lock().await.items.iter().cloned().collect()
    }

    pub async fn pause(&self) -> Vec<QueueJobState> {
        let mut guard = self.inner.lock().await;
        guard.paused = true;
        guard.items.iter().cloned().collect()
    }

    pub async fn cancel_current(&self) -> Vec<QueueJobState> {
        let guard = self.inner.lock().await;
        if let Some(flag) = &guard.current_cancel {
            flag.store(true, Ordering::SeqCst);
        }
        guard.items.iter().cloned().collect()
    }

    pub async fn remove(&self, job_id: &str) -> Vec<QueueJobState> {
        let mut guard = self.inner.lock().await;
        guard
            .items
            .retain(|item| item.job_id != job_id || item.status == JobStatus::Running);
        guard.items.iter().cloned().collect()
    }

    pub async fn clear_done(&self) -> Vec<QueueJobState> {
        let mut guard = self.inner.lock().await;
        guard.items.retain(|item| {
            !matches!(
                item.status,
                JobStatus::Done | JobStatus::Failed | JobStatus::Cancelled
            )
        });
        guard.items.iter().cloned().collect()
    }

    /// Start processing pending jobs sequentially on a background task.
    pub async fn start<F>(&self, binaries: BinaryPaths, on_event: F)
    where
        F: Fn(QueueEvent) + Send + Sync + 'static,
    {
        {
            let mut guard = self.inner.lock().await;
            guard.paused = false;
            if guard.is_running {
                return;
            }
            guard.is_running = true;
        }

        let inner = self.inner.clone();
        let cb = Arc::new(on_event);

        tokio::spawn(async move {
            loop {
                let (next_job, cancel_flag) = {
                    let mut guard = inner.lock().await;
                    if guard.paused {
                        guard.is_running = false;
                        guard.current_cancel = None;
                        break;
                    }
                    let pos = guard
                        .items
                        .iter()
                        .position(|i| i.status == JobStatus::Pending);
                    let Some(idx) = pos else {
                        guard.is_running = false;
                        guard.current_cancel = None;
                        break;
                    };
                    let flag = Arc::new(AtomicBool::new(false));
                    guard.items[idx].status = JobStatus::Running;
                    guard.current_cancel = Some(flag.clone());
                    (guard.items[idx].job.clone(), flag)
                };

                let job_id = next_job.id.clone();
                cb(QueueEvent::Status {
                    job_id: job_id.clone(),
                    status: JobStatus::Running,
                    output_path: None,
                    error: None,
                });

                let inner_p = inner.clone();
                let cb_p = cb.clone();
                let inner_l = inner.clone();
                let cb_l = cb.clone();
                let job_id_l = job_id.clone();

                let result = run_mux_job(
                    &binaries,
                    &next_job,
                    cancel_flag,
                    move |progress| {
                        let p_clone = progress.clone();
                        let inner_ref = inner_p.clone();
                        tokio::spawn(async move {
                            let mut guard = inner_ref.lock().await;
                            if let Some(item) =
                                guard.items.iter_mut().find(|i| i.job_id == p_clone.job_id)
                            {
                                item.percent = p_clone.percent;
                                item.speed = p_clone.speed;
                                item.eta_secs = p_clone.eta_secs;
                            }
                        });
                        cb_p(QueueEvent::Progress(progress));
                    },
                    move |line| {
                        let line_c = line.clone();
                        let id_c = job_id_l.clone();
                        let inner_ref = inner_l.clone();
                        tokio::spawn(async move {
                            let mut guard = inner_ref.lock().await;
                            if let Some(item) = guard.items.iter_mut().find(|i| i.job_id == id_c) {
                                if item.logs.len() >= MAX_LOG_LINES {
                                    item.logs.remove(0);
                                }
                                item.logs.push(line_c);
                            }
                        });
                        cb_l(QueueEvent::Log {
                            job_id: job_id_l.clone(),
                            line,
                        });
                    },
                )
                .await;

                let (final_status, out_path, err_msg) = match result {
                    Ok(path) => (
                        JobStatus::Done,
                        Some(path.to_string_lossy().to_string()),
                        None,
                    ),
                    Err(RunnerError::Cancelled) => (JobStatus::Cancelled, None, None),
                    Err(e) => (JobStatus::Failed, None, Some(e.to_string())),
                };

                {
                    let mut guard = inner.lock().await;
                    guard.current_cancel = None;
                    if let Some(item) = guard.items.iter_mut().find(|i| i.job_id == job_id) {
                        item.status = final_status;
                        if final_status == JobStatus::Done {
                            item.percent = 100.0;
                        }
                        if let Some(p) = &out_path {
                            item.output_path = p.clone();
                        }
                        item.error = err_msg.clone();
                    }
                }

                cb(QueueEvent::Status {
                    job_id,
                    status: final_status,
                    output_path: out_path,
                    error: err_msg,
                });
            }
        });
    }
}
