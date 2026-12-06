# window-import Specification

## Purpose
Defines how users turn open browser windows (including Edge workspaces opened by Edge) into
workspaces: listing candidates, importing selected windows, updating a similar workspace and the
guided one-window-at-a-time capture.

## Requirements

### Requirement: Import candidates from open windows
The Import windows page SHALL list every normal window that is not bound to a workspace as an
import candidate, showing its syncable tab count, a preview of its first tabs and a suggested
name. Windows without syncable tabs SHALL be listed as not importable.

#### Scenario: Unbound windows are listed
- **WHEN** the user opens the Import windows page while two unbound windows and one bound window are open
- **THEN** the two unbound windows are listed as candidates with their tab counts and previews
- **AND** the bound window is not listed

#### Scenario: Window without web pages
- **WHEN** an unbound window only contains browser-internal pages
- **THEN** it is listed as not importable and cannot be selected

#### Scenario: List follows window changes
- **WHEN** a candidate window is closed or gets bound while the page is open
- **THEN** it disappears from the list

### Requirement: Import selected windows
The user SHALL be able to import any subset of candidates. Importing a candidate SHALL create a
workspace from the window (tabs, pinned state and groups) with the chosen name and color and bind
the window to it. When "close after import" is chosen, the window SHALL be closed after its tabs
are saved.

#### Scenario: Import keeps the window bound
- **WHEN** the user imports a candidate as "Research"
- **THEN** a workspace "Research" with the window's tabs, pinned tabs and groups exists
- **AND** the window is bound to it and the launcher shows it as open

#### Scenario: Import and close
- **WHEN** the user imports a candidate with "close after import" selected
- **THEN** the workspace is saved with the window's tabs and the window is closed

#### Scenario: Import several windows
- **WHEN** the user selects three candidates and imports them
- **THEN** three workspaces are created, one per window, with their own names

#### Scenario: Stale candidate
- **WHEN** the user imports a candidate whose window was closed or bound meanwhile
- **THEN** the import of that candidate fails with an error shown on it and nothing is created

### Requirement: Suggested names
Each candidate SHALL have a suggested name derived from its tabs (the most frequent site name,
otherwise "Imported workspace"), made unique among existing workspace names and other candidates
by appending a number. The user SHALL be able to edit it before importing; an empty name SHALL be
rejected.

#### Scenario: Name from the dominant site
- **WHEN** a candidate has tabs on github.com, github.com and example.org
- **THEN** its suggested name is "Github"

#### Scenario: Unique names
- **WHEN** a workspace "Github" already exists and a candidate's dominant site is github.com
- **THEN** its suggested name is "Github 2"

### Requirement: Update a similar workspace
When a candidate's URLs match an existing workspace that is not open with similarity of at least
80%, the candidate SHALL show that workspace and offer to update it instead of creating a new one.
Updating SHALL bind the window to that workspace and replace its saved tabs with the window's.

#### Scenario: Re-import updates the existing workspace
- **WHEN** a candidate resembles the closed workspace "Work" and the user chooses to update it
- **THEN** no new workspace is created
- **AND** "Work" is bound to the window and its saved tabs become the window's tabs

### Requirement: Guided capture of new windows
The page SHALL offer a watch mode for importing windows one at a time, such as Edge workspaces.
While watching, windows opened after the start SHALL be shown in a "new windows" section as soon as
they appear, and SHALL become importable once their tabs have not changed for 1.5 seconds (or
after 20 seconds). Watching SHALL stop when the user stops it, when the page is closed, or after
10 minutes. When running in Microsoft Edge, the page SHALL explain how to open an Edge workspace.

#### Scenario: Capture an Edge workspace
- **WHEN** the user starts watching and then opens an Edge workspace window with five tabs
- **THEN** the window appears under new windows, loading at first
- **AND** once its tabs settle it is importable with its five tabs

#### Scenario: Windows opened before watching
- **WHEN** watching starts
- **THEN** windows that were already open are not shown under new windows (they remain in the open windows list)

#### Scenario: Watch expires
- **WHEN** ten minutes pass after watching started
- **THEN** watching stops and the page shows it is no longer watching
