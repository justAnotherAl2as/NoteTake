// The color picker: a color wheel, a brightness slider, a hex field, recent colors,
// and an eyedropper that can pick a color from anywhere on the screen.
import { canPickFromScreen, invoke } from "./platform.ts";
import { readStore, writeStore } from "./browserStore.ts";
import { hsvToHex, hsvToRgb, parseHex, rgbToHsv, type Hsv } from "./colorMath.ts";
import { t, translatePage } from "./i18n.ts";

const RECENT_KEY = "notetake-recent-colors";
const RECENT_MAX = 10;
const WHEEL_SIZE = 200;


function loadRecent(): string[] {
  try {
    const list: unknown = JSON.parse(readStore(RECENT_KEY) ?? "[]");
    return Array.isArray(list) ? list.filter((c): c is string => typeof c === "string" && parseHex(c) !== null) : [];
  } catch {
    return [];
  }
}

/** set() is called for every change while the panel is open, done() once when it closes. */
export function createColorPicker(
  anchor: HTMLButtonElement, get: () => string, set: (hex: string) => void, done: () => void,
): void {
  const panel = document.createElement("div");
  panel.className = "color-panel";
  panel.setAttribute("role", "dialog");
  panel.dataset.tLabel = "chooseColor";
  panel.innerHTML = `
    <div class="wheel"><canvas data-t-label="colorWheel"></canvas><div class="marker"></div></div>
    <label class="row"><span data-t="brightness"></span> <input class="value" type="range" min="0" max="100" /></label>
    <div class="row">
      <label><span data-t="hex"></span> <input class="hex" maxlength="7" spellcheck="false" /></label>
      <button class="drop" data-t="pickFromScreen"></button>
    </div>
    <p class="hint" hidden data-t="pickHint"></p>
    <div class="recent" role="group" data-t-label="recentColors"></div>`;
  document.body.append(panel);
  translatePage(panel);
  panel.setAttribute("aria-label", t.chooseColor);

  const q = <T extends Element>(selector: string) => panel.querySelector<T>(selector)!;
  const wheel = q<HTMLCanvasElement>("canvas");
  const marker = q<HTMLElement>(".marker");
  const value = q<HTMLInputElement>(".value");
  const hex = q<HTMLInputElement>(".hex");
  const drop = q<HTMLButtonElement>(".drop");
  const recent = q<HTMLElement>(".recent");
  const hint = q<HTMLElement>(".hint");
  let hsv: Hsv = { h: 0, s: 0, v: 0 };
  let opened = "";

  function drawWheel() {
    const size = Math.round(WHEEL_SIZE * devicePixelRatio);
    wheel.width = wheel.height = size;
    const ctx = wheel.getContext("2d")!;
    const image = ctx.createImageData(size, size);
    const r = size / 2;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = x + 0.5 - r, dy = y + 0.5 - r, distance = Math.hypot(dx, dy) / r;
        if (distance > 1) continue;
        const [red, green, blue] = hsvToRgb({ h: (Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360, s: distance, v: hsv.v });
        const i = (y * size + x) * 4;
        image.data.set([red, green, blue, distance > 0.99 ? 128 : 255], i);
      }
    }
    ctx.putImageData(image, 0, 0);
  }

  /** Updates the controls. Pass the field being typed in, so it is not overwritten. */
  function show(skip?: HTMLInputElement) {
    const angle = hsv.h * Math.PI / 180;
    marker.style.left = `${50 + Math.cos(angle) * hsv.s * 50}%`;
    marker.style.top = `${50 + Math.sin(angle) * hsv.s * 50}%`;
    marker.style.background = hsvToHex(hsv);
    if (skip !== value) value.value = String(Math.round(hsv.v * 100));
    value.style.setProperty("--full", hsvToHex({ ...hsv, v: 1 }));
    if (skip !== hex) hex.value = hsvToHex(hsv);
  }
  function choose(next: Hsv, skip?: HTMLInputElement) {
    const redraw = next.v !== hsv.v;
    hsv = next;
    if (redraw) drawWheel();
    show(skip);
    set(hsvToHex(hsv));
  }
  function chooseHex(text: string, skip?: HTMLInputElement) {
    const rgb = parseHex(text);
    if (rgb) choose(rgbToHsv(rgb), skip);
    return rgb !== null;
  }

  function renderRecent() {
    recent.replaceChildren(...loadRecent().map(color => {
      const b = document.createElement("button");
      b.className = "swatch";
      b.style.background = color;
      b.title = color;
      b.setAttribute("aria-label", t.recentColor(color));
      b.addEventListener("click", () => chooseHex(color));
      return b;
    }));
  }

  const pickFromWheel = (e: PointerEvent) => {
    const box = wheel.getBoundingClientRect();
    const dx = e.clientX - box.left - box.width / 2, dy = e.clientY - box.top - box.height / 2;
    choose({ h: (Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360, s: Math.min(1, Math.hypot(dx, dy) / (box.width / 2)), v: hsv.v });
  };
  wheel.addEventListener("pointerdown", e => {
    wheel.setPointerCapture(e.pointerId);
    pickFromWheel(e);
  });
  wheel.addEventListener("pointermove", e => {
    if (wheel.hasPointerCapture(e.pointerId)) pickFromWheel(e);
  });
  value.addEventListener("input", () => choose({ ...hsv, v: value.valueAsNumber / 100 }, value));
  hex.addEventListener("input", () => hex.classList.toggle("invalid", !chooseHex(hex.value, hex)));
  hex.addEventListener("change", () => { hex.classList.remove("invalid"); show(); });
  drop.hidden = !canPickFromScreen;
  drop.addEventListener("click", async () => {
    const before = hsv;
    let picking = true;
    drop.disabled = true;
    hint.hidden = false;
    hint.classList.remove("error");
    hint.textContent = t.pickHint; // An error may have replaced it.
    // Shows the color under the mouse while picking, without choosing it yet.
    const preview = setInterval(async () => {
      const color = await invoke<string | null>("screen_color_at_cursor");
      if (color && picking) marker.style.background = hex.value = color;
    }, 60);
    try {
      const picked = await invoke<string | null>("pick_screen_color");
      picking = false;
      clearInterval(preview);
      hint.hidden = true;
      if (picked) chooseHex(picked);
      else {
        hsv = before;
        show();
      }
    } catch (error) {
      picking = false;
      clearInterval(preview);
      hint.textContent = `${error}`;
      hint.classList.add("error");
      hsv = before;
      show();
    } finally {
      drop.disabled = false;
    }
  });

  function toggled(open: boolean) {
    if (open) {
      opened = get();
      hsv = rgbToHsv(parseHex(opened) ?? [0, 0, 0]);
      drawWheel();
      show();
      renderRecent();
      const box = anchor.getBoundingClientRect();
      panel.style.left = `${Math.max(8, Math.min(box.left, innerWidth - panel.offsetWidth - 8))}px`;
      panel.style.top = `${Math.max(8, Math.min(box.bottom + 6, innerHeight - panel.offsetHeight - 8))}px`;
    } else {
      if (get() !== opened) {
        const list = [get(), ...loadRecent().filter(c => c !== get())].slice(0, RECENT_MAX);
        writeStore(RECENT_KEY, JSON.stringify(list));
      }
      done();
    }
  }

  if ("popover" in HTMLElement.prototype) {
    panel.popover = "auto";
    anchor.popoverTargetElement = panel;
    panel.addEventListener("toggle", e => toggled((e as ToggleEvent).newState === "open"));
    return;
  }
  // Older browsers (iPadOS 16, for example) have no popovers, so the panel is opened and closed by hand.
  panel.hidden = true;
  const setOpen = (open: boolean) => {
    if (!panel.hidden === open) return;
    panel.hidden = !open;
    toggled(open);
  };
  anchor.addEventListener("click", () => setOpen(!!panel.hidden));
  addEventListener("pointerdown", e => {
    if (!panel.contains(e.target as Node) && !anchor.contains(e.target as Node)) setOpen(false);
  }, true);
  addEventListener("keydown", e => {
    if (e.key === "Escape") setOpen(false);
  });
}
