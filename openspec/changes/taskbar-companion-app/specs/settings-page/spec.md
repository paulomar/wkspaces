# Spec Delta

## ADDED Requirements

### Requirement: Clear groups
The settings page SHALL present its content in titled groups, in this order: general, Windows taskbar (on
Windows), sync, import from Edge, backups, and export and import. All groups SHALL use the same style for
titles, explanations, buttons and switches, in light and dark mode, and SHALL be usable with the keyboard
and at a width of 400 pixels.

#### Scenario: Groups on Windows
- **WHEN** the user opens the settings page on Windows
- **THEN** every setting and action is inside a titled group, in the order above

#### Scenario: Narrow window
- **WHEN** the page is 400 pixels wide
- **THEN** all texts and controls are visible without horizontal scrolling

### Requirement: Technical options stay in the background
Options that a normal user does not need SHALL be behind a closed "More options" area, unless the
feature cannot be used without them.

#### Scenario: Google client ID
- **WHEN** the installed build already contains a Google client ID
- **THEN** the field for another one is visible only after opening "More options"
