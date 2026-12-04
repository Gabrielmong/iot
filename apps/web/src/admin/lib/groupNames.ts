import type { AdminDevice } from '../types'

/** Group id → group name, for labelling the devices in each group. */
export function groupNames(devices: readonly AdminDevice[]): Map<string, string> {
  return new Map(devices.filter((d) => d.brand === 'GROUP').map((d) => [d.id, d.name]))
}
