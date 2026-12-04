import { randomUUID } from "node:crypto";
import { badInput, notFound } from "../api-errors.js";
import { groupKind } from "../devices/groups/group-kind.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { publishDevicesChanged } from "../graphql/pubsub.js";
import type { ServiceDeps } from "./deps.js";
import { assertGroupMembers } from "./device-group-validate.js";
import { deviceRow, type DeviceRow } from "./device-rows.js";
import { parseName } from "./user-input.js";

type Deps = Pick<ServiceDeps, "prisma" | "pubsub" | "manager">;
export type DeviceGroupInput = { name: string; roomId?: string | null; memberIds: string[] };

/** Creates a group device with its members (in the given order); it is adopted and controllable at once. */
export async function createDeviceGroup(deps: Deps, input: DeviceGroupInput): Promise<DeviceRow> {
  const fields = await groupFields(deps.prisma, input);
  const kinds = await assertGroupMembers(deps.prisma, input.memberIds);
  const group = await deps.prisma.device.create({
    data: {
      ...fields,
      brand: "GROUP",
      kind: groupKind(kinds),
      externalId: randomUUID(),
      adopted: true,
      config: {},
      members: { create: input.memberIds.map((deviceId, position) => ({ deviceId, position })) },
    },
  });
  return announce(deps, group.id);
}

/** Renames, moves and replaces the members of a group; its kind follows the new members. */
export async function updateDeviceGroup(deps: Deps, id: string, input: DeviceGroupInput): Promise<DeviceRow> {
  const current = await deps.prisma.device.findUnique({ where: { id }, select: { brand: true } });
  if (current?.brand !== "GROUP") throw notFound("Group");
  const fields = await groupFields(deps.prisma, input);
  const kinds = await assertGroupMembers(deps.prisma, input.memberIds, id);
  await deps.prisma.$transaction([
    deps.prisma.deviceGroupMember.deleteMany({ where: { groupId: id } }),
    deps.prisma.device.update({
      where: { id },
      data: { ...fields, kind: groupKind(kinds), members: { create: input.memberIds.map((deviceId, position) => ({ deviceId, position })) } },
    }),
  ]);
  return announce(deps, id);
}

async function groupFields(prisma: PrismaClient, input: DeviceGroupInput) {
  const roomId = input.roomId ?? null;
  if (roomId !== null && !(await prisma.room.findUnique({ where: { id: roomId } }))) throw badInput("Unknown room");
  return { name: parseName(input.name, "Group name"), roomId };
}

async function announce(deps: Deps, id: string): Promise<DeviceRow> {
  await deps.manager.refresh();
  await publishDevicesChanged(deps.pubsub);
  const row = await deviceRow(deps.prisma, id);
  if (!row) throw notFound("Group");
  return row;
}
