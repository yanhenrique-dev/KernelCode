/** Short, human label for the selected image's container format. */
export function imageFormatLabel(name: string): string {
  const dot = name.lastIndexOf(".");
  if (dot < 0) return "";
  const extension = name.slice(dot + 1).toLowerCase();
  if (extension === "jpg" || extension === "jpeg") return "JPEG";
  if (extension === "webp") return "WebP";
  return extension.toUpperCase();
}

/** Keeps both ends of a long file name, including its extension. */
export function middleEllipsis(name: string, max = 32): string {
  if (name.length <= max) return name;
  const dot = name.lastIndexOf(".");
  const extension = dot > 0 ? name.slice(dot) : "";
  const budget = Math.max(4, max - extension.length - 1);
  const head = Math.ceil(budget / 2);
  const tail = budget - head;
  return `${name.slice(0, head)}…${name.slice(name.length - extension.length - tail)}`;
}
