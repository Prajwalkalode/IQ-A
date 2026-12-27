export function composeOrganizationEmail(localPart, emailDomain) {
  const normalizedLocalPart = localPart.trim().toLowerCase()
  const normalizedDomain = emailDomain.trim().replace(/^@/, '').toLowerCase()
  return `${normalizedLocalPart}@${normalizedDomain}`
}

export function isValidOrganizationEmailLocalPart(localPart) {
  const normalizedLocalPart = localPart.trim().toLowerCase()
  return (
    /^[a-z0-9._+-]+$/.test(normalizedLocalPart) &&
    !normalizedLocalPart.startsWith('.') &&
    !normalizedLocalPart.endsWith('.') &&
    !normalizedLocalPart.includes('..')
  )
}
