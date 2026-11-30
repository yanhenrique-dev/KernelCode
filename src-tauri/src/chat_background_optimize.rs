//! Native optimization of imported chat backgrounds.
//!
//! The webview used to decode and re-encode up to 64 MP on its main thread.
//! Here the source stays a path: header checks happen before any pixel is
//! allocated, large images are downscaled right after decoding, and the
//! original bytes win whenever WebP cannot beat them.

use std::io::Cursor;

use image::metadata::Orientation;
use image::{DynamicImage, ImageDecoder as _, ImageReader};
use webp::Encoder as WebpEncoder;

use crate::chat_background_import::{validate_image, MAX_BACKGROUND_PIXELS};
use crate::error::{AppError, AppResult};

/// Longest side kept in the stored background.
pub(crate) const MAX_SIDE: u32 = 4096;
/// Lossy WebP quality, matching the 0.85 the webview used.
const WEBP_QUALITY: f32 = 85.0;

#[derive(Debug)]
pub(crate) struct Optimized {
    pub(crate) bytes: Vec<u8>,
}

/// Returns `None` when the original bytes should be kept unchanged.
pub(crate) fn optimize(bytes: &[u8]) -> AppResult<Option<Optimized>> {
    let info = validate_image(bytes)?;
    // Animated GIF/WebP must keep every frame, and other formats are out of
    // scope for this first cut: copy them byte for byte.
    if info.format != "png" && info.format != "jpeg" {
        return Ok(None);
    }

    // Header-only dimensions first, so an absurd image is rejected before a
    // single decoded pixel is allocated.
    let dimensions = ImageReader::new(Cursor::new(bytes))
        .with_guessed_format()
        .map_err(|error| format!("Could not read the background: {error}"))?
        .into_dimensions()
        .map_err(|error| format!("Could not read the background size: {error}"))?;
    if u64::from(dimensions.0) * u64::from(dimensions.1) > MAX_BACKGROUND_PIXELS {
        return Err(AppError::from(format!(
            "The image is too large ({} megapixels, maximum {}).",
            (u64::from(dimensions.0) * u64::from(dimensions.1)) / 1_000_000,
            MAX_BACKGROUND_PIXELS / 1_000_000
        )));
    }

    let reader = ImageReader::new(Cursor::new(bytes))
        .with_guessed_format()
        .map_err(|error| format!("Could not read the background: {error}"))?;
    let mut decoder = reader
        .into_decoder()
        .map_err(|error| format!("Could not decode the background: {error}"))?;
    let orientation = decoder.orientation().unwrap_or(Orientation::NoTransforms);
    let mut image = DynamicImage::from_decoder(decoder)
        .map_err(|error| format!("Could not decode the background: {error}"))?;
    image.apply_orientation(orientation);
    // Downscale immediately: keeping the full 64 MP buffer alive through the
    // WebP encode would waste memory on an 8 GB machine.
    if image.width() > MAX_SIDE || image.height() > MAX_SIDE {
        image = image.thumbnail(MAX_SIDE, MAX_SIDE);
    }

    let (width, height) = (image.width(), image.height());
    let memory = if let Some(rgb) = image.as_rgb8() {
        WebpEncoder::from_rgb(rgb.as_raw(), width, height).encode(WEBP_QUALITY)
    } else if let Some(rgba) = image.as_rgba8() {
        WebpEncoder::from_rgba(rgba.as_raw(), width, height).encode(WEBP_QUALITY)
    } else {
        let rgba = image.to_rgba8();
        WebpEncoder::from_rgba(rgba.as_raw(), width, height).encode(WEBP_QUALITY)
    };
    let encoded = memory.to_vec();
    if encoded.len() < bytes.len() {
        Ok(Some(Optimized { bytes: encoded }))
    } else {
        // Never grow the file, and never claim a lossy re-encode helped.
        Ok(None)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const LARGE_PNG: &[u8] = include_bytes!("../tests/fixtures/background-large.png");
    const ORIENTED_JPEG: &[u8] = include_bytes!("../tests/fixtures/background-oriented.jpg");
    const SMALL_PNG: &[u8] = include_bytes!("../tests/fixtures/background-small.png");
    const ANIMATED_GIF: &[u8] = include_bytes!("../tests/fixtures/animated.gif");
    const ANIMATED_WEBP: &[u8] = include_bytes!("../tests/fixtures/animated.webp");
    const CORRUPT: &[u8] = include_bytes!("../tests/fixtures/corrupt.bin");

    fn dimensions(bytes: &[u8]) -> (u32, u32) {
        ImageReader::new(Cursor::new(bytes))
            .with_guessed_format()
            .unwrap()
            .into_dimensions()
            .unwrap()
    }

    #[test]
    fn a_large_png_is_downscaled_and_shrinks() {
        let optimized = optimize(LARGE_PNG).unwrap().expect("webp output");
        let (width, height) = dimensions(&optimized.bytes);
        assert_eq!(width, MAX_SIDE, "the longest side is capped");
        assert!(
            height < width && height > 0,
            "aspect ratio is kept: {width}x{height}"
        );
        assert!(optimized.bytes.len() < LARGE_PNG.len());
        assert_eq!(&optimized.bytes[..4], b"RIFF");
        assert_eq!(&optimized.bytes[8..12], b"WEBP");
    }

    #[test]
    fn jpeg_exif_orientation_is_preserved() {
        let optimized = optimize(ORIENTED_JPEG).unwrap().expect("webp output");
        let (width, height) = dimensions(&optimized.bytes);
        assert!(
            height > width,
            "EXIF orientation 6 turns 5000x3000 into portrait, got {width}x{height}"
        );
        assert!(height <= MAX_SIDE);
        assert!(optimized.bytes.len() < ORIENTED_JPEG.len());
    }

    #[test]
    fn animated_gif_and_webp_pass_through_byte_for_byte() {
        assert!(optimize(ANIMATED_GIF).unwrap().is_none());
        assert!(optimize(ANIMATED_WEBP).unwrap().is_none());
    }

    #[test]
    fn a_small_image_never_grows() {
        let size = optimize(SMALL_PNG)
            .unwrap()
            .map(|optimized| optimized.bytes.len())
            .unwrap_or(SMALL_PNG.len());
        assert!(size <= SMALL_PNG.len());
    }

    #[test]
    fn a_corrupt_source_returns_a_clear_error() {
        let error = optimize(CORRUPT).unwrap_err();
        assert!(
            error.to_string().contains("Background must be"),
            "unexpected error: {error}"
        );
    }
}
