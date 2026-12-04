import { deviceFixture } from '../../test/deviceFixtures'
import { usableDevices } from './usableDevices'

describe('usableDevices', () => {
  it('offers a group and each of its members', () => {
    const g = deviceFixture({ id: 'g', brand: 'GROUP', kind: 'LIGHT' })
    const a = deviceFixture({ id: 'a', kind: 'LIGHT', groupId: 'g' })
    expect(usableDevices([g, a]).map((d) => d.id)).toEqual(['g', 'a'])
  })
})
