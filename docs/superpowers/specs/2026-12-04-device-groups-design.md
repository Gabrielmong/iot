# Device groups (e.g. "Living room lights")

Date: 2026-12-04

## Intent

The user wants to combine several devices, typically lightbulbs (e.g. three in the living room), into one
group that behaves like a single device: one tile, and on/off, brightness and color go to every member at
once. The member bulbs disappear from the dashboard; only the group's tile is shown. The user can still
"enter" the group to see and control each bulb individually.

## Goals

- A group is a `Device` row (virtual brand `GROUP`), so everything built on devices works for it unchanged:
  dashboard tile and layout, room, user access (grants), routine steps, "All off", subscriptions.
- A command to the group is sent to all members in parallel, from the server.
- The group's live state is derived from its members' states and published like any device's.
- Members are hidden as tiles wherever the group is visible; the group's device page lists the members,
  each with its own controls ("entering" the group).
- Admins create, edit and delete groups from the admin Devices page.

## Non-goals

- Groups of groups.
- Groups of cameras, TVs or computers (camera groups already exist as a separate viewing feature).
- Per-member scenes inside a group (e.g. one bulb red, one blue). Routines already do that per bulb.
- Syncing groups to vendor apps / Tuya cloud groups. Groups live only in this app.

## Anti-goals

- A partial failure must never look like success: if a member doesn't answer, the user is told.
- One slow or offline bulb must not delay the others (parallel, each under the normal command timeout).
- Removing a group must never remove or un-adopt its member devices.

## Constraints (from the code today)

- Commands go `setDeviceState` → `DeviceManager.setState` → the brand's `Driver.setState` under
  `runCommand` (3 s timeout), which classifies failures as DEVICE_UNREACHABLE / DEVICE_NOT_READY.
- `notReadyReason` rejects devices whose `kind` is not LIGHT/SWITCH/PLUG/TV/COMPUTER or `status` != OK.
- `Device.parentId` is already used for power-strip outlets (and `visibleTiles` hides the parent of shown
  outlets), so group membership must NOT reuse `parentId`.
- `@@unique([brand, externalId])` on Device: a group needs a generated `externalId` (its own cuid).
- The web decides light controls from brand (`lightCapabilities`: brightness/color/whiteTemp only for
  GOVEE and TUYA lights).
- Grants are per device; non-admins see only granted devices (`visibleDevices`).

## Approaches

