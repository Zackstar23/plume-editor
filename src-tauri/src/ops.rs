//! File and process operations behind Plume's Tauri commands.
//!
//! Kept free of Tauri types so they can be unit-tested on any platform.

use serde::Serialize;
use std::collections::HashMap;
use std::io::{Read, Write};
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

/// Largest amount of stdout or stderr kept from one run.
const OUTPUT_CAP: usize = 2 * 1024 * 1024;

/// Expands a leading `~` to the home folder.
pub fn expand(path: &str) -> PathBuf {
    if path == "~" || path.starts_with("~/") {
        if let Ok(home) = std::env::var("HOME") {
            return PathBuf::from(format!("{}{}", home, &path[1..]));
        }
    }
    PathBuf::from(path)
}

fn err<E: std::fmt::Display>(prefix: &str, e: E) -> String {
    format!("{prefix}: {e}")
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct DirEntry {
    pub name: String,
    pub is_file: bool,
    pub is_directory: bool,
    pub is_symbolic_link: bool,
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Stat {
    pub size: u64,
    pub is_file: bool,
    pub is_directory: bool,
    pub mtime_ms: f64,
}

pub fn read(path: &str) -> Result<Vec<u8>, String> {
    std::fs::read(expand(path)).map_err(|e| err("ENOENT", e))
}

pub fn write(path: &str, bytes: &[u8]) -> Result<(), String> {
    std::fs::write(expand(path), bytes).map_err(|e| err("EIO", e))
}

pub fn exists(path: &str) -> bool {
    expand(path).exists()
}

pub fn mkdir(path: &str) -> Result<(), String> {
    std::fs::create_dir_all(expand(path)).map_err(|e| err("EIO", e))
}

pub fn readdir(path: &str) -> Result<Vec<DirEntry>, String> {
    let mut out = Vec::new();
    for entry in std::fs::read_dir(expand(path)).map_err(|e| err("ENOENT", e))? {
        let entry = entry.map_err(|e| err("EIO", e))?;
        let link = entry.file_type().map(|t| t.is_symlink()).unwrap_or(false);
        // follow symlinks so a linked folder shows as a folder
        let meta = std::fs::metadata(entry.path()).ok();
        out.push(DirEntry {
            name: entry.file_name().to_string_lossy().into_owned(),
            is_file: meta.as_ref().map(|m| m.is_file()).unwrap_or(false),
            is_directory: meta.as_ref().map(|m| m.is_dir()).unwrap_or(false),
            is_symbolic_link: link,
        });
    }
    Ok(out)
}

pub fn stat(path: &str) -> Result<Stat, String> {
    let m = std::fs::metadata(expand(path)).map_err(|e| err("ENOENT", e))?;
    let mtime_ms = m
        .modified()
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as f64)
        .unwrap_or(0.0);
    Ok(Stat { size: m.len(), is_file: m.is_file(), is_directory: m.is_dir(), mtime_ms })
}

pub fn realpath(path: &str) -> Result<String, String> {
    std::fs::canonicalize(expand(path))
        .map(|p| p.to_string_lossy().into_owned())
        .map_err(|e| err("ENOENT", e))
}

pub fn rename(from: &str, to: &str) -> Result<(), String> {
    std::fs::rename(expand(from), expand(to)).map_err(|e| err("EIO", e))
}

pub fn tmpdir() -> String {
    std::env::temp_dir().to_string_lossy().into_owned()
}

/// Where the app's executable lives: "translocated" when macOS runs a quarantined app from a random
/// read-only path (it was opened straight from Downloads), "dmg" when it runs from the disk image,
/// otherwise "ok".
pub fn install_location(exe: &str) -> &'static str {
    if exe.contains("/AppTranslocation/") {
        "translocated"
    } else if exe.starts_with("/Volumes/") && !exe.contains("/Applications/") {
        "dmg"
    } else {
        "ok"
    }
}

#[derive(Serialize, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct RunResult {
    pub stdout: String,
    pub stderr: String,
    pub code: Option<i32>,
    pub signal: Option<String>,
    pub timed_out: bool,
    pub truncated: bool,
    pub ms: u64,
}

/// Process ids of running programs, so a Stop can reach them.
pub type Running = Arc<Mutex<HashMap<String, u32>>>;

