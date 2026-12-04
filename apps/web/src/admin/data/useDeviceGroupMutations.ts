import { useMutation } from '@apollo/client/react'
import { useCallback } from 'react'
import type { DeviceGroupInput } from '../../gql/graphql'
import { CREATE_DEVICE_GROUP, UPDATE_DEVICE_GROUP } from './documents'

const refresh = { refetchQueries: ['AdminDevices'], awaitRefetchQueries: true }

/** `save(input, id?)`: creates a group, or updates the one with `id`. Rejects on failure. */
export function useSaveDeviceGroup() {
  const [create] = useMutation(CREATE_DEVICE_GROUP, refresh)
  const [update] = useMutation(UPDATE_DEVICE_GROUP, refresh)
  return useCallback(
    (input: DeviceGroupInput, id?: string) => (id ? update({ variables: { id, input } }) : create({ variables: { input } })),
    [create, update],
  )
}
