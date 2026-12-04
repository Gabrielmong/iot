import type { Brand, DeviceKind } from "../../generated/prisma/client.js";

/** A device as far as light controls go; `members` only matters for a GROUP. */
export type Capable = { kind: DeviceKind; brand: Brand; members?: { kind: DeviceKind; brand: Brand }[] };

const FULL_LIGHT_BRANDS = new Set<Brand>(["GOVEE", "TUYA"]);

/**
 * Govee and Tuya lights take brightness, color and white temperature; everything else only on/off.
 * A group takes them only if it has members and every one of them does.
 */
export function supportsLightDetails(d: Capable): boolean {
  if (d.brand === "GROUP") return !!d.members?.length && d.members.every((m) => supportsLightDetails(m));
  return d.kind === "LIGHT" && FULL_LIGHT_BRANDS.has(d.brand);
}
