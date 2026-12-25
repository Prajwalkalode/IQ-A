export function composeOrganizationEmail(localPart, emailDomain) {
  const normalizedLocalPart = localPart.trim().toLowerCase()
  const normalizedDomain = emailDomain.trim().replace(/^@/, '').toLowerCase()
  return `${normalizedLocalPart}@${normalizedDomain}`
}
