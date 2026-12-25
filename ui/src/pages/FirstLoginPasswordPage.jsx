import { useState } from 'react'
import { changeOwnPassword } from '../api/identityApi'
import { getUserFacingMessage } from '../api/userFacingErrors'
import LoadingSpinner from '../components/LoadingSpinner'
import SiteFooter from '../components/SiteFooter'
import SiteHeader from '../components/SiteHeader'
import { getPasswordConfirmationStatus } from '../utils/passwordConfirmation'
import '../styles/landing.css'
import '../styles/signup.css'

function FirstLoginPasswordPage({ token, onLogout, onPasswordChanged }) {
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [errorMessage, setErrorMessage] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const confirmationStatus = getPasswordConfirmationStatus(newPassword, confirmPassword)

  const handleSubmit = async (event) => {
    event.preventDefault()
    setErrorMessage('')
    if (confirmationStatus === 'mismatch') {
      setErrorMessage('New passwords do not match.')
      return
    }
    if (newPassword === currentPassword) {
      setErrorMessage('Choose a password different from your temporary password.')
      return
    }

    setIsSubmitting(true)
    try {
      const result = await changeOwnPassword(token, currentPassword, newPassword)
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      onPasswordChanged(result.token)
    } catch (error) {
      setErrorMessage(getUserFacingMessage(error, "We couldn't change your password. Please try again."))
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="page-shell">
      <SiteHeader mode="locked" />
      <main id="top" className="signup-main student-signup-main">
        <section className="student-signup-card" aria-labelledby="first-login-password-title">
          <p className="eyebrow">
            <span className="eyebrow-dot" aria-hidden="true" />
            First sign-in
          </p>
          <h1 id="first-login-password-title">Choose a new password.</h1>
          <p className="student-signup-intro">
            Your account was created with a temporary password. Set a new password to continue.
          </p>
          <form className="signup-form" onSubmit={handleSubmit}>
            <label className="form-field">
              <span>Temporary password</span>
              <input
                autoComplete="current-password"
                type="password"
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
                required
              />
            </label>
            <label className="form-field">
              <span>New password</span>
              <input
                autoComplete="new-password"
                type="password"
                minLength={8}
                maxLength={128}
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                required
              />
            </label>
            <label className="form-field">
              <span>Confirm new password</span>
              <input
                autoComplete="new-password"
                type="password"
                minLength={8}
                maxLength={128}
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                required
                aria-describedby="password-confirmation-status"
              />
            </label>
            <p
              id="password-confirmation-status"
              className={`password-confirmation-status is-${confirmationStatus}`}
              role={confirmationStatus === 'mismatch' ? 'alert' : 'status'}
              aria-live="polite"
            >
              {confirmationStatus === 'match'
                ? 'Passwords match.'
                : confirmationStatus === 'mismatch'
                  ? 'Passwords do not match.'
                  : ''}
            </p>
            {errorMessage ? <p className="form-error" role="alert">{errorMessage}</p> : null}
            <button
              className="button button-primary button-large form-submit"
              type="submit"
              disabled={isSubmitting || confirmationStatus === 'mismatch'}
            >
              {isSubmitting ? <LoadingSpinner label="Updating password…" /> : 'Set new password'}
            </button>
            <button
              className="button button-secondary form-submit"
              type="button"
              onClick={onLogout}
              disabled={isSubmitting}
            >
              Sign out
            </button>
          </form>
        </section>
      </main>
      <SiteFooter />
    </div>
  )
}

export default FirstLoginPasswordPage
