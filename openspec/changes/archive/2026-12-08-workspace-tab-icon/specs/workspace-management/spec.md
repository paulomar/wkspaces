## ADDED Requirements

### Requirement: Workspace icon
Every workspace SHALL have an icon in its workspace color, in one of three styles: "App icon"
(the OpenWorkspaces icon drawn in the workspace color), "App icon with letter" (the same icon with
a letter A-Z or digit 0-9 overlaid in a badge) or "Replacement icon" (a rounded square in the
workspace color showing a letter, a digit or a catalog symbol). New workspaces SHALL use "App
icon". Workspace lists SHALL show each workspace's icon.

#### Scenario: Default style
- **WHEN** a workspace is created
- **THEN** its icon is the OpenWorkspaces icon drawn in the workspace color

#### Scenario: Recolor keeps the style
- **WHEN** workspace "Work" uses "App icon with letter" with "W" and its color changes to blue
- **THEN** its icon is the blue app icon with a blue "W" badge

### Requirement: Automatic letter
In the styles "App icon with letter" and "Replacement icon" the user SHALL be able to choose
"Automatic" instead of a fixed letter: the first letter or digit of the name, without accents and
upper-cased, which follows renames. When the name has no letter or digit, "App icon with letter"
SHALL show no badge and "Replacement icon" SHALL show a generic workspace symbol.

#### Scenario: Automatic letter from the name
- **WHEN** workspaces "work", "Música" and "2024 taxes" use "App icon with letter" with Automatic
- **THEN** their badges show "W", "M" and "2"

#### Scenario: Automatic follows rename
- **WHEN** "Work" uses Automatic and is renamed to "Home"
- **THEN** its icon shows "H"

#### Scenario: Fixed letter survives rename
- **WHEN** "Work" uses "Replacement icon" with "7" and is renamed to "Office"
- **THEN** its icon still shows "7"

#### Scenario: Name without letters or digits
- **WHEN** a workspace named "★★" uses "Replacement icon" with Automatic
- **THEN** its icon shows the generic workspace symbol

### Requirement: Choose a workspace icon
The manage view SHALL offer, per workspace, an icon button that opens an icon picker with the
three styles. For "App icon with letter" it SHALL list Automatic, A-Z and 0-9; for "Replacement
icon" it SHALL list Automatic, A-Z, 0-9 and the catalog symbols. Every entry SHALL have an
accessible label. A choice SHALL be saved immediately; Escape SHALL close the picker without
leaving the manage view. The color stays editable next to it.

#### Scenario: Pick a letter badge
- **WHEN** the user opens the icon picker of "Work", chooses "App icon with letter" and "B"
- **THEN** "Work" shows the app icon with a "B" badge in the launcher list and in its window's launcher tab

#### Scenario: Pick a replacement symbol
- **WHEN** the user chooses "Replacement icon" and the airplane symbol for "Travel"
- **THEN** "Travel" shows the airplane icon in its color

#### Scenario: Back to the app icon
- **WHEN** "Work" has a replacement icon and the user chooses "App icon"
- **THEN** "Work" shows the OpenWorkspaces icon in its color
