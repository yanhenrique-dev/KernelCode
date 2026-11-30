/**
 * ANSI control sequences found in captured command output. Terminals render
 * these; a `<pre>` or a copy action would show the escapes as garbage, so the
 * text strips them first. Covers SGR/CSI (`ESC [ ... m`) and OSC titles
 * (`ESC ] ... BEL | ST`), plus their 8-bit C1 equivalents (0x9B for CSI,
 * 0x9D for OSC, 0x9C for ST). CSI parameter bytes are the ECMA-48 range
 * 0x30-0x3F, which includes the colon-separated 24-bit colour form
 * (`38:2:...`) and private markers such as `?25`.
 */
const ANSI_PATTERN =
  // eslint-disable-next-line no-control-regex -- matching control characters is the job
  /(?:\u001b\[|\u009b)[0-9:;<=>?]*[ -/]*[@-~]|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)|\u009d[^\u0007\u001b\u009c]*(?:\u0007|\u009c)/g;

export function stripAnsi(text: string): string {
  return text.replace(ANSI_PATTERN, "");
}
