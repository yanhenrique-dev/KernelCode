/**
 * Compatibility surface for callers that still import the auth helpers from
 * their old module name. The implementation lives in `auth`.
 */
export {
  harnessLoginArgs,
  isHarnessAuthError,
  supportsHarnessLogin,
} from "./auth";
