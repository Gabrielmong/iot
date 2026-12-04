import TextField from '@mui/material/TextField'
import { useMemo, useState } from 'react'
import { FormDialog } from '../../common/FormDialog'
import { useSaveDeviceGroup } from '../../data/useDeviceGroupMutations'
import { groupCandidates } from '../../lib/groupCandidates'
import type { AdminDevice, Room } from '../../types'
import { RoomSelect } from '../RoomSelect'
import { GroupMemberPicker } from './GroupMemberPicker'

type Props = { group?: AdminDevice; devices: readonly AdminDevice[]; rooms: readonly Room[]; onClose: () => void }

/** Create a group, or edit `group`: its name, room and devices. */
export function GroupDialog({ group, devices, rooms, onClose }: Props) {
  const save = useSaveDeviceGroup()
  const [name, setName] = useState(group?.name ?? '')
  const [roomId, setRoomId] = useState(group?.room?.id ?? '')
  const [memberIds, setMemberIds] = useState<string[]>(() => [...(group?.memberIds ?? [])])
  // Current members stay listed even if they can no longer be grouped (e.g. their type changed), so they can be unticked.
  const candidates = useMemo(() => {
    const free = groupCandidates(devices, group?.id)
    const stale = devices.filter((d) => group?.memberIds.includes(d.id) && !free.includes(d))
    return [...free, ...stale]
  }, [devices, group])
  return (
    <FormDialog
      title={group ? `Edit ${group.name}` : 'New group'}
      submitLabel="Save"
      canSubmit={name.trim() !== '' && memberIds.length >= 2}
      onSubmit={() => save({ name: name.trim(), roomId: roomId || null, memberIds }, group?.id)}
      onClose={onClose}
    >
      <TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} fullWidth autoFocus />
      <RoomSelect rooms={rooms} value={roomId} onChange={setRoomId} />
      <GroupMemberPicker candidates={candidates} checked={memberIds} onChange={setMemberIds} />
    </FormDialog>
  )
}
