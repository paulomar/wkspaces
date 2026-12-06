# Spec Delta

## ADDED Requirements

### Requirement: Migration to schema version 2
On first start after updating, data stored with schema version 1 SHALL be migrated to version 2 without losing workspaces, tabs, names, colors, order, bindings or settings. Migrated tabs SHALL be unpinned and ungrouped, and migrated workspaces SHALL have no groups.

#### Scenario: Upgrade from v0.1.0
- **WHEN** the extension starts with data written by schema version 1
- **THEN** every workspace and tab is still present with the same identifiers
- **AND** the stored schema version is 2
