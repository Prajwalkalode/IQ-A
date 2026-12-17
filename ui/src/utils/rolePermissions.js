export const roleLabels = {
  admin: 'Admin',
  org_admin: 'Organization Admin',
  org_manager: 'Organization Manager',
  teacher: 'Teacher',
  student: 'Student',
}

export function getRoleLabel(role) {
  return roleLabels[role] || 'Account'
}

export function canAccessOrganizationManagement(role) {
  return ['admin', 'org_admin', 'org_manager'].includes(role)
}

export function canCreateOrganizations(role) {
  return role === 'admin'
}

export function canManageOrganizationAccounts(role) {
  return ['org_admin', 'org_manager'].includes(role)
}
