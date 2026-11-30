//! KWin background blur through the Wayland `ext_background_effect_v1`
//! protocol.
//!
//! GDK owns the Wayland connection and the surface, so instead of opening a
//! second connection this module plugs into the existing one with a "guest"
//! backend and builds protocol objects for GDK's `wl_surface`. KWin applies
//! the blur; the radius stays a KWin setting, there is no per-window value in
//! the protocol. On X11 (or a compositor without the global) this is a no-op.

use std::collections::HashMap;
use std::ffi::c_void;
use std::sync::Mutex;

use crate::error::AppResult;

use gtk::prelude::*;
use tauri::WebviewWindow;
use wayland_client::backend::Backend;
use wayland_client::globals::{registry_queue_init, GlobalList, GlobalListContents};
use wayland_client::protocol::wl_compositor::WlCompositor;
use wayland_client::protocol::wl_region::WlRegion;
use wayland_client::protocol::wl_registry::{self, WlRegistry};
use wayland_client::protocol::wl_surface::WlSurface;
use wayland_client::WEnum;
use wayland_client::{Connection, Dispatch, EventQueue, Proxy, QueueHandle};
use wayland_protocols::ext::background_effect::v1::client::ext_background_effect_manager_v1::{
    Capability, Event as ManagerEvent, ExtBackgroundEffectManagerV1,
};
use wayland_protocols::ext::background_effect::v1::client::ext_background_effect_surface_v1::ExtBackgroundEffectSurfaceV1;

extern "C" {
    fn gdk_wayland_display_get_wl_display(display: *mut c_void) -> *mut c_void;
    fn gdk_wayland_window_get_wl_surface(window: *mut c_void) -> *mut c_void;
}

#[derive(Default)]
struct BlurState {
    blur: bool,
}

impl Dispatch<WlRegistry, GlobalListContents> for BlurState {
    fn event(
        _: &mut Self,
        _: &WlRegistry,
        _: wl_registry::Event,
        _: &GlobalListContents,
        _: &Connection,
        _: &QueueHandle<Self>,
    ) {
    }
}

impl Dispatch<ExtBackgroundEffectManagerV1, ()> for BlurState {
    fn event(
        state: &mut Self,
        _: &ExtBackgroundEffectManagerV1,
        event: ManagerEvent,
        _: &(),
        _: &Connection,
        _: &QueueHandle<Self>,
    ) {
        if let ManagerEvent::Capabilities { flags } = event {
            state.blur = match flags {
                WEnum::Value(flags) => flags.contains(Capability::Blur),
                WEnum::Unknown(bits) => bits & 1 != 0,
            };
        }
    }
}

impl Dispatch<ExtBackgroundEffectSurfaceV1, ()> for BlurState {
    fn event(
        _: &mut Self,
        _: &ExtBackgroundEffectSurfaceV1,
        _: <ExtBackgroundEffectSurfaceV1 as Proxy>::Event,
        _: &(),
        _: &Connection,
        _: &QueueHandle<Self>,
    ) {
    }
}

impl Dispatch<WlCompositor, ()> for BlurState {
    fn event(
        _: &mut Self,
        _: &WlCompositor,
        _: <WlCompositor as Proxy>::Event,
        _: &(),
        _: &Connection,
        _: &QueueHandle<Self>,
    ) {
    }
}

impl Dispatch<WlRegion, ()> for BlurState {
    fn event(
        _: &mut Self,
        _: &WlRegion,
        _: <WlRegion as Proxy>::Event,
        _: &(),
        _: &Connection,
        _: &QueueHandle<Self>,
    ) {
    }
}

/// Everything that has to stay alive for one window's blur to keep working.
struct Blur {
    conn: Connection,
    _queue: EventQueue<BlurState>,
    _globals: GlobalList,
    _manager: ExtBackgroundEffectManagerV1,
    effect: ExtBackgroundEffectSurfaceV1,
}

static BLURS: Mutex<Option<HashMap<String, Blur>>> = Mutex::new(None);

/// Drop the effect for a window that is being destroyed without a disable
/// call. The compositor destroys its surface too, but keeping the guest
/// connection and protocol objects alive would leak one Wayland connection per
/// closed window.
pub fn forget(label: &str) {
    let Ok(mut blurs) = BLURS.lock() else {
        return;
    };
    let Some(blur) = blurs.as_mut().and_then(|windows| windows.remove(label)) else {
        return;
    };
    blur.effect.destroy();
    let _ = blur.conn.flush();
}

