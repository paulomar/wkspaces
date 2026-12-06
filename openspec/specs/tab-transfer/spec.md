# tab-transfer Specification

## Purpose
Defines how users move the current page's tab into another workspace without opening it.

## Requirements

### Requirement: Move tab context menu
The page context menu SHALL contain "Move tab to workspace" with one entry per workspace other than the workspace of the tab's window, in launcher order. The entries SHALL stay in sync with workspace creation, rename, deletion and binding changes.

#### Scenario: Entries listed
- **WHEN** workspaces "Home", "Work" and "Travel" exist and the user right-clicks a page in the "Work" window
- **THEN** the submenu lists "Home" and "Travel"

### Requirement: Move to an open workspace
Moving a tab to a workspace that is open SHALL move the live tab to the end of that workspace's window.

#### Scenario: Target open
- **WHEN** the user moves tab T to "Home", which is open in window W
- **THEN** T is the last tab of W and both workspaces' saved tabs reflect the move

### Requirement: Move to a closed workspace
Moving a tab to a closed workspace SHALL append the tab's URL and title to that workspace's saved tabs and then close the tab.

#### Scenario: Target closed
- **WHEN** the user moves tab T with URL U to closed workspace "Travel"
- **THEN** "Travel" ends with a saved tab with URL U and T is closed

#### Scenario: Non-syncable page
- **WHEN** the user tries to move a tab whose URL is not syncable
- **THEN** the tab is not closed and no workspace is modified
