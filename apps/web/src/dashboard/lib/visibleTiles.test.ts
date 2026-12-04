import { deviceFixture } from '../../test/deviceFixtures'
import { visibleTiles } from './visibleTiles'

describe('visibleTiles', () => {
  it('hides a strip whose outlets are visible, keeping the outlets', () => {
    const strip = deviceFixture({ id: 'strip', name: 'KP303' })
    const a = deviceFixture({ id: 'o1', name: 'Lamp outlet', parentId: 'strip' })
    const b = deviceFixture({ id: 'o2', name: 'Fan outlet', parentId: 'strip' })
    expect(visibleTiles([strip, a, b]).map((d) => d.id)).toEqual(['o1', 'o2'])
  })

  it('hides the members of a group that is shown', () => {
    const g = deviceFixture({ id: 'g', brand: 'GROUP', kind: 'LIGHT' })
    const a = deviceFixture({ id: 'a', groupId: 'g' })
    const b = deviceFixture({ id: 'b', groupId: 'g' })
    expect(visibleTiles([g, a, b]).map((d) => d.id)).toEqual(['g'])
  })

  it('keeps a member whose group is not visible', () => {
    expect(visibleTiles([deviceFixture({ id: 'a', groupId: 'g' })]).map((d) => d.id)).toEqual(['a'])
  })

  it('keeps a strip whose only visible outlet is hidden in a group', () => {
    const strip = deviceFixture({ id: 'strip' })
    const outlet = deviceFixture({ id: 'o1', parentId: 'strip', groupId: 'g' })
    const g = deviceFixture({ id: 'g', brand: 'GROUP' })
    expect(visibleTiles([strip, outlet, g]).map((d) => d.id)).toEqual(['strip', 'g'])
  })

  it('keeps a parent with no visible children', () => {
    const strip = deviceFixture({ id: 'strip' })
    expect(visibleTiles([strip]).map((d) => d.id)).toEqual(['strip'])
  })
})
