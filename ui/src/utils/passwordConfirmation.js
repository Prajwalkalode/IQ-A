export function getPasswordConfirmationStatus(password, confirmation) {
  if (!password || !confirmation) {
    return 'pending'
  }
  return password === confirmation ? 'match' : 'mismatch'
}
