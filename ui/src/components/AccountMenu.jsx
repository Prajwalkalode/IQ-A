import { useState } from 'react'
import LoadingSpinner from './LoadingSpinner'
import { getRoleLabel } from '../utils/rolePermissions'
function initialsFor(name) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] ?? '')
    .join('')
    .toUpperCase()
}
function AccountMenu({ profile, onLogout }) {
  const roleLabel = getRoleLabel(profile.role)
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const [isProfileOpen, setIsProfileOpen] = useState(false)
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const handleLogout = async () => {
    setErrorMessage('')
    setIsLoggingOut(true)
    try {
      await onLogout()
    } catch {
      setErrorMessage("We couldn't log you out right now. Please try again.")
    } finally {
      setIsLoggingOut(false)
    }
  }
  return (
    <div className="account-menu-wrap">
      <button
        className="account-trigger"
        type="button"
        aria-expanded={isMenuOpen}
        aria-haspopup="true"
        aria-controls="account-actions"
        onClick={() => {
          setIsMenuOpen((isOpen) => !isOpen)
          setIsProfileOpen(false)
        }}
      >
        <span className="account-avatar" aria-hidden="true">
          {initialsFor(profile.name)}
        </span>
        <span className="account-trigger-copy">
          <strong>{profile.name}</strong>
          <small>{roleLabel}</small>
        </span>
        <span className="account-chevron" aria-hidden="true">
          ▾
        </span>
      </button>

      {isMenuOpen ? (
        <div className="account-menu" id="account-actions">
          <button
            type="button"
            onClick={() => {
              setIsMenuOpen(false)
              setIsProfileOpen(true)
              setErrorMessage('')
            }}
          >
            View profile
          </button>
          <button type="button" onClick={handleLogout} disabled={isLoggingOut}>
            {isLoggingOut ? <LoadingSpinner label="Logging out…" /> : 'Log out'}
          </button>
          {errorMessage ? (
            <p className="account-menu-error" role="alert">
              {errorMessage}
            </p>
          ) : null}
        </div>
      ) : null}

      {isProfileOpen ? (
        <section className="profile-popover" aria-label={`${roleLabel} profile`}>
          <div className="profile-popover-heading">
            <h2>Profile</h2>
            <button
              className="profile-close"
              type="button"
              aria-label="Close profile"
              onClick={() => setIsProfileOpen(false)}
            >
              ×
            </button>
          </div>
          <dl>
            <div>
              <dt>Name</dt>
              <dd>{profile.name}</dd>
            </div>
            <div>
              <dt>Email</dt>
              <dd>{profile.email}</dd>
            </div>
            <div>
              <dt>Account type</dt>
              <dd>{roleLabel}</dd>
            </div>
          </dl>
        </section>
      ) : null}
    </div>
  )
}
export default AccountMenu