/// Must run on the main thread: it touches GTK. Returns whether the effect is
/// active after the call, so the caller can gate transparency on it.
pub fn set(window: &WebviewWindow, enabled: bool) -> AppResult<bool> {
    let mut blurs = BLURS.lock().map_err(|_| "blur state poisoned")?;
    let blurs = blurs.get_or_insert_with(HashMap::new);
    let label = window.label().to_string();

    if !enabled {
        if let Some(blur) = blurs.remove(&label) {
            blur.effect.destroy();
            let _ = blur.conn.flush();
        }
        return Ok(false);
    }

    if blurs.contains_key(&label) {
        return Ok(true);
    }

    let gtk_window = window.gtk_window().map_err(|err| err.to_string())?;
    // A surface that is not on screen yet can accept the object, but KWin
    // drops the effect when it is created before the first map. Refuse early
    // and let the caller retry once the splash is gone.
    if !gtk_window.is_mapped() {
        return Err("window is not mapped yet".into());
    }
    let display = gtk_window.display();
    if display.type_().name() != "GdkWaylandDisplay" {
        return Err("blur needs the Wayland backend".into());
    }
    let gdk_window = gtk_window.window().ok_or("window is not realized")?;

    use gtk::glib::translate::ToGlibPtr;
    let display_ptr: *mut gtk::gdk::ffi::GdkDisplay = display.to_glib_none().0;
    let window_ptr: *mut gtk::gdk::ffi::GdkWindow = gdk_window.to_glib_none().0;
    let display_ptr = display_ptr as *mut c_void;
    let window_ptr = window_ptr as *mut c_void;

    // SAFETY: Arguments are valid for this platform call and no caller memory is retained after return.
    let (wl_display, wl_surface) = unsafe {
        (
            gdk_wayland_display_get_wl_display(display_ptr),
            gdk_wayland_window_get_wl_surface(window_ptr),
        )
    };
    if wl_display.is_null() || wl_surface.is_null() {
        return Err("GDK exposed no Wayland handles".into());
    }

    // SAFETY: both pointers come from the display GDK keeps alive. The guest
    // backend does not close the connection on drop.
    let backend = unsafe { Backend::from_foreign_display(wl_display.cast()) };
    let conn = Connection::from_backend(backend);
    let (globals, mut queue) =
        registry_queue_init::<BlurState>(&conn).map_err(|err| err.to_string())?;
    let queue_handle = queue.handle();
    let manager: ExtBackgroundEffectManagerV1 = globals
        .bind(&queue_handle, 1..=1, ())
        .map_err(|err| err.to_string())?;
    // Advertising the manager is not enough: KWin sends its capability flags
    // when the global is bound. Without the blur bit the effect is a no-op,
    // and claiming success would make the window translucent with no blur.
    let mut state = BlurState::default();
    let _ = queue.roundtrip(&mut state);
    if !state.blur {
        let _ = conn.flush();
        return Ok(false);
    }
    let compositor: WlCompositor = globals
        .bind(&queue_handle, 1..=6, ())
        .map_err(|err| err.to_string())?;

    // SAFETY: the surface belongs to the same display as the connection.
    let surface_id = unsafe {
        wayland_client::backend::ObjectId::from_ptr(WlSurface::interface(), wl_surface.cast())
    }
    .map_err(|err| err.to_string())?;
    let surface = WlSurface::from_id(&conn, surface_id).map_err(|err| err.to_string())?;

    let effect = manager.get_background_effect(&surface, &queue_handle, ());
    // NULL means "remove the effect" here; the initial region is empty. Cover
    // the whole surface and let the compositor clip it. The region is copied
    // by the request, so it can be destroyed right away.
    let region = compositor.create_region(&queue_handle, ());
    region.add(0, 0, 32768, 32768);
    effect.set_blur_region(Some(&region));
    region.destroy();
    conn.flush().map_err(|err| err.to_string())?;

    // The region is double-buffered and only lands on the next surface
    // commit. Let GTK commit it inside its frame clock; committing the
    // surface here, from the guest connection, desyncs WebKit's frame
    // callbacks and freezes the backdrop snapshot behind CSS popovers.
    gtk_window.queue_draw();

    blurs.insert(
        label,
        Blur {
            conn,
            _queue: queue,
            _globals: globals,
            _manager: manager,
            effect,
        },
    );
    Ok(true)
}
