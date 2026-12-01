const IMAGE_EXTENSIONS = new Set([
  "png",
  "jpg",
  "jpeg",
  "webp",
  "gif",
  "avif",
  "bmp",
]);

const PATH_SEPARATOR = /[\\/]/;
const HASH_REFERENCE = /^hash:([0-9a-f]{64})$/;
export const HASH_KEY = /^[0-9a-f]{64}$/;

export function isSupportedImageExtension(value: string): boolean {
  return IMAGE_EXTENSIONS.has(value);
}

export function imageExtension(path: string): string | null {
  const name = path.split(PATH_SEPARATOR).pop() ?? "";
  const dot = name.lastIndexOf(".");
  const extension = dot >= 0 ? name.slice(dot + 1).toLowerCase() : "";
  return IMAGE_EXTENSIONS.has(extension) ? extension : null;
}

export function hashReference(path: string): string | null {
  const match = HASH_REFERENCE.exec(path);
  return match ? match[1] : null;
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export function base64FromBytes(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
}

export function bytesFromBase64(data: string): Uint8Array {
  return Uint8Array.from(atob(data), (char) => char.charCodeAt(0));
}
