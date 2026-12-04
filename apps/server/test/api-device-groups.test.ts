import { afterAll, afterEach, describe, expect, it } from "vitest";
import { ApiHarness, codes } from "./api-harness.js";
import { closeDb } from "./helpers.js";

let h: ApiHarness;
afterEach(() => h?.stop());
afterAll(closeDb);

const ADMIN_FIELDS = `id name brand kind groupId memberIds room { id }`;
const CREATE = `mutation($input: DeviceGroupInput!) { createDeviceGroup(input: $input) { ${ADMIN_FIELDS} } }`;
const UPDATE = `mutation($id: ID!, $input: DeviceGroupInput!) { updateDeviceGroup(id: $id, input: $input) { ${ADMIN_FIELDS} } }`;
const DEVICES = `{ devices { id brand groupId members { id } } }`;
const REMOVE = `mutation($id: ID!) { removeDevice(id: $id) }`;
const SET = `mutation($id: ID!, $patch: StatePatchInput!) { setDeviceState(id: $id, patch: $patch) { id state { online } } }`;

const light = (name: string) => h.device({ brand: "TUYA", kind: "LIGHT", name });
const input = (memberIds: string[], over: Record<string, unknown> = {}) => ({ name: "Kitchen", memberIds, ...over });

describe("device groups API", () => {
  it("an admin creates a group of lights that shows with its members", async () => {
    h = await ApiHarness.start();
    const root = await h.user("Root", "ADMIN");
    const [a, b] = [await light("A"), await light("B")];
    const g = (await h.ok(root.token, CREATE, { input: input([b, a]) })).createDeviceGroup;
    expect(g).toMatchObject({ name: "Kitchen", brand: "GROUP", kind: "LIGHT", memberIds: [b, a], groupId: null });
    const devices = (await h.ok(root.token, DEVICES)).devices as { id: string; groupId: string | null; members: { id: string }[] }[];
    expect(devices.find((d) => d.id === g.id)?.members.map((m) => m.id)).toEqual([b, a]);
    expect(devices.find((d) => d.id === a)?.groupId).toBe(g.id);
  });

  it("rejects too few members, cameras, members of another group, groups and non-admins", async () => {
    h = await ApiHarness.start();
    const root = await h.user("Root", "ADMIN");
    const ann = await h.user("Ann");
    const [a, b, c] = [await light("A"), await light("B"), await light("C")];
    const cam = await h.device({ brand: "SWANN", kind: "CAMERA" });
    const g = (await h.ok(root.token, CREATE, { input: input([a, b]) })).createDeviceGroup;
    const bad = async (memberIds: string[]) => codes(await h.gql(root.token, CREATE, { input: input(memberIds) }));
    expect(await bad([c])).toEqual(["BAD_USER_INPUT"]);
    expect(await bad([c, cam])).toEqual(["BAD_USER_INPUT"]);
    expect(await bad([c, a])).toEqual(["BAD_USER_INPUT"]);
    expect(await bad([c, g.id])).toEqual(["BAD_USER_INPUT"]);
    expect(codes(await h.gql(ann.token, CREATE, { input: input([c, a]) }))).toEqual(["FORBIDDEN"]);
  });

  it("update replaces the members and recomputes the kind", async () => {
    h = await ApiHarness.start();
    const root = await h.user("Root", "ADMIN");
    const [a, b] = [await light("A"), await light("B")];
    const plug = await h.device({ name: "Fan" });
    const g = (await h.ok(root.token, CREATE, { input: input([a, b]) })).createDeviceGroup;
    const updated = (await h.ok(root.token, UPDATE, { id: g.id, input: input([a, plug], { name: "Corner" }) })).updateDeviceGroup;
    expect(updated).toMatchObject({ name: "Corner", kind: "SWITCH", memberIds: [a, plug] });
    const devices = (await h.ok(root.token, DEVICES)).devices as { id: string; groupId: string | null }[];
    expect(devices.find((d) => d.id === b)?.groupId).toBeNull();
  });

  it("changing a member's type recomputes the group's kind, and a non-groupable type is refused", async () => {
    h = await ApiHarness.start();
    const root = await h.user("Root", "ADMIN");
    const [a, b] = [await light("A"), await light("B")];
    const g = (await h.ok(root.token, CREATE, { input: input([a, b]) })).createDeviceGroup;
    const KIND = `mutation($id: ID!, $kind: DeviceKind) { updateDevice(id: $id, kind: $kind) { id } }`;
    await h.ok(root.token, KIND, { id: b, kind: "SWITCH" });
    const kinds = (await h.ok(root.token, `{ adminDevices { id kind } }`)).adminDevices as { id: string; kind: string }[];
    expect(kinds.find((d) => d.id === g.id)?.kind).toBe("SWITCH");
    const refused = await h.gql(root.token, KIND, { id: b, kind: "CAMERA" });
    expect(codes(refused)).toEqual(["BAD_USER_INPUT"]);
    expect(refused.errors?.[0]?.message).toBe("Remove B from Kitchen first");
  });

  it("refuses adopting an outlet of a strip that is in a group", async () => {
    h = await ApiHarness.start();
    const root = await h.user("Root", "ADMIN");
    const [strip, a] = [await h.device({ name: "Strip", kind: "SWITCH" }), await light("A")];
    await h.ok(root.token, CREATE, { input: input([strip, a]) });
    const outlet = await h.device({ name: "Outlet", kind: "SWITCH", parentId: strip, adopted: false });
    const ADOPT = `mutation($id: ID!) { adoptDevice(id: $id, name: "Coffee") { id } }`;
    const refused = await h.gql(root.token, ADOPT, { id: outlet });
    expect(codes(refused)).toEqual(["BAD_USER_INPUT"]);
    expect(refused.errors?.[0]?.message).toBe("Strip is in Kitchen: remove it from the group first");
  });

  it("removing a group leaves its members adopted and ungrouped", async () => {
    h = await ApiHarness.start();
    const root = await h.user("Root", "ADMIN");
    const [a, b] = [await light("A"), await light("B")];
    const g = (await h.ok(root.token, CREATE, { input: input([a, b]) })).createDeviceGroup;
    await h.ok(root.token, REMOVE, { id: g.id });
    const devices = (await h.ok(root.token, DEVICES)).devices as { id: string; groupId: string | null }[];
    expect(devices.map((d) => [d.id, d.groupId]).sort()).toEqual([[a, null], [b, null]].sort());
  });

  it("switching a group switches its members", async () => {
    h = await ApiHarness.start();
    const root = await h.user("Root", "ADMIN");
    const [a, b] = [await light("A"), await light("B")];
    const g = (await h.ok(root.token, CREATE, { input: input([a, b]) })).createDeviceGroup;
    expect((await h.ok(root.token, SET, { id: g.id, patch: { on: true } })).setDeviceState.id).toBe(g.id);
    expect(h.drivers.TUYA.commands.map((c) => c.deviceId).sort()).toEqual([a, b].sort());
  });
});
