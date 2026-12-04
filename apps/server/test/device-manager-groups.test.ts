import { GraphQLError } from "graphql";
import { PubSub } from "graphql-subscriptions";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDriver } from "../src/devices/drivers/fake.js";
import { DeviceManager } from "../src/devices/manager.js";
import type { DeviceState } from "../src/devices/types.js";
import type { Brand, DeviceKind, PrismaClient } from "../src/generated/prisma/client.js";
import { silentLog } from "./api-harness.js";
import { closeDb, resetDb } from "./helpers.js";

const KEY = Buffer.alloc(32, 7);

let db: PrismaClient;
let govee: FakeDriver;
let kasa: FakeDriver;
let manager: DeviceManager;
let stateEvents: { deviceId: string; state: DeviceState }[];

beforeEach(async () => {
  db = await resetDb();
  const pubsub = new PubSub();
  stateEvents = [];
  await pubsub.subscribe("DEVICE_STATE", (p: { deviceId: string; state: DeviceState }) => stateEvents.push(p));
  govee = new FakeDriver("GOVEE");
  kasa = new FakeDriver("KASA");
  manager = new DeviceManager(db, [govee, kasa], pubsub, KEY, { log: silentLog });
});
afterEach(() => manager.stop());
afterAll(closeDb);

let n = 0;
const device = (name: string, brand: Brand, kind: DeviceKind = "LIGHT") =>
  db.device.create({ data: { brand, kind, externalId: `e${++n}`, name, ip: "10.0.0.5", adopted: true, config: {} } });

async function group(memberIds: string[], kind: DeviceKind = "LIGHT") {
  const g = await db.device.create({ data: { brand: "GROUP", kind, externalId: `g${++n}`, name: "Kitchen", adopted: true, config: {} } });
  await db.deviceGroupMember.createMany({ data: memberIds.map((deviceId, position) => ({ groupId: g.id, deviceId, position })) });
  return g;
}

async function kitchen() {
  const k1 = await device("Kitchen 1", "GOVEE");
  const k2 = await device("Kitchen 2", "GOVEE");
  const k3 = await device("Kitchen 3", "KASA");
  const g = await group([k1.id, k2.id, k3.id]);
  await manager.start();
  return { k1, k2, k3, g };
}

describe("DeviceManager groups", () => {
  it("fans a group command out to every member", async () => {
    const { k1, k2, k3, g } = await kitchen();
    await manager.setState(g.id, { on: true, brightness: 40 });
    expect(govee.commands).toEqual(
      expect.arrayContaining([
        { deviceId: k1.id, patch: { on: true, brightness: 40 } },
        { deviceId: k2.id, patch: { on: true, brightness: 40 } },
      ]),
    );
    expect(kasa.commands).toEqual([{ deviceId: k3.id, patch: { on: true } }]);
  });

  it("reports GROUP_PARTIAL naming the member that failed", async () => {
    const { k1, k2, g } = await kitchen();
    kasa.setStateImpl = async () => {
      throw new Error("no answer");
    };
    const err = await manager.setState(g.id, { on: true }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(GraphQLError);
    expect((err as GraphQLError).extensions).toMatchObject({ code: "GROUP_PARTIAL", deviceId: g.id, failed: ["Kitchen 3"] });
    expect(govee.commands.map((c) => c.deviceId).sort()).toEqual([k1.id, k2.id].sort());
  });

  it("reports DEVICE_UNREACHABLE when every member fails", async () => {
    const { g } = await kitchen();
    const fail = async () => {
      throw new Error("no answer");
    };
    govee.setStateImpl = fail;
    kasa.setStateImpl = fail;
    const err = await manager.setState(g.id, { on: false }).catch((e: unknown) => e);
    expect((err as GraphQLError).extensions).toMatchObject({ code: "DEVICE_UNREACHABLE", deviceId: g.id });
  });

  it("derives the group state from member reports", async () => {
    const { k1, k2, k3, g } = await kitchen();
    govee.pushState(k1.id, { online: true, light: { on: false, brightness: 10, mode: "white" } });
    govee.pushState(k2.id, { online: true, light: { on: true, brightness: 70, mode: "white" } });
    kasa.pushState(k3.id, { online: false });
    const expected = { online: true, light: { on: true, brightness: 70, mode: "white" } };
    expect(manager.getState(g.id)).toEqual(expected);
    await vi.waitFor(() => expect(stateEvents).toContainEqual({ deviceId: g.id, state: expected }));
  });

  it("removing a member keeps the group and recomputes its kind", async () => {
    const light = await device("Lamp", "GOVEE");
    const plug = await device("Fan", "KASA", "PLUG");
    const other = await device("Desk", "GOVEE");
    const g = await group([light.id, plug.id, other.id], "SWITCH");
    await manager.start();
    await manager.removeDevice(plug.id);
    const row = await db.device.findUniqueOrThrow({ where: { id: g.id } });
    expect(row.kind).toBe("LIGHT");
    expect(await db.deviceGroupMember.count({ where: { groupId: g.id } })).toBe(2);
  });

  it("removing the last member deletes the group", async () => {
    const lamp = await device("Lamp", "GOVEE");
    const g = await group([lamp.id]);
    await manager.start();
    await manager.removeDevice(lamp.id);
    expect(await db.device.findUnique({ where: { id: g.id } })).toBeNull();
  });
});
