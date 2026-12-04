import type { Device } from '../types'

/** Member id → the id of the group it is in. */
export function groupOf(devices: readonly Device[]): Map<string, string> {
  return new Map(devices.flatMap((d) => (d.groupId != null ? [[d.id, d.groupId] as const] : [])))
}
