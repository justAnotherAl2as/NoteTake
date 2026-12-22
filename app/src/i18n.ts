// The app's text in every language it offers. To add a language, copy `en`, translate every entry and add it
// to LANGUAGES. TypeScript reports any entry that is missing.

export const LANGUAGES = ["en", "de"] as const;
export type Language = (typeof LANGUAGES)[number];

const en = {
  languageName: "English",

  // Note list
  newNote: "New note",
  notes: "Notes",
  pinned: "Pinned",
  untitled: "Untitled note",
  moreOptions: "More options",
  moreOptionsFor: (name: string) => `More options for ${name}`,
  pin: "Pin to top",
  unpin: "Unpin",
  renameMenu: "Rename…",
  duplicate: "Duplicate",
  deleteMenu: "Delete…",
  about: "About",
  settings: "Settings",

  // Toolbar
  tools: "Tools",
  pen: "Pen",
  highlighter: "Highlighter",
  eraser: "Eraser",
  text: "Text",
  colors: "Colors",
  moreColors: "More colors",
  moreColorsNow: (color: string) => `More colors (now ${color})`,
  black: "Black",
  blue: "Blue",
  red: "Red",
  green: "Green",
  yellow: "Yellow",
  size: "Size",
  penSizeSlider: "Pen size slider",
  textSize: "Text size",
  small: "Small",
  normal: "Normal",
  large: "Large",
  heading: "Heading",
  paper: "Paper",
  blank: "Blank",
  lined: "Lined",
  grid: "Grid",
  undo: "Undo",
  redo: "Redo",
  noteTitle: "Note title",

  // Saving and status
  saving: "Saving...",
  saved: "Saved on this device",
  notSaved: (why: string) => `Not saved: ${why}`,
  couldNotChange: (why: string) => `Could not change the note: ${why}`,
  couldNotCopy: (why: string) => `Could not copy the note: ${why}`,
  couldNotOpen: (why: string) => `Could not open the note: ${why}`,
  couldNotConvert: (names: string) => `Could not convert: ${names}`,
  couldNotRead: (names: string) => `Could not read: ${names}`,
  couldNotOpenNotes: (why: string) => `Could not open your notes: ${why}`,
  couldNotSaveSettings: (why: string) => `Could not save the settings: ${why}`,
  newerFormat: "This note was made by a newer version of NoteTake. Update NoteTake to open it.",
  damaged: "The note file is damaged.",
  copyMade: "Copy made",
  copyName: (name: string) => `${name} (copy)`,
  noteDeleted: "Note deleted",
  newNoteStatus: "New note, saved once you change it",

  // Dialogs
  cancel: "Cancel",
  close: "Close",
  renameTitle: "Rename note",
  name: "Name",
  rename: "Rename",
  deleteTitle: (name: string) => `Delete "${name}"?`,
  deleteMessage: "The note moves to NoteTake's trash folder.",
  delete: "Delete",
  closeUnsavedTitle: "Close without saving?",
  closeUnsavedMessage: "The latest changes could not be saved.",
  closeAnyway: "Close anyway",

  // Pages and text boxes
  page: "Page",
  pageOf: (n: number, total: number) => `Page ${n} of ${total}`,
  addPage: "Add page",
  addPageAfter: "Add page after this one",
  removePage: "Remove page",
  removePageTitle: "Remove this page?",
  removePageMessage: "Everything on it is removed too. You can undo this.",
  textBox: "Text box",
  dragToMove: "Drag to move",
  deleteTextBox: "Delete text box",
  allTextCurrentColor: "Make all text the current color",
  useTextSize: (size: number) => `Use current text size (${size})`,

  // Color picker
  chooseColor: "Choose a color",
  colorWheel: "Color wheel",
  brightness: "Brightness",
  hex: "Hex",
  pickFromScreen: "Pick from screen",
  pickHint: "Click anywhere on the screen. Esc or right-click cancels.",
  recentColors: "Recent colors",
  recentColor: (color: string) => `Recent color ${color}`,

  // Pen details under the pages
  input: "Input:",
  noneYet: "none yet",
  unknown: "unknown",
  pressure: "Pressure:",
  notAPen: "not a pen",
  pointsPerSecond: "Points per second:",
  appDelay: "App delay, screen not included:",

  // About and updates
  licence: "This is free software under the GNU Affero General Public License, version 3. You may share and change it under that licence, as long as you keep the credit to the original author. It comes with no warranty.",
  licenceFiles: "The full terms are in LICENSE.txt and NOTICE.txt in the app's folder, and the licences of the software it uses in THIRD-PARTY-NOTICES.txt. Source code:",
  checkUpdates: "Check for updates",
  checking: "Checking…",
  alreadyChecking: "Already checking.",
  newest: "You have the newest version.",
  updateReady: (version: string) => `NoteTake ${version} is ready`,
  updateMessage: "NoteTake will save your notes, close, install the update and open again.",
  updateNow: "Update now",
  later: "Later",
  offeredAgain: (version: string) => `NoteTake ${version} will be offered again the next time you open NoteTake.`,
  updateNotSaved: "The update was not installed, because your notes could not be saved.",
  installing: "Installing the update.",
  updateFailed: (why: string) => `Could not check for updates: ${why}`,

  // Settings
  language: "Language",
  theme: "Theme",
  themeSystem: "Same as Windows",
  themeSystemWeb: "Same as this device",
  themeLight: "Light",
  themeDark: "Dark",
  settingsNote: "Settings are saved on this device.",

  // Note files and the web editor
  importNote: "Import note…",
  download: "Download",
  downloaded: "Downloaded",
  exportMenu: "Export…",
  exported: "Exported",
  noteFileType: "NoteTake note",
  noteList: "Note list",
  imported: (name: string) => `Imported "${name}"`,
  couldNotImport: (why: string) => `Could not import: ${why}`,
  couldNotDownload: (why: string) => `Could not save the file: ${why}`,
  notANoteFile: "This is not a NoteTake note file.",
  webStatus: "Not saved. Download the note to keep it.",
  deleteMessageWeb: "It is gone for good, unless you downloaded it.",
  licenceFilesWeb: "The full terms, and the licences of the software it uses, are with the source code:",
  settingsNoteWeb: "Settings are saved in this browser. Notes are not.",
  getWindowsApp: "Get the Windows app",
};

