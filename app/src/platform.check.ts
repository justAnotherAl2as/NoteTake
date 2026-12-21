// Compile-time check only: the web platform file must offer everything the Windows one does, with the same types.
import type * as Desktop from "./platform.ts";
import type * as Web from "./platform.web.ts";

type SameExports = { [K in keyof typeof Desktop]: (typeof Desktop)[K] };
export type WebMatchesDesktop = typeof Web extends SameExports ? true : never;
export const webMatchesDesktop: WebMatchesDesktop = true;
