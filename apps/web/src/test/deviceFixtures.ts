import type { DeviceFieldsFragment } from '../gql/graphql'

type Device = DeviceFieldsFragment
type Light = NonNullable<Device['state']['light']>

export type DeviceOpts = Partial<Pick<Device, 'id' | 'name' | 'brand' | 'kind' | 'status' | 'parentId' | 'groupId' | 'room'>> & {
  /** A group's members as (kind, brand) pairs; ids m1, m2, … unless given. */
  members?: { id?: string; kind: Device['kind']; brand: Device['brand'] }[]
  online?: boolean
  on?: boolean | null
  computer?: Device['computer']
}

type Computer = NonNullable<Device['computer']>

/** A PC's ComputerInfo: no agent and no stats/power rights unless given. */
export function computerFixture(o: Partial<Omit<Computer, '__typename'>> = {}): Computer {
  return {
    __typename: 'ComputerInfo',
    confirmable: true,
    rdpAddress: null,
    wake: null,
    canStats: false,
    canPower: false,
    ...o,
    agent: o.agent ? { __typename: 'AgentInfo', ...o.agent } : null,
  } as Computer
}

/** A device as the server returns it (with `__typename`s so the Apollo cache normalizes it). */
export function deviceFixture(o: DeviceOpts = {}, light: Light | null = null): Device {
  const room = o.room === undefined ? { id: 'r1', name: 'Living room' } : o.room
  const device = {
    __typename: 'Device',
    id: o.id ?? 'd1',
    name: o.name ?? 'Desk lamp',
    brand: o.brand ?? 'TUYA',
    kind: o.kind ?? 'PLUG',
    model: null,
    room: room && { __typename: 'Room', ...room },
    parentId: o.parentId ?? null,
    groupId: o.groupId ?? null,
    members: (o.members ?? []).map((m, i) => ({ __typename: 'Device', id: m.id ?? `m${i + 1}`, kind: m.kind, brand: m.brand })),
    status: o.status ?? 'OK',
    connection: 'LOCAL',
    tv: null,
    computer: o.computer !== undefined ? o.computer : (o.kind === 'COMPUTER' ? computerFixture() : null),
    state: {
      __typename: 'DeviceState',
      online: o.online ?? true,
      // Like the server: lights report on/off only in `light.on`; `state.on` is null.
      on: o.on !== undefined ? o.on : light ? null : false,
      light: light && { __typename: 'LightState', ...light, color: light.color && { __typename: 'Rgb', ...light.color } },
    },
  }
  return device as Device
}

/** A Govee/Tuya light; defaults to on, purple, 70%. */
export function lightFixture(light: Partial<Light> = {}, o: DeviceOpts = {}): Device {
  const full: Light = {
    on: true,
    brightness: 70,
    mode: 'color',
    color: { r: 155, g: 89, b: 255 },
    colorTempK: null,
    ...light,
  }
  return deviceFixture({ kind: 'LIGHT', brand: 'GOVEE', ...o }, full)
}