fn signal_name(n: i32) -> String {
    match n {
        1 => "SIGHUP", 2 => "SIGINT", 4 => "SIGILL", 6 => "SIGABRT", 8 => "SIGFPE", 9 => "SIGKILL",
        10 => if cfg!(target_os = "macos") { "SIGBUS" } else { "SIGUSR1" },
        7 => if cfg!(target_os = "macos") { "SIGEMT" } else { "SIGBUS" },
        11 => "SIGSEGV", 13 => "SIGPIPE", 15 => "SIGTERM",
        _ => return format!("signal {n}"),
    }
    .to_string()
}

/// Which pipe a piece of output came from.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Stream {
    Out,
    Err,
}

/// Receives output while a program runs, as text cut at character boundaries.
pub type Sink = Arc<dyn Fn(Stream, &str) + Send + Sync>;

/// Splits a byte stream into valid UTF-8 text without breaking a multi-byte character across pieces.
#[derive(Default)]
pub struct Utf8Chunker {
    pending: Vec<u8>,
}

impl Utf8Chunker {
    /// Adds bytes and returns the text that is complete so far.
    pub fn push(&mut self, bytes: &[u8]) -> Option<String> {
        self.pending.extend_from_slice(bytes);
        let valid = match std::str::from_utf8(&self.pending) {
            Ok(s) => s.len(),
            // an incomplete character at the end waits for the next read
            Err(e) if e.error_len().is_none() => e.valid_up_to(),
            // invalid bytes in the middle: replace them and move on
            Err(_) => self.pending.len(),
        };
        if valid == 0 {
            return None;
        }
        let text = String::from_utf8_lossy(&self.pending[..valid]).into_owned();
        self.pending.drain(..valid);
        Some(text)
    }

    /// Whatever is left at the end of the stream.
    pub fn finish(&mut self) -> Option<String> {
        if self.pending.is_empty() {
            return None;
        }
        let text = String::from_utf8_lossy(&self.pending).into_owned();
        self.pending.clear();
        Some(text)
    }
}

fn pump<R: Read + Send + 'static>(mut r: R, truncated: Arc<Mutex<bool>>, stream: Stream, sink: Option<Sink>) -> thread::JoinHandle<Vec<u8>> {
    thread::spawn(move || {
        let mut buf = Vec::new();
        let mut chunk = [0u8; 16384];
        let mut text = Utf8Chunker::default();
        loop {
            match r.read(&mut chunk) {
                Ok(0) | Err(_) => break,
                Ok(n) => {
                    if buf.len() < OUTPUT_CAP {
                        let take = n.min(OUTPUT_CAP - buf.len());
                        buf.extend_from_slice(&chunk[..take]);
                        if let Some(sink) = &sink {
                            if let Some(t) = text.push(&chunk[..take]) {
                                sink(stream, &t);
                            }
                        }
                        if take < n {
                            *truncated.lock().unwrap() = true;
                        }
                    } else {
                        *truncated.lock().unwrap() = true; // keep draining so the program never blocks on a full pipe
                    }
                }
            }
        }
        if let (Some(sink), Some(t)) = (&sink, text.finish()) {
            sink(stream, &t);
        }
        buf
    })
}

