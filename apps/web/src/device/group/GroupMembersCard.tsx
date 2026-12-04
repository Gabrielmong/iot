import Box from '@mui/material/Box'
import { useCallback, useState } from 'react'
import { ErrorSnackbar } from '../../dashboard/ErrorSnackbar'
import { useSetDeviceState } from '../../dashboard/data/useSetDeviceState'
import { useToggleDevice } from '../../dashboard/data/useToggleDevice'
import type { Device } from '../../dashboard/types'
import { SectionCard } from '../common/SectionCard'
import { GroupMemberRow } from './GroupMemberRow'

type Props = { kind: Device['kind']; members: readonly Device[] }

/** The devices in a group, in order, each switchable on its own and linking to its page. */
export function GroupMembersCard({ kind, members }: Props) {
  const [error, setError] = useState<string | null>(null)
  const toggle = useToggleDevice(useSetDeviceState(setError))
  const clearError = useCallback(() => setError(null), [])
  return (
    <SectionCard title={kind === 'LIGHT' ? 'Lights in this group' : 'Devices in this group'}>
      <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
        {members.map((m) => (
          <GroupMemberRow key={m.id} member={m} onToggle={toggle} />
        ))}
      </Box>
      <ErrorSnackbar message={error} onClose={clearError} />
    </SectionCard>
  )
}
