import { badInput } from "../api-errors.js";
import type { DeviceKind, PrismaClient } from "../generated/prisma/client.js";
import { groupKind } from "../devices/groups/group-kind.js";
import { GROUPABLE } from "./device-group-validate.js";

/** A device in a group can only become another kind a group accepts. */
export async function assertMemberKind(prisma: PrismaClient, id: string, kind: DeviceKind): Promise<void> {
  if (GROUPABLE.has(kind)) return;
  const m = await prisma.deviceGroupMember.findUnique({ where: { deviceId: id }, select: { device: { select: { name: true } }, group: { select: { name: true } } } });
  if (m) throw badInput(`Remove ${m.device.name} from ${m.group.name} first`);
}

/** An outlet can't be adopted while its strip is in a group (a group never holds a strip with adopted outlets). */
export async function assertParentUngrouped(prisma: PrismaClient, id: string): Promise<void> {
  const device = await prisma.device.findUnique({ where: { id }, select: { parentId: true } });
  if (!device?.parentId) return;
  const m = await prisma.deviceGroupMember.findUnique({ where: { deviceId: device.parentId }, select: { device: { select: { name: true } }, group: { select: { name: true } } } });
  if (m) throw badInput(`${m.device.name} is in ${m.group.name}: remove it from the group first`);
}

/** After a member's kind changed, the group's kind follows its members again. */
export async function syncGroupKindOf(prisma: PrismaClient, id: string): Promise<void> {
  const m = await prisma.deviceGroupMember.findUnique({ where: { deviceId: id }, select: { groupId: true } });
  if (!m) return;
  const members = await prisma.deviceGroupMember.findMany({ where: { groupId: m.groupId }, select: { device: { select: { kind: true } } } });
  await prisma.device.update({ where: { id: m.groupId }, data: { kind: groupKind(members.map((x) => x.device.kind)) } });
}
