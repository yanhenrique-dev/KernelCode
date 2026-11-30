use std::io::Read;
use std::path::Path;

use crate::error::AppResult;

pub const MAX_BACKGROUND_BYTES: u64 = 25 * 1024 * 1024;
pub const MAX_BACKGROUND_PIXELS: u64 = 64_000_000;
const MAX_HEADER_BYTES: u64 = 1024 * 1024;

fn validate_image_size(len: u64) -> AppResult<()> {
    if len > MAX_BACKGROUND_BYTES {
        return Err(format!(
            "Background is too large (maximum {} MB).",
            MAX_BACKGROUND_BYTES / 1024 / 1024
        )
        .into());
    }
    Ok(())
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize)]
pub struct ImageInfo {
    pub format: &'static str,
    pub extension: &'static str,
    pub width: u32,
    pub height: u32,
}

impl ImageInfo {
    fn check(
        format: &'static str,
        extension: &'static str,
        width: u32,
        height: u32,
    ) -> AppResult<Self> {
        if width == 0 || height == 0 {
            return Err("The image has no pixels.".into());
        }
        let pixels = u64::from(width) * u64::from(height);
        if pixels > MAX_BACKGROUND_PIXELS {
            return Err(format!(
                "The image is too large ({} megapixels, maximum {}).",
                pixels / 1_000_000,
                MAX_BACKGROUND_PIXELS / 1_000_000
            )
            .into());
        }
        Ok(Self {
            format,
            extension,
            width,
            height,
        })
    }
}

fn be_u32(bytes: &[u8], at: usize) -> Option<u32> {
    let slice = bytes.get(at..at + 4)?;
    Some(u32::from_be_bytes([slice[0], slice[1], slice[2], slice[3]]))
}

fn be_u16(bytes: &[u8], at: usize) -> Option<u16> {
    let slice = bytes.get(at..at + 2)?;
    Some(u16::from_be_bytes([slice[0], slice[1]]))
}

fn le_u16(bytes: &[u8], at: usize) -> Option<u16> {
    let slice = bytes.get(at..at + 2)?;
    Some(u16::from_le_bytes([slice[0], slice[1]]))
}

fn le_u24(bytes: &[u8], at: usize) -> Option<u32> {
    let slice = bytes.get(at..at + 3)?;
    Some(u32::from(slice[0]) | (u32::from(slice[1]) << 8) | (u32::from(slice[2]) << 16))
}

fn le_u32(bytes: &[u8], at: usize) -> Option<u32> {
    let slice = bytes.get(at..at + 4)?;
    Some(u32::from_le_bytes([slice[0], slice[1], slice[2], slice[3]]))
}

fn png(bytes: &[u8]) -> AppResult<ImageInfo> {
    const SIGNATURE: [u8; 8] = [0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a];
    if !bytes.starts_with(&SIGNATURE) {
        return Err("Not a PNG image.".into());
    }
    if bytes.get(12..16) != Some(b"IHDR".as_slice()) {
        return Err("The PNG header is truncated.".into());
    }
    let width = be_u32(bytes, 16).ok_or("The PNG header is truncated.")?;
    let height = be_u32(bytes, 20).ok_or("The PNG header is truncated.")?;
    ImageInfo::check("png", "png", width, height)
}

fn jpeg(bytes: &[u8]) -> AppResult<ImageInfo> {
    if bytes.get(..2) != Some(&[0xff, 0xd8]) {
        return Err("Not a JPEG image.".into());
    }
    let mut at = 2usize;
    while at + 4 <= bytes.len() {
        if bytes[at] != 0xff {
            return Err("The JPEG stream is malformed.".into());
        }
        while bytes.get(at) == Some(&0xff) {
            at += 1;
        }
        let marker = *bytes.get(at).ok_or("The JPEG header is truncated.")?;
        at += 1;
        if marker == 0xd9 || marker == 0xda {
            break;
        }
        if (0xd0..=0xd7).contains(&marker) || marker == 0x01 {
            continue;
        }
        let length = be_u16(bytes, at).ok_or("The JPEG header is truncated.")? as usize;
        if length < 2 || at + length > bytes.len() {
            return Err("The JPEG header is truncated.".into());
        }
        let is_sof = matches!(
            marker,
            0xc0..=0xc3 | 0xc5..=0xc7 | 0xc9..=0xcb | 0xcd..=0xcf
        );
        if is_sof {
            let height = be_u16(bytes, at + 3).ok_or("The JPEG header is truncated.")?;
            let width = be_u16(bytes, at + 5).ok_or("The JPEG header is truncated.")?;
            return ImageInfo::check("jpeg", "jpg", u32::from(width), u32::from(height));
        }
        at += length;
    }
    Err("The JPEG header has no frame size.".into())
}

