import type { AdminDevice } from '../types'

const GROUPABLE = new Set<AdminDevice['kind']>(['LIGHT', 'SWITCH', 'PLUG'])

/**
 * Devices that can go in a group: adopted lights, switches and plugs that aren't groups, aren't a strip whose
 * outlets are adopted (the outlets are grouped instead), and aren't in another group than `editingId`.
 */
export function groupCandidates(devices: readonly AdminDevice[], editingId?: string): AdminDevice[] {
  const stripsWithOutlets = new Set(devices.filter((d) => d.adopted && d.parentId != null).map((d) => d.parentId))
  return devices.filter(
    (d) =>
      d.adopted &&
      d.brand !== 'GROUP' &&
      GROUPABLE.has(d.kind) &&
      !stripsWithOutlets.has(d.id) &&
      (d.groupId == null || d.groupId === editingId),
  )
}
