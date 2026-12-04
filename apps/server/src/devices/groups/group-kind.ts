import type { DeviceKind } from "../../generated/prisma/client.js";

/** A group of lights is a LIGHT; any other mix is a SWITCH. */
export const groupKind = (memberKinds: readonly DeviceKind[]): DeviceKind => (memberKinds.every((k) => k === "LIGHT") ? "LIGHT" : "SWITCH");
