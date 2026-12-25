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
