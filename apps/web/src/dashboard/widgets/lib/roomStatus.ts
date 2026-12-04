import { devicesToTurnOff } from '../../lib/devicesToTurnOff'
import { devicesInTab } from '../../lib/roomTabs'
import { visibleTiles } from '../../lib/visibleTiles'
import type { Device } from '../../types'
import { offlineDevices } from './offlineDevices'
import { summaryDevices } from './summaryDevices'

/**
 * A room at a glance from every device the viewer can see: "2 on" (or "All off", counting a group once), and
 * "1 offline" when any device there isn't responding (a bulb inside a group included).
 */
export function roomStatus(all: readonly Device[], roomId: string): { on: string; offline: string | null } {
  const on = devicesToTurnOff(devicesInTab(visibleTiles(all), roomId)).length
  const offline = offlineDevices(devicesInTab(summaryDevices(all), roomId)).length
  return { on: on === 0 ? 'All off' : `${on} on`, offline: offline === 0 ? null : `${offline} offline` }
}
