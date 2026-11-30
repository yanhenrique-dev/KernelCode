import { useCallback, useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import type { Attachment } from "../model/session";
import { useLocale } from "../../../shared/lib/locale";
import {
  duplicatedAttachments,
  mergeAttachments,
  pickAttachments,
  revokeAttachment,
} from "../model/attachments";
import { harnessSupportsAttachments } from "../model/session";
import { useFileDrop } from "../hooks/useFileDrop";

export function useComposerAttachments({
  harness,
  attachmentsSupported,
  remote,
  initialAttachments,
  attachmentsRef,
  borrowedAttachmentIdsRef,
  draftRevisionRef,
  ref,
  boxRef,
  enabled,
  disabled,
  syncHasValue,
  setPlusOpen,
}: {
  harness: string;
  attachmentsSupported: boolean;
  remote: boolean;
  initialAttachments?: Attachment[];
  attachmentsRef: RefObject<Attachment[]>;
  borrowedAttachmentIdsRef: RefObject<Set<string>>;
  draftRevisionRef: RefObject<number>;
  ref: RefObject<HTMLTextAreaElement | null>;
  boxRef: RefObject<HTMLDivElement | null>;
  enabled: boolean;
  disabled: boolean;
  syncHasValue: (text: string, files: Attachment[]) => void;
  setPlusOpen: (open: boolean) => void;
}) {
  const { t } = useLocale();
  const attachmentLifecycleRef = useRef(0);
  const pasteFlightRef = useRef<Promise<void> | null>(null);
  const pasteGenerationRef = useRef(0);
  const [attachments, setAttachments] = useState<Attachment[]>(
    initialAttachments ?? [],
  );
  const [pasteError, setPasteError] = useState<string | null>(null);
  const [duplicateFlag, setDuplicateFlag] = useState<{
    ids: string[];
    token: number;
  }>({ ids: [], token: 0 });

  useEffect(() => {
    if (duplicateFlag.ids.length === 0) return;
    const timer = setTimeout(
      () => setDuplicateFlag({ ids: [], token: 0 }),
      1550,
    );
    return () => clearTimeout(timer);
  }, [duplicateFlag]);

  const addAttachments = useCallback(
    (incoming: Attachment[]) => {
      if (!harnessSupportsAttachments() || incoming.length === 0) return;
      // The same image pasted twice is a second file with a second id, so the
      // content decides. The tile the copy repeats pulses red; a text error
      // would pull the eye away from the strip.
      const duplicates = duplicatedAttachments(
        attachmentsRef.current,
        incoming,
      );
      const next = mergeAttachments(attachmentsRef.current, incoming);
      attachmentsRef.current = next;
      setAttachments(next);
      if (duplicates.length > 0) {
        setDuplicateFlag((current) => ({
          ids: duplicates.map((file) => file.id),
          token: current.token + 1,
        }));
      }
      setPasteError(null);
      draftRevisionRef.current += 1;
      syncHasValue(ref.current?.value ?? "", next);
      ref.current?.focus();
    },
    [harness, syncHasValue, attachmentsRef, draftRevisionRef, ref],
  );

  // Native listener registration crosses several IPC hops. Keep changing
  // composer callbacks and capabilities out of its subscription dependencies.
  const fileDropStateRef = useRef({
    attachmentsSupported,
    remote,
    addAttachments,
  });
  fileDropStateRef.current = { attachmentsSupported, remote, addAttachments };

  const rememberAttachmentRead = useCallback((work: Promise<void>) => {
    const flight = work.then(
      () => undefined,
      () => undefined,
    );
    const previous = pasteFlightRef.current;
    const joined = previous ? previous.then(() => flight) : flight;
    pasteFlightRef.current = joined;
    void joined.finally(() => {
      if (pasteFlightRef.current === joined) pasteFlightRef.current = null;
    });
  }, []);

  const readDroppedAttachments = useCallback(
    (read: () => Promise<Attachment[]>) => {
      const generation = pasteGenerationRef.current;
      setPasteError(null);
      rememberAttachmentRead(
        read()
          .then((incoming) => {
            if (
              pasteGenerationRef.current !== generation ||
              !fileDropStateRef.current.attachmentsSupported
            ) {
              incoming.forEach(revokeAttachment);
              return;
            }
            if (incoming.length === 0) {
              setPasteError(t("composer.drop_empty"));
              return;
            }
            fileDropStateRef.current.addAttachments(incoming);
          })
          .catch((reason: unknown) => {
            if (pasteGenerationRef.current !== generation) return;
            setPasteError(
              reason instanceof Error ? reason.message : String(reason),
            );
          }),
      );
    },
    [rememberAttachmentRead, t],
  );

  const removeAttachment = useCallback(
    (id: string) => {
      const previous = attachmentsRef.current;
      const removed = previous.find((file) => file.id === id);
      if (removed && !borrowedAttachmentIdsRef.current.delete(removed.id)) {
        revokeAttachment(removed);
      }
      const next = previous.filter((file) => file.id !== id);
      attachmentsRef.current = next;
      draftRevisionRef.current += 1;
      setAttachments(next);
      setPasteError(null);
      syncHasValue(ref.current?.value ?? "", next);
      ref.current?.focus();
    },
    [syncHasValue, attachmentsRef, borrowedAttachmentIdsRef, draftRevisionRef, ref],
  );

  useEffect(() => {
    const lifecycle = ++attachmentLifecycleRef.current;
    return () => {
      queueMicrotask(() => {
        if (attachmentLifecycleRef.current !== lifecycle) return;
        // Do not revoke or clear here: the draft cache (owned by SessionPane)
        // now holds these same attachment objects so moving a split or closing
        // a tab restores the files with the text. The cache revokes them when
        // the draft is discarded or sent.
        pasteGenerationRef.current += 1;
      });
    };
  }, []);

  useEffect(() => {
    if (harnessSupportsAttachments()) return;
    const previous = attachmentsRef.current;
    if (previous.length === 0) return;
    for (const file of previous) {
      if (!borrowedAttachmentIdsRef.current.delete(file.id)) {
        revokeAttachment(file);
      }
    }
    attachmentsRef.current = [];
    setAttachments([]);
    syncHasValue(ref.current?.value ?? "", []);
  }, [harness, syncHasValue, attachmentsRef, borrowedAttachmentIdsRef, ref]);

  const fileDrag = useFileDrop({
    anchor: boxRef,
    enabled: enabled && !disabled,
    state: fileDropStateRef,
    read: readDroppedAttachments,
    onError: setPasteError,
  });

  const attachFromPicker = () => {
    if (!attachmentsSupported) return;
    void pickAttachments().then((files) => {
      addAttachments(files);
      ref.current?.focus();
    });
  };

  const openAttachmentPicker = () => {
    setPlusOpen(false);
    attachFromPicker();
  };
  return {
    attachments,
    setAttachments,
    pasteError,
    setPasteError,
    duplicateFlag,
    addAttachments,
    removeAttachment,
    rememberAttachmentRead,
    pasteFlightRef,
    pasteGenerationRef,
    fileDrag,
    attachFromPicker,
    openAttachmentPicker,
  };
}
