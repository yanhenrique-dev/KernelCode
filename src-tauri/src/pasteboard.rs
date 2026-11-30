//! The webview only sees text on paste. File managers put file URLs on the
//! native clipboard, and screenshot tools put image data there, so pasted
//! files and images are read from the native clipboard instead of the paste
//! event.
//!
//! `wl-paste` is the primary reader because it handles the data-device offer
//! without blocking the UI. When it is missing, GTK reads the same offer on
//! the main thread, which still stays on Wayland. There is deliberately no
//! X11 reader: reading the X clipboard here would open a second, unrelated
//! clipboard under XWayland.

use std::cell::Cell;
use std::rc::Rc;
use std::sync::mpsc;
use std::time::Duration;

use gtk::{gdk, glib};

/// A Wayland clipboard read through the normal data-device offer.
///
/// `wl-paste` reads the offer a focused client is allowed to see.
enum WlPaste {
    /// Bytes of the requested type.
    Got(Vec<u8>),
    /// `wl-paste` ran, and the clipboard has no such type.
    Empty,
    /// Not a Wayland session, or `wl-paste` is not installed.
    Unavailable,
    /// The clipboard could not be read.
    Failed,
}

fn wl_paste(mime: &str) -> WlPaste {
    if std::env::var_os("WAYLAND_DISPLAY").is_none() {
        return WlPaste::Unavailable;
    }
    let mut child = match std::process::Command::new("wl-paste")
        .args(["--no-newline", "--type", mime])
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::null())
        .spawn()
    {
        Ok(child) => child,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return WlPaste::Unavailable,
        Err(_) => return WlPaste::Failed,
    };
    let mut stdout = match child.stdout.take() {
        Some(stdout) => stdout,
        None => {
            // Owning the child on every exit path: dropping it here would leave
            // a running `wl-paste` and then a zombie (R9.4).
            let _ = child.kill();
            let _ = child.wait();
            return WlPaste::Failed;
        }
    };
    let reader = std::thread::spawn(move || {
        let mut buf = Vec::new();
        let mut chunk = [0u8; 16 * 1024];
        loop {
            if buf.len() as u64 > crate::fs::MAX_ATTACHMENT_EMBED_BYTES {
                return Err(());
            }
            match std::io::Read::read(&mut stdout, &mut chunk) {
                Ok(0) => return Ok(buf),
                Ok(n) => buf.extend_from_slice(&chunk[..n]),
                Err(_) => return Err(()),
            }
        }
    });
    let started = std::time::Instant::now();
    loop {
        match child.try_wait() {
            Ok(Some(status)) => {
                let bytes = reader.join().unwrap_or(Err(()));
                return match bytes {
                    Err(()) => WlPaste::Failed,
                    Ok(bytes) if status.success() => WlPaste::Got(bytes),
                    Ok(_) => WlPaste::Empty,
                };
            }
            Ok(None) if started.elapsed() < std::time::Duration::from_secs(2) => {
                std::thread::sleep(std::time::Duration::from_millis(20));
            }
            Ok(None) => {
                let _ = child.kill();
                let _ = child.wait();
                return WlPaste::Failed;
            }
            Err(_) => {
                let _ = child.kill();
                let _ = child.wait();
                return WlPaste::Failed;
            }
        }
    }
}

/// File paths from a `text/uri-list`, skipping comments and non-file URIs.
fn paths_from_uri_list(bytes: &[u8]) -> Vec<String> {
    let text = String::from_utf8_lossy(bytes);
    let paths = text
        .split(['\n', '\r'])
        .map(str::trim)
        .filter(|line| !line.is_empty() && !line.starts_with('#'))
        .filter_map(|line| url::Url::parse(line).ok())
        .filter(|url| url.scheme() == "file")
        .filter_map(|url| url.to_file_path().ok())
        .map(|path| path.to_string_lossy().into_owned())
        .collect();
    clean_clipboard_paths(paths)
}

enum WlPaths {
    Found(Vec<String>),
    Unavailable,
    Failed,
}

fn wayland_file_paths() -> WlPaths {
    match wl_paste("text/uri-list") {
        WlPaste::Got(bytes) => WlPaths::Found(paths_from_uri_list(&bytes)),
        WlPaste::Empty => WlPaths::Found(Vec::new()),
        WlPaste::Unavailable => WlPaths::Unavailable,
        WlPaste::Failed => WlPaths::Failed,
    }
}

