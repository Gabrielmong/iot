import { badInput } from "../api-errors.js";
import type { DeviceKind, PrismaClient } from "../generated/prisma/client.js";

export const GROUPABLE = new Set<DeviceKind>(["LIGHT", "SWITCH", "PLUG"]);

/**
 * Throws BAD_USER_INPUT unless `memberIds` are 2+ distinct adopted lights, switches or plugs that are not
 * groups, not power strips with adopted outlets, and not in a group other than `groupId`.
 * Returns the members' kinds in input order.
 */
export async function assertGroupMembers(prisma: PrismaClient, memberIds: string[], groupId?: string): Promise<DeviceKind[]> {
  if (new Set(memberIds).size !== memberIds.length) throw badInput("A device can be in the group only once");
  if (memberIds.length < 2) throw badInput("A group needs at least 2 devices");
  const rows = await prisma.device.findMany({
    where: { id: { in: memberIds } },
    include: { children: { where: { adopted: true }, select: { id: true } }, membership: { include: { group: { select: { name: true } } } } },
  });
  if (rows.length !== memberIds.length) throw badInput("Unknown device");
  for (const d of rows) {
    if (!d.adopted || d.brand === "GROUP" || !GROUPABLE.has(d.kind) || d.children.length > 0) throw badInput(`${d.name} can't be in a group`);
    if (d.membership && d.membership.groupId !== groupId) throw badInput(`${d.name} is already in ${d.membership.group.name}`);
  }
  const byId = new Map(rows.map((d) => [d.id, d.kind]));
  return memberIds.map((id) => byId.get(id)!);
}
