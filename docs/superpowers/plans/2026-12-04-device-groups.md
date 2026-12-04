# Device Groups Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let an admin combine lights/switches/plugs into a group that is a single `Device` (brand `GROUP`): one tile, commands fan out to every member, state is derived from members, members are hidden on the dashboard and controllable from the group's page.

**Architecture:** A group is a `Device` row with virtual brand `GROUP` plus `DeviceGroupMember` rows. `DeviceManager.setState` fans group commands out to members (each through its own driver/guard/timeout) and derives the group's cached state from member states. A grant on a group counts as a grant on each member everywhere. The web reuses device tiles/pages; it hides grouped members and adds a members card and an admin group dialog.

**Tech Stack:** Node + TypeScript, Prisma 7 (Postgres), Apollo GraphQL (SDL in `apps/server/src/graphql/schema.graphql`), vitest; React + MUI + Apollo Client with graphql-codegen (`pnpm codegen`), vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-04-device-groups-design.md`

## Global Constraints

- Membership must NOT use `Device.parentId` (that is power-strip outlets).
- A device is in at most one group; groups can't contain groups; members are adopted `LIGHT`/`SWITCH`/`PLUG`, not a strip with adopted outlets; create/update require 2+ members.
- Group `kind` = `LIGHT` if every member is `LIGHT`, else `SWITCH`; recomputed on every membership change.
- Group state: `online` = any member online; on = any online member on; brightness/color = first member (by `position`) that is on, else first online member.
- Light details (brightness/color/white temp) for a group only if every member supports them (today: `LIGHT` of brand `GOVEE` or `TUYA`).
- Fan-out is parallel (`Promise.allSettled`), each member under the normal command timeout. All ok → ok; some fail → `GROUP_PARTIAL` (extensions: `deviceId`, `failed: string[]` of member names); all fail → `DEVICE_UNREACHABLE`.
- Removing a group never removes members. A group left with 0 members is deleted; 1 member is allowed.
- Access "everywhere": grant on a group ⇒ access to each member in every query/guard/routine check. PC `power`/`stats` permissions are not inherited (members are never PCs).
- Files stay small and single-purpose (project rule: no big files/components).

## Review Focus

1. A member goes offline mid-command → group command reports `GROUP_PARTIAL` naming it, others changed; group tile state still reflects the online members.
2. A member device is removed → group survives with the rest, kind recomputed; last member removed → group row gone and `devicesChanged` published.
3. Mixed group (Govee + Kasa bulb) → web hides brightness/color; a routine step with brightness on that group is rejected at save and trimmed at run time.
4. Outlet in a group → its strip tile is still shown (not hidden by the outlet's `parentId`).
5. User granted only the group → sees members on the group page, can toggle a member, can use a member in a routine; a user with no grants sees neither.

---

### Task 1: Schema and migration

**Files:**
- Modify: `apps/server/prisma/schema.prisma` (enum `Brand`, model `Device`, new model)
- Create: `apps/server/prisma/migrations/20261204120000_device_groups/migration.sql` (via `prisma migrate dev --name device_groups`)
- Modify: `apps/server/src/graphql/schema.graphql` line 7 (`enum Brand` += `GROUP`)
- Modify: `apps/web/src/admin/lib/deviceLabels.ts` (`BRAND_LABELS.GROUP = 'Group'`) and any other exhaustive `Brand` maps `tsc` flags

**Interfaces:**
- Produces: `Brand.GROUP`; model
  ```prisma
  model DeviceGroupMember {
    groupId  String
    group    Device @relation("GroupMembers", fields: [groupId], references: [id], onDelete: Cascade)
    deviceId String @unique
    device   Device @relation("GroupMembership", fields: [deviceId], references: [id], onDelete: Cascade)
    position Int
    @@id([groupId, deviceId])
  }
  ```
  and on `Device`: `members DeviceGroupMember[] @relation("GroupMembers")`, `membership DeviceGroupMember? @relation("GroupMembership")`.

- [ ] **Step 1:** Edit the schema, run `pnpm --filter @home/server exec prisma migrate dev --name device_groups`; expect a new migration folder and regenerated client.
- [ ] **Step 2:** Run `pnpm --filter @home/server exec tsc --noEmit` and `pnpm --filter @home/web typecheck`; fix exhaustive `Brand` records it reports (label "Group"). Expected: no errors.
- [ ] **Step 3:** Run `pnpm --filter @home/server test`; expected: all pass.
- [ ] **Step 4:** Commit `feat(groups): device group schema`.

### Task 2: Pure group rules (server)

**Files:**
- Create: `apps/server/src/devices/groups/light-support.ts`
- Create: `apps/server/src/devices/groups/group-state.ts`
- Create: `apps/server/src/devices/groups/member-patch.ts`
- Create: `apps/server/src/devices/groups/group-kind.ts`
- Modify: `apps/server/src/routines/action-rules.ts` (import `supportsLightDetails` from the new module; delete its local copy)
- Test: `apps/server/test/device-groups-rules.test.ts`

**Interfaces:**
- Produces:
  - `type Capable = { kind: DeviceKind; brand: Brand; members?: { kind: DeviceKind; brand: Brand }[] }`
  - `supportsLightDetails(d: Capable): boolean` — for `GROUP`: `members` non-empty and every member supports details; otherwise current rule.
  - `groupState(kind: DeviceKind, members: DeviceState[]): DeviceState` — `members` in position order. Kind `LIGHT` → `{ online, light }` (light from the chosen member; if that member has only `on`, `{ on, brightness: 100, mode: 'white' }`; `light.on` = any online on); kind `SWITCH` → `{ online, on }`. No online member → `{ online: false }`.
  - `memberPatch(member: Capable, patch: StatePatch): StatePatch | null` — member without light details gets `{ on }` only (null if `patch.on` undefined).
  - `groupKind(memberKinds: DeviceKind[]): DeviceKind` — `LIGHT` if all `LIGHT`, else `SWITCH`.

- [ ] **Step 1: Write failing tests** in `device-groups-rules.test.ts`:
  - `supportsLightDetails` true for GROUP of [GOVEE LIGHT, TUYA LIGHT]; false for [GOVEE LIGHT, KASA LIGHT]; false for GROUP with `members: []`.
  - `groupState("LIGHT", [{online:true, light:{on:false,brightness:10,mode:'white'}}, {online:true, light:{on:true,brightness:70,mode:'color',color:{r:255,g:0,b:0}}}])` → `{ online: true, light: { on: true, brightness: 70, mode: 'color', color: {r:255,g:0,b:0} } }`.
  - `groupState("LIGHT", [{online:false}, {online:true, light:{on:false,brightness:40,mode:'white'}}])` → `{ online: true, light: { on: false, brightness: 40, mode: 'white' } }`.
  - `groupState("SWITCH", [{online:true,on:false},{online:true,light:{on:true,brightness:5,mode:'white'}}])` → `{ online: true, on: true }`.
  - `groupState("LIGHT", [{online:false}])` → `{ online: false }`.
  - `memberPatch({kind:'LIGHT',brand:'KASA'}, {on:true, brightness:50})` → `{ on: true }`; `memberPatch({kind:'LIGHT',brand:'KASA'}, {brightness:50})` → `null`; Govee light gets the patch unchanged.
  - `groupKind(['LIGHT','LIGHT'])` → `'LIGHT'`; `groupKind(['LIGHT','PLUG'])` → `'SWITCH'`.
- [ ] **Step 2:** `pnpm --filter @home/server exec vitest run test/device-groups-rules.test.ts` → FAIL (modules missing).
- [ ] **Step 3:** Implement the four modules; repoint `action-rules.ts`.
- [ ] **Step 4:** Run the test file and `test/api-routines.test.ts` → PASS.
- [ ] **Step 5:** Commit `feat(groups): group state and capability rules`.

### Task 3: Manager fan-out and derived state

**Files:**
- Create: `apps/server/src/devices/groups/group-index.ts`
- Create: `apps/server/src/devices/groups/group-command.ts`
- Create: `apps/server/src/devices/groups/group-cleanup.ts`
- Modify: `apps/server/src/devices/command-errors.ts` (add `groupPartial`)
- Modify: `apps/server/src/devices/manager.ts` (`refresh`, `setState`, `onState`, `removeDevice`)
- Modify: `apps/server/src/devices/device-removal.ts` (call cleanup inside the transaction)
- Test: `apps/server/test/device-manager-groups.test.ts` (uses `FakeDriver` from `src/devices/drivers/fake.ts`)

**Interfaces:**
- Consumes: Task 2 functions.
- Produces:
  - `class GroupIndex { load(prisma): Promise<void>; groupOf(deviceId): string | undefined; membersOf(groupId): { id: string; kind: DeviceKind; brand: Brand; name: string }[]; groupIds(): string[]; kindOf(groupId): DeviceKind | undefined }` — members in position order.
  - `groupPartial(deviceId: string, failed: string[])` → `coded("GROUP_PARTIAL", \`Some lights didn't respond: ${failed.join(", ")}\`, { deviceId, failed })`.
  - `runGroupCommand(members, patch, send: (memberId, patch) => Promise<void>): Promise<{ ok: string[]; failed: string[] }>` — skips members whose `memberPatch` is null (they count as neither); `failed` holds member names.
  - `pruneGroupsAfterRemoval(tx, removedIds: string[]): Promise<string[]>` — in the same transaction: for each group that lost members, delete it if 0 remain (also its grants), else update `kind` via `groupKind`; returns deleted group ids (merged into the ids `deleteDeviceTree` returns).
  - Manager: `refresh()` also loads the `GroupIndex`, puts group ids in `AdoptedSet` under brand `GROUP`, and recomputes every group state. `setState(groupId, patch)` for brand GROUP: `notReadyReason` still applies; then `runGroupCommand` with `send = (id, p) => this.setState(id, p)`; all failed → `deviceUnreachable`; some failed → `groupPartial`. `onState(memberId)` after updating the member recomputes `groupOf(memberId)` and publishes if changed. No `Driver` is registered for GROUP.

- [ ] **Step 1: Write failing tests** (FakeDriver brands `GOVEE` and `KASA`, three bulbs + a group row with members created directly via Prisma):
  - `"fans a group command out to every member"`: `setState(group, {on:true, brightness:40})` → Govee fake commands include `{on:true,brightness:40}` for both Govee bulbs; Kasa fake gets `{on:true}`.
  - `"reports GROUP_PARTIAL naming the member that failed"`: Kasa `setStateImpl` rejects → error `extensions.code === "GROUP_PARTIAL"`, `extensions.failed` `["Kitchen 3"]`; Govee commands still recorded.
  - `"reports DEVICE_UNREACHABLE when every member fails"`.
  - `"derives the group state from member reports"`: fakes report member states; `getState(group)` equals Task 2's expected aggregation and a `DEVICE_STATE` publish happened for the group id.
  - `"removing a member keeps the group and recomputes its kind"`: group [LIGHT, PLUG] → remove PLUG → group row exists with `kind: "LIGHT"`.
  - `"removing the last member deletes the group"`: group with one member → remove member → group row gone.
- [ ] **Step 2:** `pnpm --filter @home/server exec vitest run test/device-manager-groups.test.ts` → FAIL.
- [ ] **Step 3:** Implement the modules and manager changes.
- [ ] **Step 4:** Run the new test file and `test/device-manager*.test.ts` → PASS.
- [ ] **Step 5:** Commit `feat(groups): fan out group commands and derive group state`.

### Task 4: Group admin API and Device fields

**Files:**
- Create: `apps/server/src/services/device-groups.ts`
- Create: `apps/server/src/services/device-group-validate.ts`
- Create: `apps/server/src/graphql/resolvers/device-groups.ts` (register it where other resolvers are merged)
- Modify: `apps/server/src/graphql/schema.graphql` (`Device`, `AdminDevice`, `Mutation`)
- Modify: `apps/server/src/services/device-rows.ts` (`DeviceRow` includes `membership` and `members` with member rows)
- Modify: `apps/server/src/graphql/mappers.ts` (`toApiDevice`, admin view)
- Modify: guards that must refuse GROUP: Tuya key set, trials (`testBlockedReason` → "Groups can't be tested"), `updateDevice` kind change (`badInput("A group's type follows its members")`)
- Test: `apps/server/test/api-device-groups.test.ts`

**Interfaces:**
- Consumes: Task 3 manager (`refresh()` after writes), `groupKind`.
- Produces (SDL):
  - `type Device { … groupId: ID  members: [Device!]! }` (members in position order, with live state; empty unless GROUP)
  - `type AdminDevice { … groupId: ID  memberIds: [ID!]! }`
  - `input DeviceGroupInput { name: String!  roomId: ID  memberIds: [ID!]! }`
  - `createDeviceGroup(input: DeviceGroupInput!): AdminDevice!`, `updateDeviceGroup(id: ID!, input: DeviceGroupInput!): AdminDevice!` (admin only; delete = existing `removeDevice`)
- `assertGroupMembers(prisma, memberIds, groupId?: string)` throws `BAD_USER_INPUT` with: `"A group needs at least 2 devices"`, `"Unknown device"`, `"<name> can't be in a group"` (not adopted / wrong kind / is a group / strip with adopted outlets), `"<name> is already in <group name>"` (another group).
- Create writes Device `{ brand: "GROUP", externalId: cuid, adopted: true, kind: groupKind(...), config: {} }` + members (position = input order) in one transaction, then `manager.refresh()` and `publishDevicesChanged`.

- [ ] **Step 1: Write failing tests** with `ApiHarness`:
  - admin creates a group of two lights → response `kind: "LIGHT"`, `memberIds` in input order; `devices` query returns the group with `members { id }` and each member with `groupId`.
  - rejections: 1 member, a CAMERA, a member of another group, a group as member, a non-admin caller (`FORBIDDEN`).
  - update replaces members and recomputes kind (`LIGHT`+`PLUG` → `SWITCH`).
  - `removeDevice` on the group leaves both members adopted with `groupId: null`.
  - `setDeviceState` on the group returns the group with derived state.
- [ ] **Step 2:** Run `pnpm --filter @home/server exec vitest run test/api-device-groups.test.ts` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the file plus `test/api.test.ts test/api-device-kind.test.ts test/api-device-trials.test.ts` → PASS.
- [ ] **Step 5:** Commit `feat(groups): admin API for device groups`.

### Task 5: Access through groups, everywhere

**Files:**
- Create: `apps/server/src/services/granted-ids.ts`
- Modify: `apps/server/src/services/device-rows.ts` (`visibleDevices` where-clause)
- Modify: `apps/server/src/services/grants.ts` (`canAccessDevice`)
- Modify: `apps/server/src/routines/devices.ts` (access check only; `power` check unchanged)
- Modify: `apps/server/src/routines/problem-view.ts`
- Test: `apps/server/test/api-device-group-access.test.ts`

**Interfaces:**
- Produces: `grantedDeviceIds(prisma, userId: string, ids?: string[]): Promise<Set<string>>` — direct grants ∪ members of granted groups (restricted to `ids` when given). Prisma filter for `visibleDevices`: `OR: [{ grants: { some: { userId } } }, { membership: { group: { grants: { some: { userId } } } } }]`. Guest hidden-kinds rule still applies.

- [ ] **Step 1: Write failing tests:** user granted only the group → `devices` includes group and both members; `setDeviceState` on a member succeeds; saving a routine with a member step succeeds; a second user with no grants gets `FORBIDDEN` on the member and doesn't see it; after revoking the group grant the members disappear.
- [ ] **Step 2:** Run the file → FAIL.
- [ ] **Step 3:** Implement and switch the four call sites to `grantedDeviceIds` / the OR filter.
- [ ] **Step 4:** Run the file plus `test/api-device-grants.test.ts test/api-routines.test.ts test/api-guests.test.ts` → PASS.
- [ ] **Step 5:** Commit `feat(groups): a group grant covers its members`.

### Task 6: Routines treat groups by member capabilities

**Files:**
- Modify: `apps/server/src/routines/devices.ts` (load `members: { include: { device: { select: { kind, brand } } } }` and pass `members` into `assertActionFits`)
- Modify: the run-time caller of `fitAction` (find with `grep -rn fitAction apps/server/src/routines`) to pass `members` the same way
- Modify: `apps/server/src/routines/action-rules.ts` (`DeviceInfo` gains optional `members`)
- Modify: `apps/server/src/routines/runner.ts` / `run-outcome.ts` as needed so `GROUP_PARTIAL` is recorded as a step problem like `DEVICE_UNREACHABLE`
- Test: add to `apps/server/test/api-routines.test.ts`

- [ ] **Step 1: Write failing tests:** saving a brightness step on a Govee+Govee group succeeds; on a Govee+Kasa group fails with `"<group> can only be switched on or off"`; a run whose group command gets `GROUP_PARTIAL` ends `PARTIAL` with a problem naming the group.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `test/api-routines*.test.ts test/api-routine-runs.test.ts` → PASS.
- [ ] **Step 5:** Commit `feat(groups): routines use group capabilities`.

### Task 7: Web dashboard — hide members, group capabilities, errors

**Files:**
- Modify: `apps/web/src/dashboard/data/documents.ts` (`DeviceFields` += `groupId members { id kind brand }`)
- Modify: `apps/web/src/dashboard/lib/visibleTiles.ts`
- Modify: `apps/web/src/dashboard/lib/capabilities.ts` (`lightCapabilities` for `GROUP`)
- Modify: `apps/web/src/dashboard/lib/commandErrorMessage.ts`
- Modify: `apps/web/src/test/deviceFixtures.ts` (defaults `groupId: null, members: []`)
- Modify: `apps/web/src/admin/devices/KindIcon.tsx` only if a group needs its own icon (builder's call)
- Test: `visibleTiles.test.ts`, `capabilities.test.ts`, new `commandErrorMessage.test.ts`

**Interfaces:**
- Produces: `visibleTiles` hides `d` when `d.groupId` is the id of a device in the list, then applies the strip rule to the remaining devices. `lightCapabilities(group)` = all three true only if `members.length > 0` and every member is `LIGHT` of `GOVEE`/`TUYA`. `commandErrorMessage` for `GROUP_PARTIAL`: `` `${failed.join(', ')} didn't respond` `` (from `extensions.failed`).

- [ ] **Step 1: Write failing tests:**
  - `visibleTiles`: group `g` + members `a,b` (`groupId: 'g'`) → `['g']`; member `a` alone (group not in list) → `['a']`; outlet `o1` (parentId `strip`, groupId `g`) + `strip` + `g` → `['strip','g']`.
  - `lightCapabilities`: GROUP of two Govee lights → all true; Govee + Kasa → all false.
  - `commandErrorMessage`: a `CombinedGraphQLErrors` with `code: 'GROUP_PARTIAL', failed: ['Kitchen 3']` → `"Kitchen 3 didn't respond"`.
- [ ] **Step 2:** `pnpm --filter @home/web test -- visibleTiles capabilities commandErrorMessage` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the same → PASS; `pnpm --filter @home/web typecheck` clean.
- [ ] **Step 5:** Commit `feat(groups): dashboard shows groups instead of their members`.

### Task 8: Web device page — the group's members

**Files:**
- Create: `apps/web/src/device/group/GroupMembersCard.tsx`
- Create: `apps/web/src/device/group/GroupMemberRow.tsx`
- Modify: `apps/web/src/device/data/documents.ts` (device detail query: `members { ...DeviceFields }`)
- Modify: `apps/web/src/device/DeviceLayout.tsx` (render the card under controls when `device.brand === 'GROUP'`)
- Test: `apps/web/src/device/group/GroupMembersCard.test.tsx`

**Interfaces:**
- Consumes: existing `useToggleDevice` (`apps/web/src/dashboard/data/useToggleDevice.ts`) and `commandErrorMessage`.
- Produces: `GroupMembersCard({ group }: { group: DeviceDetail })` — title "Lights in this group" (or "Devices in this group" when kind is SWITCH); one `GroupMemberRow` per member in order: name, state line, a toggle, and a link to `/devices/<id>` (use the app's existing device route helper).

- [ ] **Step 1: Write failing tests:** renders member names in order; clicking a member's toggle calls `setDeviceState` with that member id and `{ on: true }`; the row links to the member's page.
- [ ] **Step 2:** `pnpm --filter @home/web test -- GroupMembersCard` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(groups): control each light from the group page`.

### Task 9: Web admin — create and edit groups

**Files:**
- Create: `apps/web/src/admin/devices/groups/GroupDialog.tsx`
- Create: `apps/web/src/admin/devices/groups/GroupMemberPicker.tsx`
- Create: `apps/web/src/admin/lib/groupCandidates.ts`
- Create: `apps/web/src/admin/data/useDeviceGroupMutations.ts`
- Modify: `apps/web/src/admin/data/documents.ts` (`AdminDevice` += `groupId memberIds`; the two mutations)
- Modify: `apps/web/src/admin/DevicesPage.tsx` ("New group" button in the toolbar `actions`)
- Modify: `apps/web/src/admin/devices/DeviceMenu.tsx` ("Edit group" for GROUP rows) and `DeviceDialogs.tsx` (open `GroupDialog`)
- Modify: `apps/web/src/admin/devices/DeviceTableRow.tsx` / `DeviceCompactList.tsx` (secondary text "In <group name>" for members)
- Test: `apps/web/src/admin/lib/groupCandidates.test.ts`, `apps/web/src/admin/devices/groups/GroupDialog.test.tsx`

**Interfaces:**
- Produces: `groupCandidates(devices: AdminDevice[], editingId?: string): AdminDevice[]` — adopted LIGHT/SWITCH/PLUG, not GROUP, not a strip with adopted outlets, and `groupId` null or `editingId`. `GroupDialog({ open, group?, onClose })` — fields: Name, Room (existing `RoomSelect`), member checklist; Save disabled until name non-empty and 2+ checked; server error text shown inline.

- [ ] **Step 1: Write failing tests:** `groupCandidates` excludes a camera, a group, a strip with adopted outlets, and a member of another group, but keeps members of `editingId`; `GroupDialog` save is disabled with one device checked, and submitting with two calls `createDeviceGroup` with `{ name, roomId, memberIds }` in checked order.
- [ ] **Step 2:** `pnpm --filter @home/web test -- groupCandidates GroupDialog` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run → PASS; then the full suites `pnpm --filter @home/server test` and `pnpm --filter @home/web test` and `pnpm --filter @home/web typecheck` → all PASS.
- [ ] **Step 5:** Commit `feat(groups): create and edit groups from the admin page`.
