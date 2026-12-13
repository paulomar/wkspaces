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

### Requirement: No window left behind
While the feature is on and connected, the app SHALL check all windows at least every two seconds and give
missing names and icons back, without waiting for an action of the user.

#### Scenario: Title arrives late
- **WHEN** Windows shows the new title of a window later than the extension reports it
- **THEN** the window gets its name and icon within two seconds, without a change of tab or focus

#### Scenario: Icon replaced
- **WHEN** the browser puts its own icon back on a window with a workspace
- **THEN** the window shows the workspace's icon again within two seconds

### Requirement: Never a wrong name
A window SHALL only be labeled when it is identified without ambiguity by its title, position, focus or the
order in which the windows were last used. An ambiguous window SHALL stay without a name until it can be
identified, at the latest after it has had focus for one second, and the status SHALL say that it waits.

#### Scenario: Same page in the same position
- **WHEN** two windows of different workspaces show the same page at the same position
- **THEN** neither shows the other's name, and each shows its own at the latest after it has had focus

#### Scenario: Wrong order corrected
- **WHEN** two windows with the same page got each other's name, and one of them has focus for two seconds
- **THEN** both show their own name

#### Scenario: Several browsers and profiles
- **WHEN** two browsers, or two profiles of one browser, use the feature at the same time
- **THEN** each window shows only the workspace of its own profile

### Requirement: Opt-in setting
The settings page SHALL offer the feature in a section named after the Windows taskbar, on Windows only,
off by default and per browser. Connecting SHALL request the permission to communicate with the app. If
the permission is refused, the feature SHALL stay off and nothing else changes.

#### Scenario: Default
- **WHEN** the extension is installed or updated
- **THEN** the feature is off, and no new permission was requested

#### Scenario: Permission refused
- **WHEN** the user connects and refuses the permission
- **THEN** the feature is off and the page explains that the permission is needed

#### Scenario: Other systems
- **WHEN** the settings page is opened on macOS or Linux
- **THEN** the section is not shown

### Requirement: Guided installation
Before anything is turned on, the settings page SHALL explain what the feature shows, that it needs the
OpenWorkspaces Companion app and why, and SHALL offer the download and the connection as numbered steps,
with the Windows warning for new programs. It SHALL always show the state and one main action for it, and
SHALL connect by itself when the app is installed later.

#### Scenario: First visit
- **WHEN** the user opens the settings page on Windows with the feature off
- **THEN** the app, the reason for it, its download and the step to connect are visible

#### Scenario: Connect for the first time
- **WHEN** the app is installed and the user connects and accepts the browser's question
- **THEN** the page shows "Connected" with the app's version within 10 seconds, without any action by the
  user, and all windows and workspaces stay as they were

#### Scenario: Install after connecting
- **WHEN** the feature is on without the app, and the user runs the installer
- **THEN** the page changes to "Connected" without restarting the browser

#### Scenario: Cannot connect
- **WHEN** the app cannot be started or ends repeatedly
- **THEN** the page shows the browser's reason and what to do

#### Scenario: App removed
- **WHEN** the app is uninstalled while the feature is on
- **THEN** windows have their normal titles, and the page offers the download again

### Requirement: Setup that explains itself
The installer SHALL say, before changing anything, what the app does, that it belongs to the
OpenWorkspaces browser extension, and what it adds to the computer. Afterwards it SHALL say how to connect
the browser and show when the connection works. All texts SHALL be in Portuguese or English, following
Windows.

#### Scenario: First installation
- **WHEN** the user opens the downloaded file
- **THEN** the purpose, the extension and the changes are explained, and nothing is installed until the
  user chooses to install

#### Scenario: Last step
- **WHEN** the installation is done and a browser connects
- **THEN** the open setup window changes to "Connected" with the browser's name

#### Scenario: Opened again
- **WHEN** the same version is already installed and the user opens the file
- **THEN** it offers to see the state, repair or remove the app

### Requirement: Visible state
The app SHALL show one icon near the Windows clock while it runs, which tells whether a browser is
connected. Its menu SHALL open a status window with the connected browsers and the settings page of the
extension. The status SHALL also list browsers that run without any window. The Start menu SHALL have an
entry that opens the status.

#### Scenario: Connected
- **WHEN** Brave and Edge are connected
- **THEN** there is one icon, and the status lists both with the number of windows that have a workspace

#### Scenario: Not connected
- **WHEN** the app was installed and no browser is connected
- **THEN** the icon is grey and the status says how to connect

#### Scenario: Browser closed
- **WHEN** a connected browser closes or its copy of the app ends
- **THEN** the icon stops showing it as connected within 5 seconds

#### Scenario: Browser in the background
- **WHEN** Chrome keeps running after its last window was closed
- **THEN** the status says that Google Chrome runs in the background without windows, connected or not

### Requirement: Turn off and quit
The icon's menu and the status window SHALL turn the app off and on for all browsers. While it is off, all
windows SHALL have the browser's titles and icons, and the icon SHALL stay, in grey. The menu SHALL also
quit the app: all its processes end, and it SHALL stay ended until the user opens it again. Both choices
SHALL survive restarts of the browser and of Windows, and the extension's settings page SHALL show them as
the user's choice, not as a problem.

#### Scenario: Turn off and on
- **WHEN** the user turns the app off in the icon's menu, and later on
- **THEN** within two seconds all windows lose, and later get back, names and icons, in every browser

#### Scenario: Still off after a restart
- **WHEN** the app is off and the browser is closed and opened
- **THEN** the windows keep the browser's titles, and the icon is grey

#### Scenario: Quit
- **WHEN** the user quits the app
- **THEN** its icon and processes are gone, also after using the browser, and the settings page says that the
  app was closed and how to open it

#### Scenario: Opened again
- **WHEN** the user opens the app from the Start menu after quitting it
- **THEN** the icon is back, and the browsers connect again after the next use, without opening the settings

### Requirement: Installation without administrator rights
The app SHALL install, update and uninstall for the current Windows user without administrator rights,
and SHALL appear in the list of installed apps. Uninstalling SHALL remove its files, icon, Start
menu entry and browser registrations and nothing that belongs to other programs.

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
- **WHEN** the user turns the feature off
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