/// Runs `cmd` with `/bin/sh -c` in its own process group, feeds `input` on stdin and then
/// closes it (so programs reading to end of input finish), and kills the whole group on timeout.
/// With a `sink`, output is also passed on as it arrives.
#[allow(clippy::too_many_arguments)]
pub fn run(
    running: &Running,
    id: &str,
    cmd: &str,
    cwd: Option<&str>,
    env: Option<&HashMap<String, String>>,
    input: &str,
    timeout: Duration,
    sink: Option<Sink>,
) -> Result<RunResult, String> {
    let mut c = Command::new("/bin/sh");
    c.arg("-c").arg(cmd).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
    if let Some(dir) = cwd { c.current_dir(expand(dir)); }
    if let Some(vars) = env { c.env_clear().envs(vars); }
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        c.process_group(0);
    }
    let start = Instant::now();
    let mut child = c.spawn().map_err(|e| err("ENOENT", e))?;
    running.lock().unwrap().insert(id.to_string(), child.id());

    let truncated = Arc::new(Mutex::new(false));
    let out = pump(child.stdout.take().unwrap(), truncated.clone(), Stream::Out, sink.clone());
    let errh = pump(child.stderr.take().unwrap(), truncated.clone(), Stream::Err, sink);
    if let Some(mut stdin) = child.stdin.take() {
        let data = input.as_bytes().to_vec();
        thread::spawn(move || {
            let _ = stdin.write_all(&data); // a program that never reads gets EPIPE here; that's fine
        }); // stdin drops when the thread ends: the program sees end of input
    }

    let mut timed_out = false;
    let status = loop {
        match child.try_wait() {
            Ok(Some(s)) => break s,
            Ok(None) => {
                if start.elapsed() >= timeout {
                    timed_out = true;
                    kill_group(child.id());
                    break child.wait().map_err(|e| err("EIO", e))?;
                }
                thread::sleep(Duration::from_millis(3));
            }
            Err(e) => return Err(err("EIO", e)),
        }
    };
    let ms = start.elapsed().as_millis() as u64;
    running.lock().unwrap().remove(id);
    let stdout = String::from_utf8_lossy(&out.join().unwrap_or_default()).into_owned();
    let stderr = String::from_utf8_lossy(&errh.join().unwrap_or_default()).into_owned();

    #[cfg(unix)]
    let signal = {
        use std::os::unix::process::ExitStatusExt;
        status.signal().map(signal_name)
    };
    #[cfg(not(unix))]
    let signal = None;

    let truncated = *truncated.lock().unwrap();
    Ok(RunResult { stdout, stderr, code: status.code(), signal, timed_out, truncated, ms })
}

/// Stops a program started by `run`, and anything it started.
pub fn kill(running: &Running, id: &str) {
    if let Some(pid) = running.lock().unwrap().get(id).copied() {
        kill_group(pid);
    }
}

fn kill_group(pid: u32) {
    #[cfg(unix)]
    unsafe {
        libc::kill(-(pid as i32), libc::SIGKILL);
        libc::kill(pid as i32, libc::SIGKILL);
    }
}


#[cfg(test)]
mod tests {
    use super::*;

    fn r() -> Running { Arc::new(Mutex::new(HashMap::new())) }

    #[test]
    fn stdin_reaches_eof() {
        // `cat` only exits once its input is closed
        let res = run(&r(), "a", "cat", None, None, "1 2 3\n", Duration::from_secs(5), None).unwrap();
        assert_eq!(res.stdout, "1 2 3\n");
        assert_eq!(res.code, Some(0));
        assert!(!res.timed_out);
    }

    #[test]
    fn reads_until_end_of_input() {
        let res = run(&r(), "b", "awk '{ s += $1 } END { print s }'", None, None, "4\n5\n6", Duration::from_secs(5), None).unwrap();
        assert_eq!(res.stdout.trim(), "15");
    }

    #[test]
    fn stderr_and_exit_code() {
        let res = run(&r(), "c", "echo oops >&2; exit 3", None, None, "", Duration::from_secs(5), None).unwrap();
        assert_eq!(res.stderr, "oops\n");
        assert_eq!(res.code, Some(3));
    }

    #[test]
    fn timeout_kills_the_whole_group() {
        let t = Instant::now();
        let res = run(&r(), "d", "sleep 30 & sleep 30; wait", None, None, "", Duration::from_millis(300), None).unwrap();
        assert!(res.timed_out);
        assert_eq!(res.signal.as_deref(), Some("SIGKILL"));
        assert!(t.elapsed() < Duration::from_secs(5));
    }

    #[test]
    fn crash_signal_is_named() {
        let res = run(&r(), "e", "kill -SEGV $$", None, None, "", Duration::from_secs(5), None).unwrap();
        assert_eq!(res.signal.as_deref(), Some("SIGSEGV"));
    }

    #[test]
    fn stop_from_another_thread() {
        let running = r();
        let r2 = running.clone();
        let h = thread::spawn(move || run(&r2, "f", "sleep 30", None, None, "", Duration::from_secs(60), None).unwrap());
        thread::sleep(Duration::from_millis(300));
        kill(&running, "f");
        let res = h.join().unwrap();
        assert_eq!(res.signal.as_deref(), Some("SIGKILL"));
        assert!(res.ms < 5000);
    }

    #[test]
    fn huge_output_is_capped_without_hanging() {
        let res = run(&r(), "g", "yes plume | head -c 5000000", None, None, "", Duration::from_secs(20), None).unwrap();
        assert!(res.truncated);
        assert_eq!(res.stdout.len(), OUTPUT_CAP);
    }

