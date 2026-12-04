import type { StatePatch } from "../types.js";
import type { GroupMember } from "./group-index.js";
import { memberPatch } from "./member-patch.js";

/** Who answered a group command: ids of members that took it, names of members that didn't. */
export type GroupCommandResult = { ok: string[]; failed: string[] };

/**
 * Sends each member the part of `patch` it can take, all at once. Members left with nothing to do are
 * skipped and count as neither ok nor failed.
 */
export async function runGroupCommand(
  members: readonly GroupMember[],
  patch: StatePatch,
  send: (memberId: string, patch: StatePatch) => Promise<void>,
): Promise<GroupCommandResult> {
  const jobs = members.flatMap((m) => {
    const p = memberPatch(m, patch);
    return p ? [{ member: m, run: send(m.id, p) }] : [];
  });
  const settled = await Promise.allSettled(jobs.map((j) => j.run));
  const result: GroupCommandResult = { ok: [], failed: [] };
  settled.forEach((s, i) => {
    if (s.status === "fulfilled") result.ok.push(jobs[i].member.id);
    else result.failed.push(jobs[i].member.name);
  });
  return result;
}
