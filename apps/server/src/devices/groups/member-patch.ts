import type { StatePatch } from "../types.js";
import { supportsLightDetails, type Capable } from "./light-support.js";

/** The part of a group command a member can take, or null when nothing is left for it. */
export function memberPatch(member: Capable, patch: StatePatch): StatePatch | null {
  if (supportsLightDetails(member)) return patch;
  return patch.on === undefined ? null : { on: patch.on };
}
