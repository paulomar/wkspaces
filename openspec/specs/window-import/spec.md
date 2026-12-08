# window-import Specification

## Purpose
Defines how users bring existing windows (such as Edge workspaces opened in their own window)
into OpenWorkspaces: an import guide explaining that creating a workspace in a window imports
its tabs.

## Requirements

### Requirement: Import guide
The system SHALL provide an "Import from Edge" guide page, localized, that explains how to turn
any open window (such as an Edge workspace opened in its own window) into a workspace: open the
window, open OpenWorkspaces in it, create a workspace with a name and import its tabs.

#### Scenario: Read the guide
- **WHEN** the user opens the import guide
- **THEN** the page shows the numbered steps in the browser's language (en or pt-BR)
