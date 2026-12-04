import { ApolloProvider } from '@apollo/client/react'
import type { ApolloLink } from '@apollo/client/link'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { of } from 'rxjs'
import { adminDeviceFixture as dev, roomFixture } from '../../../test/adminFixtures'
import { createTestClient, type Handler, reply } from '../../../test/testClient'
import { GroupDialog } from './GroupDialog'

const k1 = dev({ id: 'k1', name: 'Kitchen 1', kind: 'LIGHT', adopted: true })
const k2 = dev({ id: 'k2', name: 'Kitchen 2', kind: 'LIGHT', adopted: true })
const k3 = dev({ id: 'k3', name: 'Kitchen 3', kind: 'LIGHT', adopted: true })
const rooms = [roomFixture('r1', 'Kitchen', 0)]
const created = dev({ id: 'g1', name: 'Kitchen lights', brand: 'GROUP', kind: 'LIGHT', adopted: true, memberIds: ['k2', 'k1'] })

const rejected: Handler = () => of({ errors: [{ message: 'Kitchen 1 is already in Hall', extensions: { code: 'BAD_USER_INPUT' } }] })

function setup(extra: Record<string, Handler> = {}, group?: ReturnType<typeof dev>) {
  const sent: unknown[] = []
  const onClose = vi.fn()
  const client = createTestClient({
    AdminDevices: reply({ adminDevices: [] }),
    CreateDeviceGroup: (op: ApolloLink.Operation) => {
      sent.push(op.variables)
      return of({ data: { createDeviceGroup: created } })
    },
    ...extra,
  })
  render(
    <ApolloProvider client={client}>
      <GroupDialog group={group} devices={[k1, k2, k3]} rooms={rooms} onClose={onClose} />
    </ApolloProvider>,
  )
  return { sent, onClose }
}

const save = () => screen.getByRole('button', { name: 'Save' })

describe('GroupDialog', () => {
  it('needs a name and at least two devices', () => {
    setup()
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Kitchen lights' } })
    fireEvent.click(screen.getByRole('checkbox', { name: 'Kitchen 1' }))
    expect(save()).toBeDisabled()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Kitchen 2' }))
    expect(save()).toBeEnabled()
  })

  it('creates the group with the devices in the order they were checked', async () => {
    const { sent, onClose } = setup()
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: ' Kitchen lights ' } })
    fireEvent.click(screen.getByRole('checkbox', { name: 'Kitchen 2' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Kitchen 1' }))
    fireEvent.click(save())
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(sent).toEqual([{ input: { name: 'Kitchen lights', roomId: null, memberIds: ['k2', 'k1'] } }])
  })

  it('shows the server error inline', async () => {
    setup({ CreateDeviceGroup: rejected })
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Kitchen lights' } })
    fireEvent.click(screen.getByRole('checkbox', { name: 'Kitchen 1' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Kitchen 2' }))
    fireEvent.click(save())
    expect(await screen.findByText('Kitchen 1 is already in Hall')).toBeInTheDocument()
  })

  it('starts from the group being edited', () => {
    const group = dev({ id: 'g1', name: 'Kitchen lights', brand: 'GROUP', kind: 'LIGHT', adopted: true, memberIds: ['k1', 'k2'], room: { id: 'r1', name: 'Kitchen' } })
    setup({}, group)
    expect(screen.getByLabelText('Name')).toHaveValue('Kitchen lights')
    expect(screen.getByRole('checkbox', { name: 'Kitchen 1' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Kitchen 3' })).not.toBeChecked()
  })

  it("still lists a member that can no longer be grouped, so it can be unticked", () => {
    const cam = dev({ id: 'c1', name: 'Kitchen cam', kind: 'CAMERA', adopted: true, groupId: 'g1' })
    const group = dev({ id: 'g1', name: 'Kitchen lights', brand: 'GROUP', kind: 'LIGHT', adopted: true, memberIds: ['k1', 'c1'] })
    const client = createTestClient({ AdminDevices: reply({ adminDevices: [] }) })
    render(
      <ApolloProvider client={client}>
        <GroupDialog group={group} devices={[k1, k2, cam]} rooms={rooms} onClose={vi.fn()} />
      </ApolloProvider>,
    )
    const box = screen.getByRole('checkbox', { name: 'Kitchen cam' })
    expect(box).toBeChecked()
    fireEvent.click(box)
    expect(box).not.toBeChecked()
  })
})
