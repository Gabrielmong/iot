import { adminDeviceFixture as dev } from '../../test/adminFixtures'
import { groupCandidates } from './groupCandidates'

const ids = (list: { id: string }[]) => list.map((d) => d.id)

describe('groupCandidates', () => {
  const light = dev({ id: 'l1', kind: 'LIGHT', adopted: true })
  const plug = dev({ id: 'p1', kind: 'PLUG', adopted: true })
  const camera = dev({ id: 'c1', kind: 'CAMERA', adopted: true })
  const group = dev({ id: 'g1', kind: 'LIGHT', brand: 'GROUP', adopted: true, memberIds: ['m1'] })
  const strip = dev({ id: 's1', kind: 'SWITCH', adopted: true })
  const outlet = dev({ id: 'o1', kind: 'SWITCH', adopted: true, parentId: 's1' })
  const member = dev({ id: 'm1', kind: 'LIGHT', adopted: true, groupId: 'g1' })
  const unadopted = dev({ id: 'u1', kind: 'LIGHT', adopted: false })
  const all = [light, plug, camera, group, strip, outlet, member, unadopted]

  it('keeps adopted lights, switches and plugs that are free', () => {
    expect(ids(groupCandidates(all))).toEqual(['l1', 'p1', 'o1'])
  })

  it("keeps the members of the group being edited", () => {
    expect(ids(groupCandidates(all, 'g1'))).toEqual(['l1', 'p1', 'o1', 'm1'])
  })

  it('keeps a strip whose outlets are not adopted', () => {
    expect(ids(groupCandidates([strip, { ...outlet, adopted: false }]))).toEqual(['s1'])
  })
})