fn gif(bytes: &[u8]) -> AppResult<ImageInfo> {
    if bytes.get(..6) != Some(b"GIF87a".as_slice()) && bytes.get(..6) != Some(b"GIF89a".as_slice())
    {
        return Err("Not a GIF image.".into());
    }
    let width = le_u16(bytes, 6).ok_or("The GIF header is truncated.")?;
    let height = le_u16(bytes, 8).ok_or("The GIF header is truncated.")?;
    ImageInfo::check("gif", "gif", u32::from(width), u32::from(height))
}

fn webp(bytes: &[u8]) -> AppResult<ImageInfo> {
    if bytes.get(..4) != Some(b"RIFF".as_slice()) || bytes.get(8..12) != Some(b"WEBP".as_slice()) {
        return Err("Not a WebP image.".into());
    }
    let mut at = 12usize;
    for _ in 0..32 {
        let chunk = bytes
            .get(at..at + 4)
            .ok_or("The WebP header is truncated.")?;
        let size = u64::from(le_u32(bytes, at + 4).ok_or("The WebP header is truncated.")?);
        let data = at + 8;
        let end = data
            .checked_add(size as usize)
            .filter(|end| *end <= bytes.len())
            .ok_or("The WebP header is truncated.")?;
        match chunk {
            b"VP8X" => {
                if end < data + 10 {
                    return Err("The WebP header is truncated.".into());
                }
                let width = le_u24(bytes, data + 4).ok_or("The WebP header is truncated.")? + 1;
                let height = le_u24(bytes, data + 7).ok_or("The WebP header is truncated.")? + 1;
                return ImageInfo::check("webp", "webp", width, height);
            }
            b"VP8 " => {
                if end < data + 10 {
                    return Err("The WebP header is truncated.".into());
                }
                if bytes.get(data + 3..data + 6) != Some([0x9d, 0x01, 0x2a].as_slice()) {
                    return Err("The WebP frame header is invalid.".into());
                }
                let width = u32::from(
                    le_u16(bytes, data + 6).ok_or("The WebP header is truncated.")? & 0x3fff,
                );
                let height = u32::from(
                    le_u16(bytes, data + 8).ok_or("The WebP header is truncated.")? & 0x3fff,
                );
                return ImageInfo::check("webp", "webp", width, height);
            }
            b"VP8L" => {
                if end < data + 5 {
                    return Err("The WebP header is truncated.".into());
                }
                if bytes.get(data) != Some(&0x2f) {
                    return Err("The WebP lossless header is invalid.".into());
                }
                let bits = le_u32(bytes, data + 1).ok_or("The WebP header is truncated.")?;
                let width = (bits & 0x3fff) + 1;
                let height = ((bits >> 14) & 0x3fff) + 1;
                return ImageInfo::check("webp", "webp", width, height);
            }
            _ => {
                at = end + ((size as usize) & 1);
            }
        }
    }
    Err("The WebP header has no image size.".into())
}

/// Reads only the header of an image. No pixel is decoded here.
pub fn validate_image(bytes: &[u8]) -> AppResult<ImageInfo> {
    validate_image_size(bytes.len() as u64)?;
    if bytes.starts_with(&[0x89, b'P', b'N', b'G']) {
        png(bytes)
    } else if bytes.starts_with(&[0xff, 0xd8]) {
        jpeg(bytes)
    } else if bytes.starts_with(b"GIF8") {
        gif(bytes)
    } else if bytes.starts_with(b"RIFF") {
        webp(bytes)
    } else {
        Err("Background must be a PNG, JPG, GIF, or WebP image.".into())
    }
}

