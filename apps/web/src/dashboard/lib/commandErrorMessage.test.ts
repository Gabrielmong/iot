import { CombinedGraphQLErrors } from '@apollo/client/errors'
import { commandErrorMessage } from './commandErrorMessage'

const graphqlError = (code: string) =>
  new CombinedGraphQLErrors({ errors: [{ message: code, extensions: { code } }] })

describe('commandErrorMessage', () => {
  it('says the device could not be reached', () => {
    expect(commandErrorMessage(graphqlError('DEVICE_UNREACHABLE'), 'Lamp')).toBe("Couldn't reach Lamp")
    expect(commandErrorMessage(new Error('network down'), 'Lamp')).toBe("Couldn't reach Lamp")
  })

  it('says a not-ready device needs setup', () => {
    expect(commandErrorMessage(graphqlError('DEVICE_NOT_READY'), 'Lamp')).toBe('Lamp needs setup')
  })

  it('names the members of a group that did not respond', () => {
    const error = new CombinedGraphQLErrors({
      errors: [{ message: 'partial', extensions: { code: 'GROUP_PARTIAL', failed: ['Kitchen 3', 'Kitchen 4'] } }],
    })
    expect(commandErrorMessage(error, 'Kitchen')).toBe("Kitchen 3, Kitchen 4 didn't respond")
  })
})
