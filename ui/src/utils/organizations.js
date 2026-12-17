export function filterOrganizations(organizations, search) {
  const query = search.trim().toLowerCase()
  if (!query) return organizations
  return organizations.filter((organization) =>
    `${organization.name} ${organization.organizationId}`.toLowerCase().includes(query),
  )
}

export function getOrganizationPageCount(organizations, pageSize) {
  return Math.ceil(organizations.length / pageSize)
}

export function getOrganizationPage(organizations, page, pageSize) {
  const start = page * pageSize
  return organizations.slice(start, start + pageSize)
}
