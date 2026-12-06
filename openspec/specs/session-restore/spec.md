# session-restore Specification

## Purpose
Defines how workspace windows restored by the browser after a restart (or a crash) are
re-associated with their workspaces, so that users keep working without re-opening anything.

## Requirements

### Requirement: Rebind restored windows by launcher marker
The launcher tab of a bound window SHALL carry the identifier of its workspace. On browser startup, a restored window whose launcher tab carries the identifier of an existing, unbound workspace SHALL be bound to that workspace.

#### Scenario: Restart with session restore
- **WHEN** workspace "Work" is open, the browser restarts and restores its window
- **THEN** that window is bound to "Work" and the launcher shows "Work" as `Current`

#### Scenario: Marker of a deleted workspace
- **WHEN** a restored window's launcher tab carries the identifier of a workspace that no longer exists
- **THEN** the window stays unbound and its launcher tab marker is cleared

### Requirement: Rebind restored windows by tab matching
When a restored window has no usable marker (for example the launcher tab is disabled), the system SHALL bind it to the unbound workspace whose saved tab URLs match the window's syncable tab URLs with a similarity of at least 80%, only if exactly one workspace is the best match.

#### Scenario: Launcher tab disabled
- **WHEN** the launcher tab is disabled and a restored window has exactly the URLs saved in closed workspace "Home"
- **THEN** the window is bound to "Home"

#### Scenario: Ambiguous or weak match
- **WHEN** a restored window matches two workspaces equally, or matches no workspace at 80%
- **THEN** the window stays unbound and no workspace is modified

### Requirement: Stable tab identifiers across restarts
After rebinding, saved tabs that correspond to restored tabs SHALL keep their identifiers; correspondence SHALL be established by URL in order.

#### Scenario: Identifiers survive a restart
- **WHEN** workspace "Work" with saved tabs A and B is rebound after a restart
- **THEN** the next capture keeps the identifiers of A and B
