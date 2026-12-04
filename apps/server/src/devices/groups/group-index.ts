import type { Brand, DeviceKind, PrismaClient } from "../../generated/prisma/client.js";

export type GroupMember = { id: string; kind: DeviceKind; brand: Brand; name: string };
type Group = { kind: DeviceKind; members: GroupMember[] };

/** The adopted groups and their members (in position order), as last loaded from the database. */
export class GroupIndex {
  private groups = new Map<string, Group>();
  private groupByMember = new Map<string, string>();

  async load(prisma: PrismaClient): Promise<void> {
    const rows = await prisma.device.findMany({
      where: { brand: "GROUP", adopted: true },
      select: {
        id: true,
        kind: true,
        members: { orderBy: { position: "asc" }, select: { device: { select: { id: true, kind: true, brand: true, name: true } } } },
      },
    });
    this.groups = new Map(rows.map((g) => [g.id, { kind: g.kind, members: g.members.map((m) => m.device) }]));
    this.groupByMember = new Map(rows.flatMap((g) => g.members.map((m) => [m.device.id, g.id] as const)));
  }

  groupOf(deviceId: string): string | undefined {
    return this.groupByMember.get(deviceId);
  }

  membersOf(groupId: string): GroupMember[] {
    return this.groups.get(groupId)?.members ?? [];
  }

  kindOf(groupId: string): DeviceKind | undefined {
    return this.groups.get(groupId)?.kind;
  }

  groupIds(): string[] {
    return [...this.groups.keys()];
  }
}
