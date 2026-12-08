## ADDED Requirements

### Requirement: Import guide
The system SHALL provide an "Import from Edge" guide page, localized, that explains how to turn
any open window (such as an Edge workspace opened in its own window) into a workspace: open the
window, open OpenWorkspaces in it, create a workspace with a name and import its tabs.

#### Scenario: Read the guide
- **WHEN** the user opens the import guide
- **THEN** the page shows the numbered steps in the browser's language (en or pt-BR)

## REMOVED Requirements

### Requirement: Import candidates from open windows
**Reason**: The candidate list confused users in v1.0.0 testing; creating a workspace in the window to import is simpler and already works.
**Migration**: Open the window, then create a workspace in it and choose Import (see the import guide).

### Requirement: Import selected windows
**Reason**: Replaced by workspace creation with the import question.
**Migration**: Create a workspace in each window to import.

### Requirement: Suggested names
**Reason**: Only used by the removed candidate list; the user types the name when creating.
**Migration**: None.

### Requirement: Update a similar workspace
**Reason**: Part of the confusing import page; rarely needed.
**Migration**: Use the tab context menu "Move to workspace", or create a new workspace and delete the old one.

### Requirement: Guided capture of new windows
**Reason**: The automatic window watch mixed windows up in testing; the manual steps are reliable.
**Migration**: Follow the import guide.
