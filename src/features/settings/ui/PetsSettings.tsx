import { useEffect, useMemo, useState } from "react";
import { SecondaryButton } from "../../../shared/ui/SecondaryButton";
import {
  deleteCustomPet,
  effectivePets,
  loadCustomPets,
  loadHiddenPets,
  restoreHiddenPets,
  saveCustomPet,
  setPetHidden,
  subscribePets,
  validateCustomPet,
} from "../../projects/model/customPets";
import { MASCOT_GRID, mascotPath } from "../../projects/model/projectMascots";
import { ProjectMascot } from "../../projects/ui/ProjectMascot";
import { useLocale } from "../../../shared/lib/locale";

const EMPTY_FRAME = [
  "........",
  "........",
  "........",
  "........",
  "........",
  "........",
  "........",
  "........",
];

function FramePreview({
  rows,
  className,
}: {
  rows: string[];
  className?: string;
}) {
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${MASCOT_GRID} ${MASCOT_GRID}`}
      shapeRendering="crispEdges"
      fill="currentColor"
      className={className ?? "size-8"}
    >
      <path d={mascotPath(rows)} />
    </svg>
  );
}

function PixelEditor({
  frame,
  onChange,
}: {
  frame: string[];
  onChange: (next: string[]) => void;
}) {
  const { t } = useLocale();
  const toggle = (y: number, x: number) => {
    const next = frame.map((row, rowIndex) =>
      rowIndex !== y
        ? row
        : row
            .split("")
            .map((cell, cellIndex) =>
              cellIndex === x ? (cell === "#" ? "." : "#") : cell,
            )
            .join(""),
    );
    onChange(next);
  };
  return (
    <div
      role="group"
      aria-label={t("settings.appearance.pets.pixel_editor")}
      className="grid shrink-0 grid-cols-8 gap-px rounded-md border border-content/10 bg-content/5 p-1"
    >
      {frame.map((row, y) =>
        row.split("").map((cell, x) => (
          <button
            key={`${y}-${x}`}
            type="button"
            aria-label={t("settings.appearance.pets.pixel_aria", {
              row: y + 1,
              column: x + 1,
              state: t(
                cell === "#"
                  ? "settings.appearance.pets.pixel_filled"
                  : "settings.appearance.pets.pixel_empty",
              ),
            })}
            aria-pressed={cell === "#"}
            onClick={() => toggle(y, x)}
            className={`size-6 rounded-[2px] transition-colors ${
              cell === "#"
                ? "bg-content/80"
                : "bg-content/10 hover:bg-content/20"
            }`}
          />
        )),
      )}
    </div>
  );
}

function PetCreator({ taken }: { taken: ReadonlySet<string> }) {
  const [name, setName] = useState("");
  const [rest, setRest] = useState<string[]>(EMPTY_FRAME);
  const [talk, setTalk] = useState<string[]>(EMPTY_FRAME);
  const [frame, setFrame] = useState<"rest" | "talk">("rest");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const { t } = useLocale();

  const onSave = () => {
    const pet = validateCustomPet({ name, rest, talk }, taken);
    if (!pet) {
      setError(t("settings.appearance.pets.error_invalid"));
      setSaved(false);
      return;
    }
    if (!saveCustomPet(pet)) {
      setError(t("settings.appearance.pets.error_save"));
      setSaved(false);
      return;
    }
    setName("");
    setRest(EMPTY_FRAME);
    setTalk(EMPTY_FRAME);
    setError(null);
    setSaved(true);
  };

  return (
    <div className="border-b border-content/10 px-4 py-4 last:border-b-0">
      <div className="text-sm font-medium text-content">
        {t("settings.appearance.pets.add_title")}
      </div>
      <p className="mt-1 text-[12px] leading-relaxed text-content/60">
        {t("settings.appearance.pets.add_description")}
      </p>
      <div className="mt-4 flex flex-wrap items-start gap-4">
        <PixelEditor
          frame={frame === "rest" ? rest : talk}
          onChange={frame === "rest" ? setRest : setTalk}
        />
        <div className="flex min-w-48 flex-1 flex-col gap-2">
          <div
            className="flex gap-1"
            role="group"
            aria-label={t("settings.appearance.pets.frame_group")}
          >
            {(["rest", "talk"] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={frame === value}
                onClick={() => setFrame(value)}
                className={`rounded-md px-2 py-1 text-[12px] capitalize ${
                  frame === value
                    ? "bg-content/10 text-content"
                    : "text-content/50 hover:text-content"
                }`}
              >
                {t(
                  value === "rest"
                    ? "settings.appearance.pets.frame_rest"
                    : "settings.appearance.pets.frame_talk",
                )}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <div className="grid size-12 place-items-center rounded-md border border-content/10 bg-content/5">
              <FramePreview
                rows={frame === "rest" ? rest : talk}
                className="size-9 text-content/80"
              />
            </div>
            <span className="text-[11px] text-content/45">
              {t("settings.appearance.pets.preview")}
            </span>
          </div>
          <label className="flex h-8 w-48 max-w-full items-center rounded-md border border-content/15 px-2 focus-within:border-content/20">
            <input
              value={name}
              onChange={(event) => setName(event.currentTarget.value)}
              placeholder={t("settings.appearance.pets.name_placeholder")}
              aria-label={t("settings.appearance.pets.name_aria")}
              spellCheck={false}
              autoCorrect="off"
              autoComplete="off"
              className="min-w-0 flex-1 bg-transparent text-[12px] text-content  placeholder:text-content/35"
            />
          </label>
          <div className="flex items-center gap-2">
            <SecondaryButton onClick={onSave}>
              {t("settings.appearance.pets.save")}
            </SecondaryButton>
            {saved ? (
              <span role="status" className="text-[12px] text-content/50">
                {t("settings.appearance.pets.saved")}
              </span>
            ) : null}
          </div>
          {error ? (
            <p role="alert" className="text-[12px] text-red-400/90">
              {error}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function PetsSettings() {
  const [revision, setRevision] = useState(0);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const { t } = useLocale();
  useEffect(() => subscribePets(() => setRevision((value) => value + 1)), []);

  const pets = useMemo(() => effectivePets(), [revision]);
  const customs = useMemo(() => loadCustomPets(), [revision]);
  const hidden = useMemo(() => loadHiddenPets(), [revision]);
  const customNames = useMemo(
    () => new Set(customs.map((pet) => pet.name)),
    [customs],
  );
  const taken = useMemo(() => {
    const names = new Set<string>();
    for (const pet of effectivePets()) names.add(pet.name);
    for (const name of loadHiddenPets()) names.add(name);
    return names;
  }, [revision]);

  const onDelete = (name: string) => {
    if (confirmDelete !== name) {
      setConfirmDelete(name);
      return;
    }
    setConfirmDelete(null);
    deleteCustomPet(name);
  };

  return (
    <>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(96px,1fr))] gap-4 border-b border-content/10 p-4 last:border-b-0">
        {pets.map((pet) => {
          const custom = customNames.has(pet.name);
          const confirming = confirmDelete === pet.name;
          return (
            <div
              key={pet.name}
              className="flex flex-col items-center gap-1 rounded-lg border border-content/15 px-2 py-4"
            >
              <ProjectMascot
                project=""
                name={pet.name}
                className="size-8 text-content/80"
              />
              <span className="max-w-full truncate text-xs font-medium text-content/60">
                {pet.name}
              </span>
              {custom ? (
                <button
                  type="button"
                  onClick={() => onDelete(pet.name)}
                  className={`rounded px-2 py-1 text-xs ${
                    confirming
                      ? "bg-red-500/20 text-red-300"
                      : "text-content/60 hover:bg-content/10 hover:text-content"
                  }`}
                >
                  {confirming
                    ? t("settings.appearance.pets.confirm")
                    : t("settings.appearance.pets.delete")}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setPetHidden(pet.name, true)}
                  className="rounded px-2 py-1 text-xs text-content/60 hover:bg-content/10 hover:text-content"
                >
                  {t("settings.appearance.pets.hide")}
                </button>
              )}
            </div>
          );
        })}
      </div>
      {hidden.length ? (
        <div className="border-b border-content/10 px-4 py-4 last:border-b-0">
          <div className="flex items-center justify-between gap-2">
            <div className="text-sm font-medium text-content">
              {t("settings.appearance.pets.hidden_title", {
                count: hidden.length,
              })}
            </div>
            <SecondaryButton onClick={() => restoreHiddenPets()}>
              {t("settings.appearance.pets.restore_all")}
            </SecondaryButton>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {hidden.map((name) => (
              <button
                key={name}
                type="button"
                title={t("settings.appearance.pets.show_title", { name })}
                onClick={() => setPetHidden(name, false)}
                className="flex items-center gap-2 rounded-md border border-content/15 px-2 py-1 text-xs text-content/60 opacity-60 hover:opacity-100"
              >
                <ProjectMascot
                  project=""
                  name={name}
                  className="size-4 text-content/60"
                />
                {name}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <PetCreator taken={taken} />
    </>
  );
}
