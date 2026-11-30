# Appearance

KernelCode follows the operating system's light or dark appearance by default. Open **Settings → Appearance** to change the theme, tint, translucency, and the image behind chat panes. Everything on this page is stored locally on the device.

| Dark | Light |
| :-: | :-: |
| ![Dark theme with the project sidebar, new session composer, and usage footer](../assets/appearance-dark.png) | ![Light theme with the project sidebar, new session composer, and usage footer](../assets/appearance-light.png) |
| **Chat background** | **Custom background** |
| ![Chat background with a blurred field behind the new session composer](../assets/appearance-background.jpg) | ![Custom purple chat background behind the new session composer](../assets/appearance-custom.png) |

## Theme

**Theme** has three choices: **System**, **Dark**, and **Light**. System follows the desktop appearance.

Dark and light share the same tint. The **Color** group sets the base hue, saturation, and dark-mode lightness; lightness only moves the dark palette, and zero gives true black. **Accent color** drives the composer send button, your message bubbles, and selected items. **Diff colors** switches between the default palette, a colorblind-safe blue/orange palette, and a high-contrast variant.

**Interface scale** zooms the whole window. The same control is available with `Ctrl+=`, `Ctrl+-`, and `Ctrl+0`. Under **Layout**, the collapsed project rail can stay as a compact icon rail or be hidden completely.

## Workspace themes

**Workspace theme** recolors the inset workspace shell, cards, text, and accent. Each theme ships a dark and a light palette:

Default, Harbor, Moss, Ember, Orchid, Tidepool, Dune, Rosewood, Glacier, Arcade, and Ink.

`Transparent window` belongs to the workspace theme options; on Linux the window stays opaque.

## Translucency and glass

On Wayland with a compositor that supports blur, **Glass** blurs the window background and extends the translucent treatment to the main pane behind sessions and editors. **Sidebar opacity** and **Interface blur** tune the project rail and the glass panes.

Light mode always uses an opaque window, so the translucency controls are off there; the dark-mode values are kept. **Interface blur** is independent from the window background blur and applies inside popovers, notices, pickers, and dialogs.

## Chat background

**Chat background** places an image behind chat panes. It stays on this device. PNG, JPG, GIF, and WebP are accepted.

- **Image**: framing, focal point, zoom, visibility before and after the first message, composer fade, and image adjustments (blur, brightness, contrast, saturation, tint, vignette, and grain).
- **Effects**: a background effect rendered over the image, with its own parameters.
- **Profiles**: save the whole background — image and adjustments — as a profile, then apply, rename, duplicate, export, or import it later. Profiles can switch automatically by theme (light/dark) or by a day/night time window.
- **Preview**: switch between the empty chat, a conversation, and the full image to check the crop before applying.

The background can show on empty sessions only or on every conversation, and can stay still while panes open and close. Use **Restore defaults** in a section to reset it, or **Reset framing** to keep the image and reset only its position.

## Related

- [Linux compatibility](linux-compat.md) covers how WebKitGTK reports the system theme and what changes under X11.
- [Architecture](ARCHITECTURE.md) describes where appearance state lives.
