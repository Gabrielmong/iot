import { CombinedGraphQLErrors } from '@apollo/client/errors'

/** Snackbar text for a failed `setDeviceState`. */
export function commandErrorMessage(error: unknown, deviceName: string): string {
  const errors = CombinedGraphQLErrors.is(error) ? error.errors : []
  const failed = errors.find((e) => e.extensions?.code === 'GROUP_PARTIAL')?.extensions?.failed
  if (Array.isArray(failed) && failed.length > 0) return `${failed.join(', ')} didn't respond`
  const notReady = errors.some((e) => e.extensions?.code === 'DEVICE_NOT_READY')
  return notReady ? `${deviceName} needs setup` : `Couldn't reach ${deviceName}`
}
