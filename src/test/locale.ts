/**
 * Tests must not inherit the language of the machine running them. Node reads
 * `navigator.language` from the system locale, so a developer with LANG=pt_BR
 * saw every translated assertion fail while CI stayed green. Pin English here;
 * locale tests that need Portuguese stub `navigator` or set the stored locale.
 * `detectLocale()` also reads `navigator.languages`, so pinning only `language`
 * would still let a Portuguese machine fall back to pt-BR.
 */
if (typeof navigator !== "undefined") {
  Object.defineProperty(navigator, "language", {
    value: "en-US",
    configurable: true,
  });
  Object.defineProperty(navigator, "languages", {
    value: Object.freeze(["en-US"]),
    configurable: true,
  });
}