- **A. A group is a Device with virtual brand GROUP (chosen by the user).** Reuses tiles, rooms, grants,
  routines, layouts, All-off and subscriptions. Cost: a few places must special-case "is a group"
  (no IP/key, no discovery, can't be nested).
- B. A separate LightGroup model and API. Cleaner data, but tiles, rooms, grants, routines, layouts and
  All-off would all have to be re-wired for a second kind of target.
- C. Dashboard-only grouping (browser fans out calls). Cheap, but routines can't target it and a partial
  failure leaves bulbs out of sync with no server-side view of the group state.

## Design

### Data

- `Brand` enum gains `GROUP`.
- New table `DeviceGroupMember { groupId, deviceId, position }`, PK `(groupId, deviceId)`, both FK to
  Device with `onDelete: Cascade`. A device may belong to **at most one** group (unique on `deviceId`):
  this keeps "hide members, show the group" unambiguous.
- A group Device row: `brand GROUP`, `externalId` = generated id, `adopted true`, `status OK`,
  `config {}`, no ip/secret, `kind` = LIGHT if every member is a LIGHT, otherwise SWITCH (recomputed when
  members change).
- Members: adopted LIGHT / SWITCH / PLUG devices that are not groups. 2+ members required.

### Server: commands

- A `GroupDriver` (brand GROUP) is added to the manager's drivers. Its `setState(group, patch)` loads the
  members and calls `DeviceManager.setState(memberId, memberPatch)` for each in parallel
  (`Promise.allSettled`). It needs a callback into the manager, not the drivers directly, so each member
  goes through its own driver, readiness check and timeout.
- Per member, the patch is trimmed to what that member supports (a Kasa bulb gets only `on`; a plug ignores
  brightness/color). The same capability rule as the web, moved to a shared place on the server.
- Result: all succeed → ok. Some fail → the command throws a new error code `GROUP_PARTIAL`
  with the names of the members that failed (the others stay changed). All fail → DEVICE_UNREACHABLE.
- Members that are not ready (needs key etc.) or offline are skipped up front and count as failed.

### Server: state

- The group's state is computed, never reported by a driver: whenever a member's state changes
  (`onState`), the manager recomputes the state of the member's group and publishes it if it changed.
- Rules: `online` = any member online. `on` / light `on` = any online member on. Brightness and color =
  those of the first member (by position) that is on, else of the first online member.
- On startup / `refresh()` the manager loads group memberships (a small `GroupIndex`: member → group,
  group → members) and recomputes every group.

### Server: API

- `Device` gains `groupId: ID` (the group the device is in, for members) and
  `members: [Device!]` (for groups, in position order; empty otherwise). Members are returned to anyone
  who can see the group.
- Access (user's decision: **everywhere**): a grant on a group counts as a grant on each of its members,
  across the whole app. `visibleDevices`, `getVisibleDevice` and `requireDeviceAccess` treat a member as
  accessible if the user has a grant on it or on its group. So a user granted only the group sees each bulb
  on the group page, can pick single bulbs in routines, and the bulbs count in room/offline summaries.
  Guests follow the same hidden-kinds rule as today. Grant management UI is unchanged (the admin grants the
  group; member grants stay independent).
- Admin mutations: `createDeviceGroup(name, roomId, memberIds)`, `updateDeviceGroup(id, name?, roomId?,
  memberIds?)`. Deleting uses the existing `removeDevice` (cascade drops only the membership rows).
- Validation: 2+ members, all adopted, LIGHT/SWITCH/PLUG, not groups, not already in another group.
- Discovery, trials, Tuya sync, key setting and adoption never touch GROUP devices.

### Web: dashboard

- `visibleTiles` also hides any device whose `groupId` is the id of a device in the list (so a user who
  only has a member's grant, but not the group's, still sees that bulb). The power-strip rule ("hide a
  strip whose outlets are shown") is computed from the devices left after group hiding, so grouping an
  outlet doesn't hide its strip.
- The group tile is a normal device tile. `lightCapabilities(group)` = intersection over its members
  (dimming shows only if every member can dim, etc.). The tile's state line can say "3 lights".
- All-off already works: the group is switchable.

### Web: entering a group

- Tapping the group tile toggles it (like a bulb). Opening its details (the existing long-press/menu →
  device page) shows the group's own controls (on/off, brightness, color) and, below them, a list of the
  member bulbs, each with its own toggle and a way to open that bulb's own device page.
- Errors: a `GROUP_PARTIAL` error shows a snackbar like "Kitchen 2 didn't respond".

### Web: admin

- Admin Devices page: "New group" button → dialog with name, room, and a checklist of eligible devices.
  The group row's menu has "Edit group" (same dialog) and the usual Remove. Member rows show which
  group they're in.

### Membership changes (my call)

- Removing a member device (or a power strip whose outlet is a member) drops its membership row; the group
  keeps working with the rest. A group left with **0** members is deleted (in the same removal path in
  `device-removal.ts` / `manager.removeDevice`). A group with 1 member is allowed to remain.
- After any membership change (edit or removal) the group's `kind` is recomputed (LIGHT if all members
  are lights, else SWITCH). Saved routine steps that no longer fit are trimmed at run time by the existing
  `fitAction` path rather than rejected at save.
- A member whose status turns non-OK stays in the group; it counts as a failed member on commands.
- Power strips: an individual outlet (PLUG child) may be a member; a strip that has adopted outlets may
  not (same rule as `canUseInRoutine`).

### Existing references (my call)

- When a bulb joins a group, existing routine steps, layout positions and widget targets that point at the
  bulb are left alone and keep working. Grouped bulbs remain pickable individually in routines.

### Routines

- A group is a device, so it can be picked in SET steps. The server's capability checks in
  `apps/server/src/routines/action-rules.ts` (`supportsLightDetails` / `assertActionFits` / `fitAction`)
  currently decide by brand; for GROUP they use the intersection of the members' capabilities (the same
  rule as the web). A routine run that hits `GROUP_PARTIAL` records it as a problem for that step, like an
  unreachable device.

## Left to the builder

- Exact UI copy, icons and dialog layout (follow the existing admin dialogs and device page).
- Where the shared capability rule lives on the server.
- Whether the device page's member list reuses the dashboard tile component or a compact row.
