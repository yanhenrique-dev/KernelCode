/**
 * Public entry point for saved chat-background profiles.
 *
 * Persistence and normalization live in `profilesStore`, schedules in
 * `profilesSchedule`, and the portable file format in `profilesTransfer`.
 * This facade preserves the module's historical import surface.
 */
export {
  PROFILE_MAX_COUNT,
  PROFILE_MAX_IMAGES,
  PROFILE_MAX_IMAGE_BYTES,
  PROFILE_MAX_JSON_BYTES,
  PROFILE_NAME_MAX_CHARS,
  PROFILES_KEY,
  PROFILES_VERSION,
  PROFILE_SCHEDULE_DEFAULT,
} from "./profilesShared";
export type {
  BackgroundProfile,
  BackgroundProfileSchedule,
  ProfileScheduleMode,
} from "./profilesShared";
export {
  addProfile,
  deleteProfile,
  duplicateProfile,
  loadProfileStore,
  profileBackgroundImagePaths,
  renameProfile,
  saveProfileSchedule,
  saveProfileStore,
} from "./profilesStore";
export {
  isDayTime,
  parseClockTime,
  scheduledProfileId,
} from "./profilesSchedule";
export { saveCurrentAsProfile } from "./profilesCurrent";
export {
  buildProfileExport,
  exportProfileToFile,
  importProfile,
  importProfileFromFile,
  parseProfileExport,
} from "./profilesTransfer";
