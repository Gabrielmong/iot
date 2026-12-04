import { visibleTiles } from '../../lib/visibleTiles'
import type { Device } from '../../types'

/**
 * The devices that count in offline summaries: each device in a group counts on its own (so one dead bulb
 * shows even while its group is online), and a group counts only when none of its devices are in the list.
 */
export function summaryDevices(all: readonly Device[]): Device[] {
  const devices = visibleTiles(all, { keepGroupMembers: true })
  const groupsWithMembers = new Set(devices.map((d) => d.groupId).filter((id): id is string => id != null))
  return devices.filter((d) => !groupsWithMembers.has(d.id))
}
