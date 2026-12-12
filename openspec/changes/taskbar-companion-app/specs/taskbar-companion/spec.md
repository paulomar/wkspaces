# Spec Delta

## Purpose
Shows which workspace each browser window holds in the Windows taskbar preview and Alt+Tab, through an
optional companion app that the user installs.

## ADDED Requirements

### Requirement: Workspace identity on windows
While the feature is on and connected, each identified window bound to a workspace SHALL show
`<workspace> · <page title>` as its window title and the workspace's icon as its window icon. Windows
without a workspace SHALL keep the browser's title and icon.

#### Scenario: Taskbar preview
- **WHEN** "Work" and "Home" are open in two windows and the user points at the browser in the taskbar
- **THEN** the previews start with "Work ·" and "Home ·" and show each workspace's icon

#### Scenario: Page changes
- **WHEN** the user switches tabs or a page changes its title in a "Work" window
- **THEN** the title shows "Work ·" before the new page title, within 100 ms in 95% of cases

#### Scenario: Workspace edited
- **WHEN** the user renames "Work" to "Office" or changes its icon or color
- **THEN** its open window shows the new name or icon

#### Scenario: Window without workspace
- **WHEN** a window is not bound to a workspace, or its workspace is deleted
- **THEN** it has the browser's own title and icon

### Requirement: Never a wrong name
A window SHALL only be labeled when it is identified without ambiguity. An ambiguous window SHALL stay
without a name until it can be identified, at the latest after it has had focus for one second.

#### Scenario: Same page in the same position
- **WHEN** two windows of different workspaces show the same page at the same position
- **THEN** neither shows the other's name, and each shows its own after it has had focus

#### Scenario: Several browsers and profiles
- **WHEN** two browsers, or two profiles of one browser, use the feature at the same time
- **THEN** each window shows only the workspace of its own profile

### Requirement: Opt-in setting
The settings page SHALL offer the feature in an "Advanced" section on Windows only, off by default and
per browser. Turning it on SHALL request the permission to communicate with the app. If the permission
is refused, the option SHALL stay off and nothing else changes.

#### Scenario: Default
- **WHEN** the extension is installed or updated
- **THEN** the feature is off, and no new permission was requested

#### Scenario: Permission refused
- **WHEN** the user turns the option on and refuses the permission
- **THEN** the option is off again and the page explains that the permission is needed

#### Scenario: Other systems
- **WHEN** the settings page is opened on macOS or Linux
- **THEN** the option is not shown

### Requirement: Guided installation
While the feature is on, the settings page SHALL show the connection state. When the app is not found it
SHALL offer its download, explain the Windows warning for new programs, and connect by itself after the
installation.

#### Scenario: Install
- **WHEN** the option is on without the app, and the user downloads and runs the installer
- **THEN** the page changes to "Connected" with the app's version, without restarting the browser

#### Scenario: App removed
- **WHEN** the app is uninstalled while the option is on
- **THEN** windows have their normal titles, and the page offers the download again

### Requirement: Installation without administrator rights
The app SHALL install, update and uninstall for the current Windows user without administrator rights,
and SHALL appear in the list of installed apps. Uninstalling SHALL remove its files and browser
registrations and nothing that belongs to other programs.

#### Scenario: Uninstall
- **WHEN** the user uninstalls the app in Windows Settings
- **THEN** its files and registrations are gone, and other programs' browser registrations still work

### Requirement: Compatible versions
Extension and app SHALL exchange a protocol version when they connect. Different releases with a
compatible protocol SHALL work together. With an incompatible protocol, no window SHALL be labeled and
the settings page SHALL say which side to update.

#### Scenario: Old app
- **WHEN** the extension needs a newer protocol than the installed app supports
- **THEN** titles stay normal, and the page asks the user to update the app, with the download

### Requirement: Restore and recovery
Turning the feature off SHALL restore the titles and icons of all windows. After the app ends
unexpectedly, the extension SHALL start it again, and names SHALL NOT appear twice. Repeated failures
SHALL stop the attempts and be shown in the settings page.

#### Scenario: Turn off
- **WHEN** the user turns the option off
- **THEN** all windows have the browser's own titles and icons, and the browser's copy of the app has ended

#### Scenario: App ends unexpectedly
- **WHEN** the app's process is ended in Task Manager
- **THEN** it runs again within 10 seconds and each title has the workspace name once

### Requirement: Companion privacy
The app SHALL accept messages only from the OpenWorkspaces extension, SHALL NOT use the network, and
SHALL NOT store or log page titles or workspace names.

#### Scenario: Another extension
- **WHEN** another extension tries to connect to the app
- **THEN** the browser refuses the connection