/// A clipboard read that either produced data, saw an empty clipboard, or
/// could not answer in time. Empty and failure are separate because a paste
/// with nothing on the clipboard must not look like a broken system.
enum GtkRead<T> {
    Got(T),
    Empty,
    Failed,
}

/// Read the GTK clipboard on the main thread and wait for the answer.
///
/// GTK's clipboard API is main-thread only, and `request_contents` answers
/// asynchronously. A nested main loop plus a timeout keeps a stuck clipboard
/// owner from hanging the paste; the inner timeout is shorter than the outer
/// wait so the failure reported is the clipboard's, not a scheduling delay.
fn read_gtk_clipboard<T, F>(app: &tauri::AppHandle, request: F) -> GtkRead<T>
where
    T: Send + 'static,
    F: FnOnce(&gtk::Clipboard, Box<dyn FnOnce(GtkRead<T>)>) + Send + 'static,
{
    let (sender, receiver) = mpsc::channel();
    let queued = app.run_on_main_thread(move || {
        let clipboard = gtk::Clipboard::get(&gdk::SELECTION_CLIPBOARD);
        let main_loop = glib::MainLoop::new(None, false);
        let finished = Rc::new(Cell::new(false));

        let callback_sender = sender.clone();
        let callback_finished = finished.clone();
        let callback_loop = main_loop.clone();
        let done = Box::new(move |result| {
            if callback_finished.replace(true) {
                return;
            }
            let _ = callback_sender.send(result);
            callback_loop.quit();
        });

        request(&clipboard, done);

        let timeout_sender = sender;
        let timeout_finished = finished.clone();
        let timeout_loop = main_loop.clone();
        glib::timeout_add_local_once(Duration::from_secs(2), move || {
            if timeout_finished.replace(true) {
                return;
            }
            let _ = timeout_sender.send(GtkRead::Failed);
            timeout_loop.quit();
        });

        main_loop.run();
    });
    if queued.is_err() {
        return GtkRead::Failed;
    }
    receiver
        .recv_timeout(Duration::from_secs(5))
        .unwrap_or(GtkRead::Failed)
}

fn gtk_file_paths(app: &tauri::AppHandle) -> GtkRead<Vec<String>> {
    read_gtk_clipboard(app, |clipboard, done| {
        let target = gdk::Atom::intern("text/uri-list");
        clipboard.request_contents(&target, move |_, data| {
            if data.length() < 0 {
                done(GtkRead::Empty);
                return;
            }
            let uris = data.uris();
            if uris.is_empty() {
                done(GtkRead::Empty);
                return;
            }
            let list = uris
                .iter()
                .map(|uri| uri.as_str())
                .collect::<Vec<_>>()
                .join("\r\n");
            done(GtkRead::Got(paths_from_uri_list(list.as_bytes())));
        });
    })
}

/// Paths for files copied in a file manager, empty when it holds none.
///
/// A file manager puts a `text/uri-list` on the clipboard, which a paste
/// event does not surface, so the webview sees nothing to attach.
///
/// An empty clipboard is an empty list, not a failure: only a clipboard that
/// cannot be read at all is an error, so the caller can tell "nothing was
/// copied" from "the clipboard is unreachable" without inspecting a message.
#[tauri::command(async)]
pub fn clipboard_file_paths(app: tauri::AppHandle) -> AppResult<Vec<String>> {
    // A missing uri-list is an empty clipboard. Falling through to X11 would
    // read a different clipboard than the one the user copied from.
    match wayland_file_paths() {
        WlPaths::Found(paths) => return Ok(paths),
        WlPaths::Failed => {
            return Err("The clipboard could not be read on this system.".into());
        }
        WlPaths::Unavailable => {}
    }
    match gtk_file_paths(&app) {
        GtkRead::Got(paths) => Ok(paths),
        GtkRead::Empty => Ok(Vec::new()),
        GtkRead::Failed => Err("The clipboard could not be read on this system.".into()),
    }
}