export type Strings = { [K in keyof typeof en]: (typeof en)[K] extends string ? string : (typeof en)[K] };

const de: Strings = {
  languageName: "Deutsch",

  newNote: "Neue Notiz",
  notes: "Notizen",
  pinned: "Angeheftet",
  untitled: "Unbenannte Notiz",
  moreOptions: "Weitere Optionen",
  moreOptionsFor: name => `Weitere Optionen für ${name}`,
  pin: "Oben anheften",
  unpin: "Nicht mehr anheften",
  renameMenu: "Umbenennen…",
  duplicate: "Duplizieren",
  deleteMenu: "Löschen…",
  about: "Über NoteTake",
  settings: "Einstellungen",

  tools: "Werkzeuge",
  pen: "Stift",
  highlighter: "Textmarker",
  eraser: "Radierer",
  text: "Text",
  colors: "Farben",
  moreColors: "Weitere Farben",
  moreColorsNow: color => `Weitere Farben (jetzt ${color})`,
  black: "Schwarz",
  blue: "Blau",
  red: "Rot",
  green: "Grün",
  yellow: "Gelb",
  size: "Größe",
  penSizeSlider: "Regler für die Stiftgröße",
  textSize: "Textgröße",
  small: "Klein",
  normal: "Normal",
  large: "Groß",
  heading: "Überschrift",
  paper: "Papier",
  blank: "Blanko",
  lined: "Liniert",
  grid: "Kariert",
  undo: "Rückgängig",
  redo: "Wiederholen",
  noteTitle: "Titel der Notiz",

  saving: "Wird gespeichert...",
  saved: "Auf diesem Gerät gespeichert",
  notSaved: why => `Nicht gespeichert: ${why}`,
  couldNotChange: why => `Die Notiz konnte nicht geändert werden: ${why}`,
  couldNotCopy: why => `Die Notiz konnte nicht kopiert werden: ${why}`,
  couldNotOpen: why => `Die Notiz konnte nicht geöffnet werden: ${why}`,
  couldNotConvert: names => `Konnte nicht umgewandelt werden: ${names}`,
  couldNotRead: names => `Konnte nicht gelesen werden: ${names}`,
  couldNotOpenNotes: why => `Deine Notizen konnten nicht geöffnet werden: ${why}`,
  couldNotSaveSettings: why => `Die Einstellungen konnten nicht gespeichert werden: ${why}`,
  newerFormat: "Diese Notiz wurde mit einer neueren Version von NoteTake erstellt. Aktualisiere NoteTake, um sie zu öffnen.",
  damaged: "Die Notizdatei ist beschädigt.",
  copyMade: "Kopie erstellt",
  copyName: name => `${name} (Kopie)`,
  noteDeleted: "Notiz gelöscht",
  newNoteStatus: "Neue Notiz, wird gespeichert, sobald du sie änderst",

  cancel: "Abbrechen",
  close: "Schließen",
  renameTitle: "Notiz umbenennen",
  name: "Name",
  rename: "Umbenennen",
  deleteTitle: name => `„${name}“ löschen?`,
  deleteMessage: "Die Notiz wird in den Papierkorb von NoteTake verschoben.",
  delete: "Löschen",
  closeUnsavedTitle: "Ohne Speichern schließen?",
  closeUnsavedMessage: "Die letzten Änderungen konnten nicht gespeichert werden.",
  closeAnyway: "Trotzdem schließen",

  page: "Seite",
  pageOf: (n, total) => `Seite ${n} von ${total}`,
  addPage: "Seite hinzufügen",
  addPageAfter: "Seite danach einfügen",
  removePage: "Seite entfernen",
  removePageTitle: "Diese Seite entfernen?",
  removePageMessage: "Alles auf der Seite wird mit entfernt. Du kannst das rückgängig machen.",
  textBox: "Textfeld",
  dragToMove: "Zum Verschieben ziehen",
  deleteTextBox: "Textfeld löschen",
  allTextCurrentColor: "Ganzen Text in der aktuellen Farbe",
  useTextSize: size => `Aktuelle Textgröße verwenden (${size})`,

  chooseColor: "Farbe wählen",
  colorWheel: "Farbkreis",
  brightness: "Helligkeit",
  hex: "Hex",
  pickFromScreen: "Vom Bildschirm wählen",
  pickHint: "Klicke irgendwo auf den Bildschirm. Esc oder Rechtsklick bricht ab.",
  recentColors: "Zuletzt verwendete Farben",
  recentColor: color => `Zuletzt verwendet: ${color}`,

  input: "Eingabe:",
  noneYet: "noch keine",
  unknown: "unbekannt",
  pressure: "Druck:",
  notAPen: "kein Stift",
  pointsPerSecond: "Punkte pro Sekunde:",
  appDelay: "Verzögerung der App, ohne Bildschirm:",

  licence: "Dies ist freie Software unter der GNU Affero General Public License, Version 3. Du darfst sie unter dieser Lizenz weitergeben und verändern, solange die Nennung des ursprünglichen Autors erhalten bleibt. Es gibt keine Garantie.",
  licenceFiles: "Die vollständigen Bedingungen stehen in LICENSE.txt und NOTICE.txt im Ordner der App, die Lizenzen der verwendeten Software in THIRD-PARTY-NOTICES.txt. Quellcode:",
  checkUpdates: "Nach Updates suchen",
  checking: "Wird gesucht…",
  alreadyChecking: "Die Suche läuft schon.",
  newest: "Du hast die neueste Version.",
  updateReady: version => `NoteTake ${version} ist bereit`,
  updateMessage: "NoteTake speichert deine Notizen, schließt sich, installiert das Update und öffnet sich wieder.",
  updateNow: "Jetzt aktualisieren",
  later: "Später",
  offeredAgain: version => `NoteTake ${version} wird dir beim nächsten Öffnen von NoteTake wieder angeboten.`,
  updateNotSaved: "Das Update wurde nicht installiert, weil deine Notizen nicht gespeichert werden konnten.",
  installing: "Das Update wird installiert.",
  updateFailed: why => `Die Suche nach Updates hat nicht geklappt: ${why}`,

  language: "Sprache",
  theme: "Design",
  themeSystem: "Wie Windows",
  themeSystemWeb: "Wie dieses Gerät",
  themeLight: "Hell",
  themeDark: "Dunkel",
  settingsNote: "Die Einstellungen werden auf diesem Gerät gespeichert.",

  importNote: "Notiz importieren…",
  download: "Herunterladen",
  downloaded: "Heruntergeladen",
  exportMenu: "Exportieren…",
  exported: "Exportiert",
  noteFileType: "NoteTake-Notiz",
  noteList: "Notizliste",
  imported: name => `„${name}“ importiert`,
  couldNotImport: why => `Import nicht möglich: ${why}`,
  couldNotDownload: why => `Die Datei konnte nicht gespeichert werden: ${why}`,
  notANoteFile: "Das ist keine NoteTake-Notizdatei.",
  webStatus: "Nicht gespeichert. Lade die Notiz herunter, um sie zu behalten.",
  deleteMessageWeb: "Sie ist dann endgültig weg, außer du hast sie heruntergeladen.",
  licenceFilesWeb: "Die vollständigen Bedingungen und die Lizenzen der verwendeten Software liegen beim Quellcode:",
  settingsNoteWeb: "Die Einstellungen werden in diesem Browser gespeichert, Notizen nicht.",
  getWindowsApp: "Windows-App herunterladen",
};

