import { createDeviceGroup, updateDeviceGroup, type DeviceGroupInput } from "../../services/device-groups.js";
import { groupMemberRows } from "../../services/device-rows.js";
import { adminDeviceView } from "../admin-device.js";
import type { ApiContext } from "../context.js";
import { requireAdmin, requireUser } from "../guards.js";
import { toApiDevice } from "../mappers.js";

/** Groups are created and edited by admins; they are removed with removeDevice like any device. */
export const deviceGroupResolvers = {
  Device: {
    /** The group's members the viewer may see, in order, with live state; empty for other devices. */
    members: async (parent: { id: string; brand: string }, _: unknown, ctx: ApiContext) => {
      if (parent.brand !== "GROUP") return [];
      const user = requireUser(ctx);
      const rows = await groupMemberRows(ctx.prisma, user, parent.id);
      return rows.map((row) => toApiDevice(row, ctx.manager.getState(row.id), user));
    },
  },
  Mutation: {
    createDeviceGroup: async (_: unknown, { input }: { input: DeviceGroupInput }, ctx: ApiContext) => {
      requireAdmin(ctx);
      return adminDeviceView(ctx)(await createDeviceGroup(ctx.deps, input));
    },
    updateDeviceGroup: async (_: unknown, { id, input }: { id: string; input: DeviceGroupInput }, ctx: ApiContext) => {
      requireAdmin(ctx);
      return adminDeviceView(ctx)(await updateDeviceGroup(ctx.deps, id, input));
    },
  },
};