/// Drop the line terminator a URI list leaves on every path.
///
/// A file manager writes `text/uri-list` CRLF-terminated and arboard splits on
/// `\n` without trimming, so each path arrives as `/home/me/a.pdf\r` and
/// matches no file on disk.
fn clean_clipboard_paths<T: AsRef<std::path::Path>>(paths: Vec<T>) -> Vec<String> {
    paths
        .iter()
        .map(|path| {
            path.as_ref()
                .to_string_lossy()
                .trim_end_matches(['\r', '\n'])
                .to_string()
        })
        .filter(|path| !path.is_empty())
        .collect()
}

/// Read an image off the native clipboard as PNG bytes.
///
/// Screenshot tools put `image/png` on the system clipboard, which the
/// webview's paste event never surfaces as a file, so `clipboardData.files`
/// stays empty and the paste looks like a no-op. This is the fallback for
/// that: callers only reach it when the paste event carried no file, so a
/// clipboard without an image just reports the empty clipboard.
#[tauri::command]
pub async fn clipboard_image(app: tauri::AppHandle) -> AppResult<tauri::ipc::Response> {
    let bytes = tauri::async_runtime::spawn_blocking(move || clipboard_png(&app))
        .await
        .map_err(|e| e.to_string())??;
    Ok(tauri::ipc::Response::new(bytes))
}

/// Bounds the PNG encode, not the decode: GTK has already turned the clipboard
/// bytes into RGBA by the time we see them, so this only rejects an image too
/// large to re-encode. 40 MP covers an 8000x5000 capture.
const MAX_CLIPBOARD_PIXELS: u64 = 40_000_000;

const EMPTY_CLIPBOARD_IMAGE: &str = "The clipboard does not contain an image.";

fn clipboard_png(app: &tauri::AppHandle) -> AppResult<Vec<u8>> {
    match wl_paste("image/png") {
        WlPaste::Got(bytes) if bytes.is_empty() => {
            return Err(EMPTY_CLIPBOARD_IMAGE.into());
        }
        WlPaste::Got(bytes) => return bounded_png(bytes),
        WlPaste::Empty => return Err(EMPTY_CLIPBOARD_IMAGE.into()),
        WlPaste::Failed => {
            return Err("The clipboard could not be read on this system.".into());
        }
        WlPaste::Unavailable => {}
    }
    match gtk_png(app) {
        GtkRead::Got(png) => bounded_png(png),
        GtkRead::Empty => Err(EMPTY_CLIPBOARD_IMAGE.into()),
        GtkRead::Failed => Err("The clipboard could not be read on this system.".into()),
    }
}

fn gtk_png(app: &tauri::AppHandle) -> GtkRead<Vec<u8>> {
    read_gtk_clipboard(app, |clipboard, done| {
        clipboard.request_image(move |_, pixbuf| {
            let Some(pixbuf) = pixbuf else {
                done(GtkRead::Empty);
                return;
            };
            match pixbuf_to_png(pixbuf) {
                Ok(png) => done(GtkRead::Got(png)),
                Err(_) => done(GtkRead::Failed),
            }
        });
    })
}

