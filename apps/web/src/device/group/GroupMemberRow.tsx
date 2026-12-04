import Box from '@mui/material/Box'
import Link from '@mui/material/Link'
import Switch from '@mui/material/Switch'
import { Link as RouterLink } from 'react-router'
import { canToggle } from '../../dashboard/lib/capabilities'
import { isDeviceOn } from '../../dashboard/lib/isDeviceOn'
import { TileStateLine } from '../../dashboard/tile/TileStateLine'
import type { Device } from '../../dashboard/types'

type Props = { member: Device; onToggle: (member: Device) => void }

/** One device of a group: its name (a link to its own page), its state and an on/off switch. */
export function GroupMemberRow({ member, onToggle }: Props) {
  return (
    <Box component="li" sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 0.75 }}>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Link component={RouterLink} to={`/devices/${member.id}`} underline="hover" color="text.primary" sx={{ fontWeight: 500 }}>
          {member.name}
        </Link>
        <TileStateLine device={member} />
      </Box>
      <Switch
        checked={isDeviceOn(member.state)}
        disabled={!canToggle(member)}
        onChange={() => onToggle(member)}
        slotProps={{ input: { role: 'switch', 'aria-label': `${member.name} power` } }}
      />
    </Box>
  )
}
