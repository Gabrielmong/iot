import type { DeviceKind } from "../../generated/prisma/client.js";
import type { DeviceState } from "../types.js";

const isOn = (s: DeviceState) => s.online && (s.light?.on ?? s.on) === true;

/**
 * A group's state from its members' (in position order): online if any member is; on if any online
 * member is; brightness and color from the first member that is on, else the first online one.
 */
export function groupState(kind: DeviceKind, members: readonly DeviceState[]): DeviceState {
  const online = members.filter((m) => m.online);
  if (online.length === 0) return { online: false };
  const on = online.some(isOn);
  if (kind !== "LIGHT") return { online: true, on };
  const source = online.find(isOn) ?? online[0];
  const light = source.light ?? { on, brightness: 100, mode: "white" as const };
  return { online: true, light: { ...light, on } };
}
