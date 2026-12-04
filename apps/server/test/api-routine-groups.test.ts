import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { ApiHarness } from "./api-harness.js";
import { closeDb } from "./helpers.js";

let h: ApiHarness;
afterEach(() => h?.stop());
afterAll(closeDb);

const GROUP = `mutation($input: DeviceGroupInput!) { createDeviceGroup(input: $input) { id } }`;
const CREATE = `mutation($input: RoutineInput!) { createRoutine(input: $input) { id } }`;
const RUN = `mutation($id: ID!) { runRoutine(id: $id) }`;
const LAST = `query($id: ID!) { routine(id: $id) { lastRun { status problems { deviceName reason } } } }`;

const routine = (deviceId: string, action: Record<string, unknown>) => ({
  name: "Dinner",
  scope: "PERSONAL",
  steps: [{ kind: "SET", actions: [{ deviceId, ...action }] }],
  schedules: [],
});

async function kitchen(secondBrand: "TUYA" | "KASA") {
  h = await ApiHarness.start();
  const root = await h.user("Root", "ADMIN");
  const a = await h.device({ brand: "TUYA", kind: "LIGHT", name: "K1" });
  const b = await h.device({ brand: secondBrand, kind: "LIGHT", name: "K2" });
  const g = (await h.ok(root.token, GROUP, { input: { name: "Kitchen", memberIds: [a, b] } })).createDeviceGroup.id as string;
  return { root, g };
}

describe("routines with groups", () => {
  it("accept a brightness step on a group whose lights all dim", async () => {
    const { root, g } = await kitchen("TUYA");
    const r = await h.gql(root.token, CREATE, { input: routine(g, { on: true, brightness: 30 }) });
    expect(r.errors).toBeUndefined();
  });

  it("reject a brightness step on a group with a light that only switches", async () => {
    const { root, g } = await kitchen("KASA");
    const r = await h.gql(root.token, CREATE, { input: routine(g, { on: true, brightness: 30 }) });
    expect(r.errors?.[0]?.message).toBe("Kitchen can only be switched on or off");
  });

  it("record a group whose member didn't respond as a problem", async () => {
    const { root, g } = await kitchen("KASA");
    h.drivers.KASA.setStateImpl = async () => {
      throw new Error("no answer");
    };
    const id = (await h.ok(root.token, CREATE, { input: routine(g, { on: true }) })).createRoutine.id as string;
    await h.ok(root.token, RUN, { id });
    await vi.waitFor(async () => {
      const run = (await h.ok(root.token, LAST, { id })).routine.lastRun;
      expect(run).toEqual({ status: "FAILED", problems: [{ deviceName: "Kitchen", reason: "UNREACHABLE" }] });
    });
  });
});