    #[test]
    fn env_and_cwd_are_used() {
        let mut env = HashMap::new();
        env.insert("PLUME_X".to_string(), "42".to_string());
        env.insert("PATH".to_string(), "/usr/bin:/bin".to_string());
        let res = run(&r(), "h", "echo $PLUME_X; pwd", Some("/tmp"), Some(&env), "", Duration::from_secs(5), None).unwrap();
        let lines: Vec<&str> = res.stdout.lines().collect();
        assert_eq!(lines[0], "42");
        assert!(lines[1].ends_with("tmp"));
    }

    #[test]
    fn files_round_trip() {
        let dir = std::env::temp_dir().join(format!("plume-test-{}", std::process::id()));
        let d = dir.to_string_lossy().into_owned();
        mkdir(&format!("{d}/sub")).unwrap();
        write(&format!("{d}/a.txt"), "héllo".as_bytes()).unwrap();
        assert!(exists(&format!("{d}/a.txt")));
        assert_eq!(read(&format!("{d}/a.txt")).unwrap(), "héllo".as_bytes());
        rename(&format!("{d}/a.txt"), &format!("{d}/b.txt")).unwrap();
        let mut names: Vec<_> = readdir(&d).unwrap().into_iter().map(|e| (e.name, e.is_directory)).collect();
        names.sort();
        assert_eq!(names, vec![("b.txt".to_string(), false), ("sub".to_string(), true)]);
        assert_eq!(stat(&format!("{d}/b.txt")).unwrap().size, 6);
        assert!(realpath(&d).unwrap().ends_with(&format!("plume-test-{}", std::process::id())));
        assert!(read(&format!("{d}/missing")).unwrap_err().starts_with("ENOENT"));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn output_streams_while_running() {
        let seen: Arc<Mutex<Vec<(Stream, String, u128)>>> = Arc::default();
        let s2 = seen.clone();
        let t0 = Instant::now();
        let sink: Sink = Arc::new(move |k, t| s2.lock().unwrap().push((k, t.to_string(), t0.elapsed().as_millis())));
        let res = run(&r(), "i", "echo one; sleep 0.4; echo two >&2; echo three", None, None, "", Duration::from_secs(5), Some(sink)).unwrap();
        let seen = seen.lock().unwrap();
        let first = seen.iter().find(|(_, t, _)| t.contains("one")).expect("first line streamed");
        assert!(first.2 < 300, "the first line arrived before the program finished");
        assert!(seen.iter().any(|(k, t, _)| *k == Stream::Err && t.contains("two")));
        let out: String = seen.iter().filter(|(k, _, _)| *k == Stream::Out).map(|(_, t, _)| t.as_str()).collect();
        assert_eq!(out, "one\nthree\n");
        assert_eq!(res.stdout, "one\nthree\n");
    }

    #[test]
    fn utf8_is_never_split_mid_character() {
        let mut c = Utf8Chunker::default();
        let bytes = "é世".as_bytes(); // 2 + 3 bytes
        assert_eq!(c.push(&bytes[..1]), None);
        assert_eq!(c.push(&bytes[1..3]).as_deref(), Some("é"));
        assert_eq!(c.push(&bytes[3..]).as_deref(), Some("世"));
        assert_eq!(c.push(&[0x61, 0xff, 0x62]).as_deref(), Some("a\u{fffd}b"));
        assert_eq!(c.push(&[0xe4]), None);
        assert_eq!(c.finish().as_deref(), Some("\u{fffd}"));
    }

    #[test]
    fn install_location_is_recognised() {
        let t = "/private/var/folders/x/T/AppTranslocation/0A1B/d/Plume.app/Contents/MacOS/plume";
        assert_eq!(install_location(t), "translocated");
        assert_eq!(install_location("/Volumes/Plume/Plume.app/Contents/MacOS/plume"), "dmg");
        assert_eq!(install_location("/Applications/Plume.app/Contents/MacOS/plume"), "ok");
        assert_eq!(install_location("/Users/me/Applications/Plume.app/Contents/MacOS/plume"), "ok");
        assert_eq!(install_location("/Volumes/External/Applications/Plume.app/Contents/MacOS/plume"), "ok");
    }

    #[test]
    fn tilde_expands() {
        std::env::set_var("HOME", "/Users/dev");
        assert_eq!(expand("~/x.cpp"), PathBuf::from("/Users/dev/x.cpp"));
        assert_eq!(expand("/abs"), PathBuf::from("/abs"));
    }
}
