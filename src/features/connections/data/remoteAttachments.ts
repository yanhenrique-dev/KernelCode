import { invokeCommand } from "../../../platform/tauri/commands";
import { loadLocale, t as translate } from "../../../shared/lib/locale";
import type { Attachment } from "../../sessions/model/session";
import type { RemoteAttachment } from "../model/protocol";
import { remoteRequest } from "../model/connections";

const tr = (
  key: Parameters<typeof translate>[1],
  vars?: Record<string, string | number>,
) => translate(loadLocale(), key, vars);

const MAX_BYTES = 20 * 1024 * 1024;
// Keep each request well below the host's 4 MiB JSON limit.
const CHUNK_CHARS = 4 * Math.floor((512 * 1024) / 3);

export async function uploadRemoteAttachments(
  machineId: string,
  attachments: Attachment[],
): Promise<RemoteAttachment[]> {
  if (attachments.length > 20)
    throw new Error(tr("conn.err_attachment_count"));
  const uploaded: RemoteAttachment[] = [];
  for (const file of attachments) {
    if (file.size > MAX_BYTES)
      throw new Error(
        tr("conn.err_attachment_too_large", { name: file.name }),
      );
    const data =
      file.data ??
      (file.path
        ? await invokeCommand("read_file_base64", { path: file.path })
        : undefined);
    // The typed bridge promises a string, but a failed native read can still
    // hand back null at runtime; fail with the localized error instead of a
    // TypeError on `data.length`.
    if (typeof data !== "string")
      throw new Error(tr("conn.err_attachment_read", { name: file.name }));
    let offset = 0;
    if (data.length === 0) {
      await remoteRequest(machineId, "attachments.upload", {
        id: file.id,
        offset: 0,
        size: file.size,
        data: "",
      });
    }
    for (let index = 0; index < data.length; index += CHUNK_CHARS) {
      const chunk = data.slice(index, index + CHUNK_CHARS);
      const reply = await remoteRequest<{ offset: number }>(
        machineId,
        "attachments.upload",
        {
          id: file.id,
          offset,
          size: file.size,
          data: chunk,
        },
      );
      offset = reply.offset;
    }
    if (offset !== file.size)
      throw new Error(tr("conn.err_attachment_upload", { name: file.name }));
    uploaded.push({
      id: file.id,
      name: file.name,
      mimeType: file.mimeType,
      kind: file.kind,
      size: file.size,
    });
  }
  return uploaded;
}
