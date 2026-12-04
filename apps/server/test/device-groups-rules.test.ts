import { describe, expect, it } from "vitest";
import { groupKind } from "../src/devices/groups/group-kind.js";
import { groupState } from "../src/devices/groups/group-state.js";
import { supportsLightDetails } from "../src/devices/groups/light-support.js";
import { memberPatch } from "../src/devices/groups/member-patch.js";

const red = { r: 255, g: 0, b: 0 };

describe("supportsLightDetails", () => {
  it("is true for a group whose members all take details", () => {
    const members = [{ kind: "LIGHT" as const, brand: "GOVEE" as const }, { kind: "LIGHT" as const, brand: "TUYA" as const }];
    expect(supportsLightDetails({ kind: "LIGHT", brand: "GROUP", members })).toBe(true);
  });

  it("is false when one member only switches", () => {
    const members = [{ kind: "LIGHT" as const, brand: "GOVEE" as const }, { kind: "LIGHT" as const, brand: "KASA" as const }];
    expect(supportsLightDetails({ kind: "LIGHT", brand: "GROUP", members })).toBe(false);
  });

  it("is false for a group with no members", () => {
    expect(supportsLightDetails({ kind: "LIGHT", brand: "GROUP", members: [] })).toBe(false);
  });

  it("keeps the brand rule for ordinary devices", () => {
    expect(supportsLightDetails({ kind: "LIGHT", brand: "GOVEE" })).toBe(true);
    expect(supportsLightDetails({ kind: "LIGHT", brand: "KASA" })).toBe(false);
  });
});

describe("groupState", () => {
  it("takes brightness and color from the first member that is on", () => {
    const s = groupState("LIGHT", [
      { online: true, light: { on: false, brightness: 10, mode: "white" } },
      { online: true, light: { on: true, brightness: 70, mode: "color", color: red } },
    ]);
    expect(s).toEqual({ online: true, light: { on: true, brightness: 70, mode: "color", color: red } });
  });

  it("falls back to the first online member when none is on", () => {
    const s = groupState("LIGHT", [{ online: false }, { online: true, light: { on: false, brightness: 40, mode: "white" } }]);
    expect(s).toEqual({ online: true, light: { on: false, brightness: 40, mode: "white" } });
  });

  it("reports on/off for a switch group", () => {
    const s = groupState("SWITCH", [{ online: true, on: false }, { online: true, light: { on: true, brightness: 5, mode: "white" } }]);
    expect(s).toEqual({ online: true, on: true });
  });

  it("is offline when no member is online", () => {
    expect(groupState("LIGHT", [{ online: false }])).toEqual({ online: false });
  });

  it("gives a light group a full-brightness light when the chosen member only reports on", () => {
    expect(groupState("LIGHT", [{ online: true, on: true }])).toEqual({ online: true, light: { on: true, brightness: 100, mode: "white" } });
  });
});

describe("memberPatch", () => {
  it("sends only on/off to a member without light details", () => {
    expect(memberPatch({ kind: "LIGHT", brand: "KASA" }, { on: true, brightness: 50 })).toEqual({ on: true });
  });

  it("sends nothing to such a member when the patch has no on/off", () => {
    expect(memberPatch({ kind: "LIGHT", brand: "KASA" }, { brightness: 50 })).toBeNull();
  });

  it("sends the whole patch to a full light", () => {
    expect(memberPatch({ kind: "LIGHT", brand: "GOVEE" }, { on: true, brightness: 50, color: red })).toEqual({ on: true, brightness: 50, color: red });
  });
});

describe("groupKind", () => {
  it("is LIGHT when every member is a light", () => {
    expect(groupKind(["LIGHT", "LIGHT"])).toBe("LIGHT");
  });

  it("is SWITCH when any member is not a light", () => {
    expect(groupKind(["LIGHT", "PLUG"])).toBe("SWITCH");
  });
});
