# User Organization Management

## Scope

Merge organization structure management into the user management page. Users are
managed as members of the organization tree instead of through a separate
organization page.

## Requirements

- The admin navigation exposes one user management entry for both users and
  organization units.
- `/admin/users` shows the organization tree beside the user table.
- Selecting an organization filters the user table by that organization.
- The user table can switch between direct members and members including child
  organizations.
- The organization pane in user management must only show the organization tree,
  and each tree node displays only the organization name.
- The organization tree follows the sidebar navigation visual style for row
  spacing, hover state, selected state, text color, and rounded item shape.
- Refreshing organization data must keep expandable tree nodes visible and
  expanded; tree expansion state is controlled instead of relying on one-time
  default expansion.
- Loading or selecting an organization must expand the root and selected
  ancestor path so child organizations are discoverable.
- Manual clicks on tree expand controls must be respected so users can collapse
  organization levels.
- Selecting any leaf organization, for example `cal/test1/111`, must keep the
  selected node visible in the organization tree and keep its ancestor path
  expanded.
- If the organization tree endpoint returns only the root while the list
  endpoint still contains child organizations, the user management page rebuilds
  the hierarchy from organization `parent_id` values so the tree remains usable.
- Organization create-child, edit, and delete actions are available only from
  the organization tree node right-click menu.
- Organization selectors must use tree-shaped options and display organization
  names, not raw ids, including when the selected parent is disabled or otherwise
  unavailable for reassignment.
- The selected organization summary must show the full hierarchy path from the
  root organization to the selected organization as a single breadcrumb string,
  for example `cal / test1 / 111`.
- Organization editing must allow admins to set a department leader.
- Updating an organization's disabled status must keep that organization visible
  in the tree immediately after saving; users should not need to refresh to see
  it again.
- Reopening organization edit after changing disabled/enabled status must show
  the latest saved status, not the previous form state.
- User creation and editing must allow admins to set an optional direct manager.
- The user table must show the effective leader returned by the backend.
- User rows can be dragged directly onto an organization tree node to move the
  user into that organization.
- Dropping a user onto a disabled organization must not submit an assignment.
- `/admin/organizations` is no longer a primary page and should redirect to
  `/admin/users` for compatibility.
- Authenticated users from local, LDAP, OIDC, and SAML login remain normal users
  with `organization_unit_id`; users without an explicit organization default to
  the protected root organization.

## Validation

- Run the frontend build after updating routes, navigation, and page structure.
- Confirm the merged page still supports user creation, user editing, role scope
  editing, and organization CRUD operations.
- Confirm by browser automation that clicking the root organization, clicking
  its expand control, and refreshing the page keep child organizations visible.
- Confirm by browser automation that clicking a leaf organization keeps that
  organization visible after the user table reloads.
