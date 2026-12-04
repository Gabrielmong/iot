import { ApolloProvider } from '@apollo/client/react'
import type { ApolloLink } from '@apollo/client/link'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { of } from 'rxjs'
import { deviceFixture } from '../../test/deviceFixtures'
import { createTestClient } from '../../test/testClient'
import { GroupMembersCard } from './GroupMembersCard'

const k1 = deviceFixture({ id: 'k1', name: 'Kitchen 1', kind: 'LIGHT', groupId: 'g', on: false })
const k2 = deviceFixture({ id: 'k2', name: 'Kitchen 2', kind: 'LIGHT', groupId: 'g', on: false })

function setup() {
  const sent: unknown[] = []
  const client = createTestClient({
    SetDeviceState: (op: ApolloLink.Operation) => {
      sent.push(op.variables)
      return of({ data: { setDeviceState: { ...k1, state: { ...k1.state, on: true } } } })
    },
  })
  render(
    <ApolloProvider client={client}>
      <MemoryRouter>
        <GroupMembersCard kind="LIGHT" members={[k1, k2]} />
      </MemoryRouter>
    </ApolloProvider>,
  )
  return { sent }
}

describe('GroupMembersCard', () => {
  it('lists the members in order', () => {
    setup()
    expect(screen.getByRole('region', { name: 'Lights in this group' })).toBeInTheDocument()
    expect(screen.getAllByRole('link').map((a) => a.textContent)).toEqual(['Kitchen 1', 'Kitchen 2'])
  })

  it("switches one member on from its toggle", () => {
    const { sent } = setup()
    fireEvent.click(screen.getByRole('switch', { name: 'Kitchen 1 power' }))
    expect(sent).toEqual([{ id: 'k1', patch: { on: true } }])
  })

  it("links each member to its own page", () => {
    setup()
    expect(screen.getByRole('link', { name: 'Kitchen 2' })).toHaveAttribute('href', '/devices/k2')
  })
})