/// Convert a clipboard pixbuf to the RGBA PNG the composer receives.
///
/// GTK can hand back RGB or RGBA with row padding, so copy row by row instead
/// of trusting the buffer to be tightly packed RGBA.
fn pixbuf_to_png(pixbuf: &gtk::gdk_pixbuf::Pixbuf) -> AppResult<Vec<u8>> {
    if pixbuf.colorspace() != gtk::gdk_pixbuf::Colorspace::Rgb {
        return Err(EMPTY_CLIPBOARD_IMAGE.into());
    }
    let width = u32::try_from(pixbuf.width()).map_err(|_| EMPTY_CLIPBOARD_IMAGE)?;
    let height = u32::try_from(pixbuf.height()).map_err(|_| EMPTY_CLIPBOARD_IMAGE)?;
    let channels = usize::try_from(pixbuf.n_channels()).map_err(|_| EMPTY_CLIPBOARD_IMAGE)?;
    let rowstride = usize::try_from(pixbuf.rowstride()).map_err(|_| EMPTY_CLIPBOARD_IMAGE)?;
    if !matches!(channels, 3 | 4) || width == 0 || height == 0 {
        return Err(EMPTY_CLIPBOARD_IMAGE.into());
    }
    // Enforce the same pixel budget as `encode_png` *before* any size
    // arithmetic or allocation. `u32 * u32 * 4` overflows in release (and
    // panics in debug) for clipboard-supplied dimensions, and allocating
    // before this check lets one oversized image exhaust memory.
    if u64::from(width) * u64::from(height) > MAX_CLIPBOARD_PIXELS {
        return Err("Clipboard image has too many pixels to attach.".into());
    }
    let width_usize = usize::try_from(width).map_err(|_| EMPTY_CLIPBOARD_IMAGE)?;
    let height_usize = usize::try_from(height).map_err(|_| EMPTY_CLIPBOARD_IMAGE)?;
    let row_len = width_usize
        .checked_mul(channels)
        .ok_or("The clipboard image could not be read.")?;
    let pixels = pixbuf.read_pixel_bytes();
    let pixels: &[u8] = pixels.as_ref();
    let needed = (height_usize - 1)
        .checked_mul(rowstride)
        .and_then(|offset| offset.checked_add(row_len))
        .ok_or("The clipboard image could not be read.")?;
    if rowstride < row_len || pixels.len() < needed {
        return Err("The clipboard image could not be read.".into());
    }

    let capacity = width_usize
        .checked_mul(height_usize)
        .and_then(|pixels| pixels.checked_mul(4))
        .ok_or("The clipboard image could not be read.")?;
    let mut rgba = Vec::with_capacity(capacity);
    for row in 0..height_usize {
        let start = row * rowstride;
        let data = &pixels[start..start + row_len];
        if channels == 4 {
            rgba.extend_from_slice(data);
        } else {
            for pixel in data.as_chunks::<3>().0 {
                rgba.extend_from_slice(pixel);
                rgba.push(255);
            }
        }
    }
    encode_png(width, height, &rgba)
}

fn bounded_png(png: Vec<u8>) -> AppResult<Vec<u8>> {
    if png.len() as u64 > crate::fs::MAX_ATTACHMENT_EMBED_BYTES {
        return Err(format!(
            "Clipboard image is too large to attach (maximum {} MB).",
            crate::fs::MAX_ATTACHMENT_EMBED_BYTES / 1024 / 1024
        )
        .into());
    }
    Ok(png)
}

fn encode_png(width: u32, height: u32, rgba: &[u8]) -> AppResult<Vec<u8>> {
    if width == 0 || height == 0 {
        return Err("The clipboard does not contain an image.".into());
    }
    if u64::from(width) * u64::from(height) > MAX_CLIPBOARD_PIXELS {
        return Err("Clipboard image has too many pixels to attach.".into());
    }
    if rgba.len() != width as usize * height as usize * 4 {
        return Err("The clipboard image could not be read.".into());
    }

    // GTK hands back decoded pixels, so the clipboard's original encoding is
    // gone; PNG keeps the screenshot lossless for the harness.
    let mut png = Vec::new();
    {
        let mut encoder = png::Encoder::new(&mut png, width, height);
        encoder.set_color(png::ColorType::Rgba);
        encoder.set_depth(png::BitDepth::Eight);
        let mut writer = encoder.write_header().map_err(|error| error.to_string())?;
        writer
            .write_image_data(rgba)
            .map_err(|error| error.to_string())?;
    }
    Ok(png)
}

#[cfg(test)]
mod path_tests {
    use super::clean_clipboard_paths;
    use super::paths_from_uri_list;

    /// What a file manager leaves behind for a `text/uri-list` entry.
    #[test]
    fn drops_the_carriage_return_a_uri_list_leaves_behind() {
        assert_eq!(
            clean_clipboard_paths(vec![
                "/home/dev/All_BTech_Affiliated_2022_23.pdf\r",
                "/home/dev/notes.md\r\n",
            ]),
            vec![
                "/home/dev/All_BTech_Affiliated_2022_23.pdf".to_string(),
                "/home/dev/notes.md".to_string(),
            ]
        );
    }

    #[test]
    fn keeps_spaces_that_belong_to_the_name() {
        assert_eq!(
            clean_clipboard_paths(vec!["/home/dev/My Report.pdf\r"]),
            vec!["/home/dev/My Report.pdf".to_string()]
        );
    }

    #[test]
    fn reads_a_uri_list_the_wayland_clipboard_publishes() {
        assert_eq!(
            paths_from_uri_list(
                b"file:///home/dev/My%20Report.pdf\r\n# comment\nfile:///home/dev/notes.md\nhttps://example.com/x\n"
            ),
            vec![
                "/home/dev/My Report.pdf".to_string(),
                "/home/dev/notes.md".to_string(),
            ]
        );
    }

