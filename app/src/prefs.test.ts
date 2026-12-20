import assert from "node:assert/strict";
import test from "node:test";
import { LANGUAGES, setLanguage, systemLanguage, t, type Strings } from "./i18n.ts";
import { readPrefs, writePrefs } from "./prefs.ts";

test("the system language is used until the user picks one", () => {
  assert.equal(systemLanguage(["de-AT", "en-US"]), "de");
  assert.equal(systemLanguage(["fr-FR", "de-DE"]), "de");
  assert.equal(systemLanguage(["fr-FR"]), "en");
  assert.deepEqual(readPrefs(null, ["de-DE"]).prefs, { language: "de", theme: "system" });
});

test("damaged or unknown settings fall back to the defaults", () => {
  for (const text of ["not json", "[1,2]", "null", '"dark"']) {
    assert.deepEqual(readPrefs(text, ["en-GB"]).prefs, { language: "en", theme: "system" }, text);
  }
  assert.deepEqual(readPrefs('{"language":"fr","theme":"purple"}', ["en"]).prefs, { language: "en", theme: "system" });
  assert.deepEqual(readPrefs('{"language":"de","theme":"dark"}', ["en"]).prefs, { language: "de", theme: "dark" });
});

test("saving settings keeps fields a newer version added", () => {
  const { stored } = readPrefs('{"language":"en","fontScale":1.2}', ["en"]);
  const written = JSON.parse(writePrefs(stored, { language: "de", theme: "light" }));
  assert.deepEqual(written, { language: "de", fontScale: 1.2, theme: "light" });
});

test("every language has every text, of the same kind", () => {
  setLanguage("en");
  const english = { ...t } as Record<keyof Strings, unknown>;
  for (const language of LANGUAGES) {
    setLanguage(language);
    const other = t as Record<keyof Strings, unknown>;
    assert.deepEqual(Object.keys(other).sort(), Object.keys(english).sort(), language);
    for (const key of Object.keys(english) as (keyof Strings)[]) {
      assert.equal(typeof other[key], typeof english[key], `${language}.${key}`);
      if (typeof other[key] === "string") assert.ok((other[key] as string).trim(), `${language}.${key} is empty`);
      else assert.equal((other[key] as () => string).length, (english[key] as () => string).length, `${language}.${key}`);
    }
  }
  setLanguage("de");
  assert.equal(t.pageOf(2, 5), "Seite 2 von 5");
  setLanguage("en");
});
