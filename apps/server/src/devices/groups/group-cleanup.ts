import type { Prisma } from "../../generated/prisma/client.js";
import { groupKind } from "./group-kind.js";

/**
 * Inside a removal transaction, before `removedIds` are deleted: takes them out of their groups, then
 * deletes groups left with no members (and their grants) and recomputes the kind of the others.
 * Returns the ids of the groups it deleted.
 */
export async function pruneGroupsAfterRemoval(tx: Prisma.TransactionClient, removedIds: string[]): Promise<string[]> {
  const memberships = await tx.deviceGroupMember.findMany({
    where: { deviceId: { in: removedIds }, groupId: { notIn: removedIds } },
    select: { groupId: true },
  });
  const groupIds = [...new Set(memberships.map((m) => m.groupId))];
  if (groupIds.length === 0) return [];
  await tx.deviceGroupMember.deleteMany({ where: { deviceId: { in: removedIds } } });
  const deleted: string[] = [];
  for (const groupId of groupIds) {
    const left = await tx.deviceGroupMember.findMany({ where: { groupId }, select: { device: { select: { kind: true } } } });
    if (left.length > 0) {
      await tx.device.update({ where: { id: groupId }, data: { kind: groupKind(left.map((m) => m.device.kind)) } });
      continue;
    }
    await tx.deviceGrant.deleteMany({ where: { deviceId: groupId } });
    await tx.device.delete({ where: { id: groupId } });
    deleted.push(groupId);
  }
  return deleted;
}