/// Validates an existing file without loading it whole.
pub fn validate_file(path: &Path) -> AppResult<ImageInfo> {
    let meta = std::fs::metadata(path).map_err(|e| format!("{}: {e}", path.display()))?;
    if !meta.is_file() {
        return Err("Not a file".into());
    }
    validate_image_size(meta.len())?;
    let mut file = std::fs::File::open(path).map_err(|e| e.to_string())?;
    let mut header = Vec::with_capacity(MAX_HEADER_BYTES as usize);
    file.by_ref()
        .take(MAX_HEADER_BYTES)
        .read_to_end(&mut header)
        .map_err(|e| e.to_string())?;
    validate_image(&header)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn png_header(width: u32, height: u32) -> Vec<u8> {
        let mut bytes = vec![0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13];
        bytes.extend_from_slice(b"IHDR");
        bytes.extend_from_slice(&width.to_be_bytes());
        bytes.extend_from_slice(&height.to_be_bytes());
        bytes.extend_from_slice(&[8, 6, 0, 0, 0]);
        bytes
    }

    fn jpeg_header(width: u16, height: u16) -> Vec<u8> {
        let mut bytes = vec![0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10];
        bytes.extend_from_slice(b"JFIF\0");
        bytes.extend_from_slice(&[1, 1, 0, 0, 1, 0, 1, 0, 0]);
        bytes.extend_from_slice(&[0xff, 0xc0, 0x00, 0x11, 8]);
        bytes.extend_from_slice(&height.to_be_bytes());
        bytes.extend_from_slice(&width.to_be_bytes());
        bytes.extend_from_slice(&[3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
        bytes
    }

    fn gif_header(width: u16, height: u16) -> Vec<u8> {
        let mut bytes = Vec::from(*b"GIF89a");
        bytes.extend_from_slice(&width.to_le_bytes());
        bytes.extend_from_slice(&height.to_le_bytes());
        bytes.extend_from_slice(&[0, 0, 0]);
        bytes
    }

    fn webp_header(width: u32, height: u32) -> Vec<u8> {
        let mut bytes = Vec::from(*b"RIFF");
        bytes.extend_from_slice(&0u32.to_le_bytes());
        bytes.extend_from_slice(b"WEBP");
        bytes.extend_from_slice(b"VP8X");
        bytes.extend_from_slice(&10u32.to_le_bytes());
        bytes.extend_from_slice(&[0, 0, 0, 0]);
        bytes.extend_from_slice(&(width - 1).to_le_bytes()[..3]);
        bytes.extend_from_slice(&(height - 1).to_le_bytes()[..3]);
        bytes
    }

    #[test]
    fn reads_the_header_of_every_supported_format() {
        assert_eq!(
            validate_image(&png_header(1920, 1080)).unwrap(),
            ImageInfo {
                format: "png",
                extension: "png",
                width: 1920,
                height: 1080
            }
        );
        assert_eq!(
            validate_image(&jpeg_header(800, 600)).unwrap(),
            ImageInfo {
                format: "jpeg",
                extension: "jpg",
                width: 800,
                height: 600
            }
        );
        assert_eq!(
            validate_image(&gif_header(320, 200)).unwrap(),
            ImageInfo {
                format: "gif",
                extension: "gif",
                width: 320,
                height: 200
            }
        );
        assert_eq!(
            validate_image(&webp_header(2560, 1440)).unwrap(),
            ImageInfo {
                format: "webp",
                extension: "webp",
                width: 2560,
                height: 1440
            }
        );
    }

    #[test]
    fn rejects_fake_and_truncated_headers() {
        assert!(validate_image(b"not an image").is_err());
        assert!(validate_image(&png_header(10, 10)[..20]).is_err());
        assert!(validate_image(&jpeg_header(10, 10)[..12]).is_err());
        assert!(validate_image(&gif_header(10, 10)[..8]).is_err());
        assert!(validate_image(&webp_header(10, 10)[..24]).is_err());
    }

    #[test]
    fn rejects_absurd_dimensions_before_decoding() {
        assert!(validate_image(&png_header(10_000, 10_000)).is_err());
        assert!(validate_image(&jpeg_header(65_000, 65_000)).is_err());
        assert!(validate_image(&gif_header(65_000, 65_000)).is_err());
        assert!(validate_image(&webp_header(9_000, 9_000)).is_err());
        assert!(validate_image(&png_header(0, 10)).is_err());
    }

    #[test]
    fn accepts_the_pixel_limit_and_rejects_one_pixel_more() {
        assert!(validate_image(&png_header(8_000, 8_000)).is_ok());
        assert!(validate_image(&png_header(8_001, 8_000)).is_err());
    }
}
