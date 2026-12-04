import Checkbox from '@mui/material/Checkbox'
import FormControlLabel from '@mui/material/FormControlLabel'
import FormGroup from '@mui/material/FormGroup'
import FormLabel from '@mui/material/FormLabel'
import Typography from '@mui/material/Typography'
import type { AdminDevice } from '../../types'

type Props = { candidates: readonly AdminDevice[]; checked: readonly string[]; onChange: (ids: string[]) => void }

/** A checklist of devices; `checked` keeps the order they were ticked in, which is the group's order. */
export function GroupMemberPicker({ candidates, checked, onChange }: Props) {
  const toggle = (id: string) => onChange(checked.includes(id) ? checked.filter((c) => c !== id) : [...checked, id])
  return (
    <FormGroup>
      <FormLabel>Devices (pick 2 or more)</FormLabel>
      {candidates.length === 0 && <Typography color="text.secondary">No lights, switches or plugs are free to group.</Typography>}
      {candidates.map((d) => (
        <FormControlLabel
          key={d.id}
          control={<Checkbox checked={checked.includes(d.id)} onChange={() => toggle(d.id)} />}
          label={d.room ? `${d.name} · ${d.room.name}` : d.name}
        />
      ))}
    </FormGroup>
  )
}
