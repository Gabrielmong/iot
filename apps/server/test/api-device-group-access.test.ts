import { afterAll, afterEach, describe, expect, it } from "vitest";
import { ApiHarness, codes } from "./api-harness.js";
import { closeDb } from "./helpers.js";

let h: ApiHarness;
afterEach(() => h?.stop());
afterAll(closeDb);

const CREATE = `mutation($input: DeviceGroupInput!) { createDeviceGroup(input: $input) { id } }`;
const DEVICES = `{ devices { id } }`;
const SET = `mutation($id: ID!, $patch: StatePatchInput!) { setDeviceState(id: $id, patch: $patch) { id } }`;
const SAVE_ROUTINE = `mutation($input: RoutineInput!) { createRoutine(input: $input) { id } }`;

async function setup() {
  h = await ApiHarness.start();
  const root = await h.user("Root", "ADMIN");
  const ann = await h.user("Ann");
  const bob = await h.user("Bob");
  const a = await h.device({ brand: "TUYA", kind: "LIGHT", name: "A" });
  const b = await h.device({ brand: "TUYA", kind: "LIGHT", name: "B" });
  const g = (await h.ok(root.token, CREATE, { input: { name: "Kitchen", memberIds: [a, b] } })).createDeviceGroup.id as string;
  await h.grant(ann.id, g);
  return { ann, bob, a, b, g };
}

const ids = async (token: string) => ((await h.ok(token, DEVICES)).devices as { id: string }[]).map((d) => d.id).sort();

describe("access through a group", () => {
  it("a user granted only the group sees the group and its members", async () => {
    const { ann, a, b, g } = await setup();
    expect(await ids(ann.token)).toEqual([a, b, g].sort());
  });

  it("a user granted only the group may switch a member", async () => {
    const { ann, a } = await setup();
    expect((await h.ok(ann.token, SET, { id: a, patch: { on: true } })).setDeviceState.id).toBe(a);
  });

  it("a user granted only the group may use a member in a routine", async () => {
    const { ann, a } = await setup();
    const input = { name: "Evening", scope: "PERSONAL", steps: [{ kind: "SET", actions: [{ deviceId: a, on: true }] }], schedules: [] };
    const r = await h.gql(ann.token, SAVE_ROUTINE, { input });
    expect(r.errors).toBeUndefined();
  });

  it("a user with no grants neither sees nor switches the members", async () => {
    const { bob, a } = await setup();
    expect(await ids(bob.token)).toEqual([]);
    expect(codes(await h.gql(bob.token, SET, { id: a, patch: { on: true } }))).toEqual(["FORBIDDEN"]);
  });

  it("revoking the group grant hides the members again", async () => {
    const { ann, g } = await setup();
    await h.db.deviceGrant.deleteMany({ where: { userId: ann.id, deviceId: g } });
    expect(await ids(ann.token)).toEqual([]);
  });
});
