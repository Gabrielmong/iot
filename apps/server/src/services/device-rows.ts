import type { Device, PrismaClient, Room, User } from "../generated/prisma/client.js";

import { grantedTo } from "./granted-ids.js";
import { GUEST_HIDDEN_KINDS, isGuest } from "./guest-rules.js";

/** A device with its room, the group it is in and (for a group) its member ids in order, as the API shows it. */
export type DeviceRow = Device & { room: Room | null; membership: { groupId: string } | null; members: { deviceId: string }[] };

export const withRoom = {
  room: true,
  membership: { select: { groupId: true } },
  members: { orderBy: { position: "asc" }, select: { deviceId: true } },
} as const;

/** Adopted devices the user may see: all of them for an admin, granted ones (directly or via their group) for a user. `id` narrows to one device. */
export function visibleDevices(prisma: PrismaClient, user: Pick<User, "id" | "role">, id?: string): Promise<DeviceRow[]> {
  return prisma.device.findMany({ where: { ...visibleTo(user), ...(id === undefined ? {} : { id }) }, include: withRoom, orderBy: { name: "asc" } });
}

function visibleTo(user: Pick<User, "id" | "role">) {
  const granted = user.role === "ADMIN" ? {} : grantedTo(user.id);
  const guestKinds = isGuest(user) ? { kind: { notIn: [...GUEST_HIDDEN_KINDS] } } : {};
  return { adopted: true, ...granted, ...guestKinds };
}

/** Every known device, adopted first. */
export function allDevices(prisma: PrismaClient): Promise<DeviceRow[]> {
  return prisma.device.findMany({ include: withRoom, orderBy: [{ adopted: "desc" }, { name: "asc" }] });
}

export function deviceRow(prisma: PrismaClient, id: string): Promise<DeviceRow | null> {
  return prisma.device.findUnique({ where: { id }, include: withRoom });
}

/** The members of a group the user may see, in position order. */
export function groupMemberRows(prisma: PrismaClient, user: Pick<User, "id" | "role">, groupId: string): Promise<DeviceRow[]> {
  return prisma.device.findMany({ where: { ...visibleTo(user), membership: { groupId } }, include: withRoom, orderBy: { membership: { position: "asc" } } });
}
