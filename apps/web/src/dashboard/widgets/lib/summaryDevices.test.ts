import { deviceFixture } from '../../../test/deviceFixtures'
import { roomStatus } from './roomStatus'
import { summaryDevices } from './summaryDevices'

const group = deviceFixture({ id: 'g', name: 'Kitchen', kind: 'LIGHT', brand: 'GROUP' })
const k1 = deviceFixture({ id: 'k1', name: 'Kitchen 1', kind: 'LIGHT', groupId: 'g' })
const k2 = deviceFixture({ id: 'k2', name: 'Kitchen 2', kind: 'LIGHT', groupId: 'g', online: false })
const lamp = deviceFixture({ id: 'l', name: 'Lamp', kind: 'LIGHT' })

describe('summaryDevices', () => {
  it('counts the devices in a group instead of the group', () => {
    expect(summaryDevices([group, k1, k2, lamp]).map((d) => d.id)).toEqual(['k1', 'k2', 'l'])
  })

  it('keeps a group whose devices this list does not hold', () => {
    expect(summaryDevices([group, lamp]).map((d) => d.id)).toEqual(['g', 'l'])
  })
})

describe('roomStatus', () => {
  it('reports an offline light inside a group that still counts as online', () => {
    expect(roomStatus([group, k1, k2, lamp], 'r1').offline).toBe('1 offline')
  })

  it('counts a group that is on once, not each of its lights', () => {
    const on = (d: typeof group) => ({ ...d, state: { ...d.state, on: true } })
    expect(roomStatus([on(group), on(k1), k2, lamp], 'r1').on).toBe('1 on')
  })
})