const ALL: Record<Language, Strings> = { en, de };

/** The text in the current language. Changes when setLanguage is called, so read it each time it is shown. */
export let t: Strings = en;

export function setLanguage(language: Language): void {
  t = ALL[language];
}

/** The language matching the system's, or English. Used before the user picks one. */
export function systemLanguage(tags: readonly string[]): Language {
  for (const tag of tags) {
    const base = tag.toLowerCase().split("-")[0];
    if ((LANGUAGES as readonly string[]).includes(base)) return base as Language;
  }
  return "en";
}

type TextKey = { [K in keyof Strings]: Strings[K] extends string ? K : never }[keyof Strings];

/**
 * Fills in the fixed text of the page. Elements name their text with data attributes:
 * data-t (the text), data-t-label (aria-label), data-t-title (tooltip), data-t-placeholder.
 */
export function translatePage(root: ParentNode = document): void {
  const fill = (attribute: string, set: (el: HTMLElement, text: string) => void) => {
    for (const el of root.querySelectorAll<HTMLElement>(`[${attribute}]`)) {
      const text = t[el.getAttribute(attribute) as TextKey];
      if (typeof text === "string") set(el, text);
    }
  };
  fill("data-t", (el, text) => { el.textContent = text; });
  fill("data-t-label", (el, text) => el.setAttribute("aria-label", text));
  fill("data-t-title", (el, text) => { el.title = text; });
  fill("data-t-placeholder", (el, text) => el.setAttribute("placeholder", text));
}