    #[test]
    fn drops_empty_entries() {
        assert!(clean_clipboard_paths(vec!["\r", "\n", ""]).is_empty());
    }

    /// The chain a file-manager copy takes: a path with its terminator, through
    /// the cleaner, to something the filesystem can stat. Without the carriage
    /// return trimmed this resolves to nothing.
    #[test]
    fn a_uri_list_line_resolves_to_the_file_it_names() {
        let dir = std::env::temp_dir().join(format!("kernelcode-uri-list-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let file = dir.join("All_BTech_Affiliated_2022_23.pdf");
        std::fs::write(&file, b"%PDF-1.7").unwrap();

        // The URI-list reader strips the `file://` prefix and percent-decodes,
        // then leaves the CRLF terminator attached.
        let from_clipboard = format!("{}\r\n", file.to_string_lossy());
        let infos = crate::fs::inspect_paths(clean_clipboard_paths(vec![from_clipboard]));

        std::fs::remove_dir_all(&dir).ok();
        assert_eq!(
            infos.len(),
            1,
            "a copied file must resolve to an attachment"
        );
        assert_eq!(infos[0].name, "All_BTech_Affiliated_2022_23.pdf");
        assert!(!infos[0].is_dir);
    }
}

#[cfg(test)]
mod png_tests {
    use super::{encode_png, MAX_CLIPBOARD_PIXELS};
    use std::io::Cursor;

    #[test]
    fn encodes_rgba_pixels_as_a_png() {
        let png = encode_png(1, 1, &[10, 20, 30, 255]).unwrap();
        assert_eq!(&png[1..4], b"PNG");
        let reader = png::Decoder::new(Cursor::new(&png)).read_info().unwrap();
        let info = reader.info();
        assert_eq!((info.width, info.height), (1, 1));
    }

    #[test]
    fn keeps_pixels_lossless() {
        let rgba = [0x00, 0x7f, 0xff, 0x80];
        let png = encode_png(1, 1, &rgba).unwrap();
        let mut reader = png::Decoder::new(Cursor::new(&png)).read_info().unwrap();
        let mut out = vec![0; 4];
        reader.next_frame(&mut out).unwrap();
        assert_eq!(out, rgba);
    }

    #[test]
    fn rejects_an_empty_or_malformed_image() {
        assert!(encode_png(0, 1, &[]).is_err());
        assert!(encode_png(1, 1, &[]).is_err());
        assert!(encode_png(2, 2, &[0; 8]).is_err());
    }

    #[test]
    fn rejects_an_image_wide_enough_to_exhaust_memory() {
        let side = (MAX_CLIPBOARD_PIXELS as f64).sqrt() as u32 + 1;
        assert!(encode_png(side, side, &[]).is_err());
    }

    #[test]
    fn flattens_rgb_rows_into_opaque_rgba() {
        use super::pixbuf_to_png;
        use gtk::gdk_pixbuf::{Colorspace, Pixbuf};

        let pixbuf = Pixbuf::new(Colorspace::Rgb, false, 8, 3, 2).unwrap();
        assert_eq!(pixbuf.rowstride(), 12);
        pixbuf.put_pixel(0, 0, 0xff, 0x00, 0x00, 0x00);
        pixbuf.put_pixel(2, 0, 0x00, 0x00, 0xff, 0x00);
        pixbuf.put_pixel(1, 1, 0x80, 0x80, 0x80, 0x00);

        let png = pixbuf_to_png(&pixbuf).unwrap();
        let mut reader = png::Decoder::new(Cursor::new(&png)).read_info().unwrap();
        let mut out = vec![0; 3 * 2 * 4];
        reader.next_frame(&mut out).unwrap();
        assert_eq!(
            out,
            vec![
                0xff, 0x00, 0x00, 0xff, 0x00, 0x00, 0x00, 0xff, 0x00, 0x00, 0xff, 0xff, 0x00, 0x00,
                0x00, 0xff, 0x80, 0x80, 0x80, 0xff, 0x00, 0x00, 0x00, 0xff,
            ]
        );
    }
}
use crate::error::AppResult;
