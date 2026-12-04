import type { PrismaClient } from "../generated/prisma/client.js";

/** A device is granted to the user directly, or through a grant on the group it belongs to. */
export const grantedTo = (userId: string) => ({
  OR: [{ grants: { some: { userId } } }, { membership: { group: { grants: { some: { userId } } } } }],
});

/** Ids of the devices granted to the user, directly or through their group; `ids` narrows the lookup. */
export async function grantedDeviceIds(prisma: PrismaClient, userId: string, ids?: string[]): Promise<Set<string>> {
  const rows = await prisma.device.findMany({ where: { ...(ids ? { id: { in: ids } } : {}), ...grantedTo(userId) }, select: { id: true } });
  return new Set(rows.map((r) => r.id));
}
