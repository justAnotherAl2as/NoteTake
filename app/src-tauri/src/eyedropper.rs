//! Picks a color from anywhere on the screen (Windows only).
//!
//! While picking, low-level mouse and keyboard hooks wait for one click. The click is swallowed, so it does
//! not reach the window below, and the pixel under it is read. Esc or a right-click cancels. Picking also
//! stops by itself after 30 seconds, so the hooks can never stay installed.

/// A color as "#rrggbb".
pub type Hex = String;

#[cfg(windows)]
mod windows {
    use super::Hex;
    use std::cell::{Cell, RefCell};
    use std::ptr::null_mut;
    use std::sync::atomic::{AtomicBool, Ordering};
    use windows_sys::Win32::Foundation::{LPARAM, LRESULT, POINT, WPARAM};
    use windows_sys::Win32::Graphics::Gdi::{CLR_INVALID, GetDC, GetPixel, ReleaseDC};
    use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::VK_ESCAPE;
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        CallNextHookEx, GetCursorPos, GetMessageW, HC_ACTION, KBDLLHOOKSTRUCT, KillTimer, MSG, MSLLHOOKSTRUCT,
        PostQuitMessage, SetTimer, SetWindowsHookExW, UnhookWindowsHookEx, WH_KEYBOARD_LL, WH_MOUSE_LL,
        WM_KEYDOWN, WM_LBUTTONDOWN, WM_LBUTTONUP, WM_RBUTTONDOWN, WM_RBUTTONUP, WM_TIMER,
    };

    const TIME_LIMIT_MS: u32 = 30_000;
    static PICKING: AtomicBool = AtomicBool::new(false);

    thread_local! {
        // Hooks run on the thread that installed them, so thread-local state is enough.
        static PICKED: RefCell<Option<Hex>> = const { RefCell::new(None) };
        /// After a press is swallowed, its release is swallowed too, then picking ends.
        static WAITING_FOR: Cell<Option<u32>> = const { Cell::new(None) };
    }

    fn pixel(point: POINT) -> Option<Hex> {
        // SAFETY: the screen device context is released right after reading one pixel.
        let color = unsafe {
            let screen = GetDC(null_mut());
            let color = GetPixel(screen, point.x, point.y);
            ReleaseDC(null_mut(), screen);
            color
        };
        // COLORREF is 0x00bbggrr.
        (color != CLR_INVALID)
            .then(|| format!("#{:02x}{:02x}{:02x}", color & 0xff, (color >> 8) & 0xff, (color >> 16) & 0xff))
    }

    /// The color under the mouse right now, for a live preview.
    pub fn color_at_cursor() -> Option<Hex> {
        let mut point = POINT { x: 0, y: 0 };
        // SAFETY: point is a valid, writable POINT.
        if unsafe { GetCursorPos(&mut point) } == 0 {
            return None;
        }
        pixel(point)
    }

    unsafe extern "system" fn on_mouse(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
        if code == HC_ACTION as i32 {
            let message = wparam as u32;
            if WAITING_FOR.get() == Some(message) {
                WAITING_FOR.set(None);
                // SAFETY: ends this thread's own message loop.
                unsafe { PostQuitMessage(0) };
                return 1;
            }
            if WAITING_FOR.get().is_none() && (message == WM_LBUTTONDOWN || message == WM_RBUTTONDOWN) {
                if message == WM_LBUTTONDOWN {
                    // SAFETY: for WH_MOUSE_LL, lparam points to an MSLLHOOKSTRUCT.
                    let point = unsafe { (*(lparam as *const MSLLHOOKSTRUCT)).pt };
                    PICKED.replace(pixel(point));
                }
                WAITING_FOR.set(Some(if message == WM_LBUTTONDOWN { WM_LBUTTONUP } else { WM_RBUTTONUP }));
                return 1;
            }
        }
        // SAFETY: passes the event on unchanged.
        unsafe { CallNextHookEx(null_mut(), code, wparam, lparam) }
    }

    unsafe extern "system" fn on_key(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
        // SAFETY: for WH_KEYBOARD_LL, lparam points to a KBDLLHOOKSTRUCT.
        if code == HC_ACTION as i32 && wparam as u32 == WM_KEYDOWN
            && unsafe { (*(lparam as *const KBDLLHOOKSTRUCT)).vkCode } == VK_ESCAPE as u32
        {
            PICKED.replace(None);
            // SAFETY: ends this thread's own message loop.
            unsafe { PostQuitMessage(0) };
            return 1;
        }
        // SAFETY: passes the event on unchanged.
        unsafe { CallNextHookEx(null_mut(), code, wparam, lparam) }
    }

    /// Blocks until the user clicks (Some color), or cancels or runs out of time (None).
    pub fn pick() -> Result<Option<Hex>, String> {
        if PICKING.swap(true, Ordering::SeqCst) {
            return Err("Already picking a color.".into());
        }
        PICKED.replace(None);
        WAITING_FOR.set(None);
        // SAFETY: the hooks and the timer are created and removed on this thread, which runs the message loop
        // the hooks need.
        let installed = unsafe {
            let module = GetModuleHandleW(std::ptr::null());
            let mouse = SetWindowsHookExW(WH_MOUSE_LL, Some(on_mouse), module, 0);
            let keys = SetWindowsHookExW(WH_KEYBOARD_LL, Some(on_key), module, 0);
            let timer = SetTimer(null_mut(), 0, TIME_LIMIT_MS, None);
            if !mouse.is_null() && !keys.is_null() {
                let mut message: MSG = std::mem::zeroed();
                while GetMessageW(&mut message, null_mut(), 0, 0) > 0 && message.message != WM_TIMER {}
            }
            for hook in [mouse, keys] {
                if !hook.is_null() {
                    UnhookWindowsHookEx(hook);
                }
            }
            KillTimer(null_mut(), timer);
            !mouse.is_null() && !keys.is_null()
        };
        PICKING.store(false, Ordering::SeqCst);
        if installed { Ok(PICKED.take()) } else { Err("Windows did not allow watching the mouse.".into()) }
    }
}

#[cfg(windows)]
pub use windows::{color_at_cursor, pick};

#[cfg(not(windows))]
pub fn color_at_cursor() -> Option<Hex> {
    None
}

#[cfg(not(windows))]
pub fn pick() -> Result<Option<Hex>, String> {
    Err("Picking from the screen only works on Windows so far.".into())
}
