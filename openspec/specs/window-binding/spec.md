# window-binding Specification

## Purpose
Defines the one-to-one relationship between a workspace and a browser window: opening,
focusing, capturing tabs while bound, and releasing the binding when the window closes.

## Requirements

### Requirement: Open closed workspace in a new window
Selecting a workspace that is not open SHALL create a new normal window with the workspace's saved tabs in order and bind that window to the workspace. A workspace with no tabs SHALL open with the browser's default new-tab page.

#### Scenario: Restore saved tabs
- **WHEN** the user selects closed workspace "Work" with saved tabs A, B, C
- **THEN** a new focused window opens with tabs A, B, C in that order
- **AND** "Work" is bound to that window

#### Scenario: Empty workspace
- **WHEN** the user selects a closed workspace with zero tabs
- **THEN** a new window opens with the default new-tab page

### Requirement: Focus already open workspace
Selecting a workspace that is already bound to an open window SHALL focus that window and SHALL NOT create another one.

#### Scenario: Switch to open workspace
- **WHEN** workspace "Work" is open in window W2 and the user selects it from window W1
- **THEN** window W2 is focused and no window is created

### Requirement: At most one window per workspace
A workspace SHALL be bound to at most one window, and a window SHALL be bound to at most one workspace.

#### Scenario: Double click on a closed workspace
- **WHEN** the user triggers open on the same closed workspace twice in quick succession
- **THEN** exactly one window is created for it

### Requirement: Automatic tab capture
While a window is bound, the system SHALL keep the workspace's saved tabs equal to the window's syncable tabs (URL and title, in order), reflecting tab creation, navigation, title change, move, attach, detach and removal. Capture SHALL be debounced and SHALL complete within 2 seconds of the last event.

#### Scenario: Navigation is captured
- **WHEN** a tab in a bound window navigates to `https://example.org/`
- **THEN** within 2 seconds the workspace's saved tab has that URL

#### Scenario: Closing the last web tab is captured
- **WHEN** the user closes every web tab of a bound window but keeps the window open
- **THEN** the workspace's saved tab list becomes empty

### Requirement: Non-syncable tabs are excluded
The system SHALL exclude from capture the launcher tab and URLs whose scheme is not `http`, `https` or `file`.

#### Scenario: Internal pages ignored
- **WHEN** a bound window contains `edge://settings` and `https://a.test/`
- **THEN** only `https://a.test/` is saved

### Requirement: Unbind on window close
When a bound window closes, the system SHALL remove the binding and SHALL keep the workspace's last captured tabs.

#### Scenario: Close workspace window
- **WHEN** the user closes the window of workspace "Work" that had tabs A and B
- **THEN** "Work" is shown as closed and still contains tabs A and B
