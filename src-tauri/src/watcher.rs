use notify::{Config, Event, RecommendedWatcher, RecursiveMode, Watcher};
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

pub struct ProjectWatcherState {
    watcher: Mutex<Option<RecommendedWatcher>>,
    suppress_until: Arc<Mutex<Instant>>,
}

impl Default for ProjectWatcherState {
    fn default() -> Self {
        Self {
            watcher: Mutex::new(None),
            suppress_until: Arc::new(Mutex::new(Instant::now())),
        }
    }
}

impl ProjectWatcherState {
    /// Suppresses watcher notifications briefly during Schemor's own disk writes.
    pub fn suppress_self_writes(&self) {
        if let Ok(mut guard) = self.suppress_until.lock() {
            *guard = Instant::now() + Duration::from_millis(850);
        }
    }

    pub fn watch_directory(&self, app: AppHandle, path: PathBuf) -> Result<(), String> {
        self.watch_directory_with_callback(path, move || {
            let _ = app.emit("project:files-changed", ());
        })
    }

    pub fn watch_directory_with_callback<F>(
        &self,
        path: PathBuf,
        on_change: F,
    ) -> Result<(), String>
    where
        F: Fn() + Send + Sync + 'static,
    {
        let mut guard = self
            .watcher
            .lock()
            .map_err(|_| "Watcher lock poisoned".to_string())?;
        *guard = None; // Drop previous watcher

        if !path.exists() {
            return Ok(());
        }

        let suppress_ref = self.suppress_until.clone();
        let last_emit = Arc::new(Mutex::new(Instant::now() - Duration::from_secs(5)));
        let callback = Arc::new(on_change);

        let mut watcher = RecommendedWatcher::new(
            move |res: Result<Event, notify::Error>| {
                if let Ok(event) = res {
                    let is_relevant = event.paths.iter().any(|p| {
                        let s = p.to_string_lossy();
                        !s.contains(".git") && !s.ends_with('~') && !s.ends_with(".tmp")
                    });
                    if !is_relevant {
                        return;
                    }
                    if let Ok(suppress) = suppress_ref.lock() {
                        if Instant::now() < *suppress {
                            return;
                        }
                    }
                    if let Ok(mut last) = last_emit.lock() {
                        if last.elapsed() < Duration::from_millis(400) {
                            return;
                        }
                        *last = Instant::now();
                    }
                    callback();
                }
            },
            Config::default(),
        )
        .map_err(|e| format!("Failed to initialize file watcher: {}", e))?;

        watcher
            .watch(&path, RecursiveMode::Recursive)
            .map_err(|e| format!("Failed to watch {}: {}", path.display(), e))?;

        *guard = Some(watcher);
        Ok(())
    }
}
