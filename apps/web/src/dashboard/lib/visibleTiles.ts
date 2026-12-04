import type { Device } from '../types'

/**
 * Devices to show as tiles: members of a shown group are hidden behind the group's tile, and a power
 * strip is hidden when its outlets are shown individually. `keepGroupMembers` shows members too (routine pickers).
 */
export function visibleTiles(devices: readonly Device[], { keepGroupMembers = false } = {}): Device[] {
  const ids = new Set(devices.map((d) => d.id))
  const shown = keepGroupMembers ? devices : devices.filter((d) => !(d.groupId != null && ids.has(d.groupId)))
  const parents = new Set(shown.map((d) => d.parentId).filter((id): id is string => id != null))
  return shown.filter((d) => !parents.has(d.id))
}
