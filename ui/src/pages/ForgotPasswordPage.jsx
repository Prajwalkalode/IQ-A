import { useState } from 'react'
import { checkRegisteredEmail, resetUserPassword } from '../api/identityApi'
import { getUserFacingMessage } from '../api/userFacingErrors'
import LoadingSpinner from '../components/LoadingSpinner'
import PasswordConfirmationFeedback from '../components/PasswordConfirmationFeedback'
import PasswordInput from '../components/PasswordInput'
import SiteFooter from '../components/SiteFooter'
import SiteHeader from '../components/SiteHeader'
import { getPasswordConfirmationStatus } from '../utils/passwordConfirmation'
import '../styles/landing.css'
import '../styles/signup.css'

function ForgotPasswordPage({ onBack, onLogin }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [emailVerified, setEmailVerified] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [successMessage, setSuccessMessage] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const confirmationStatus = getPasswordConfirmationStatus(password, confirmPassword)

  const checkEmail = async (event) => {
    event.preventDefault()
    setErrorMessage('')
    setSuccessMessage('')
    setIsSubmitting(true)
    try {
      const exists = await checkRegisteredEmail(email)
      if (!exists) {
        setErrorMessage('No account uses this email address.')
        return
      }
      setEmailVerified(true)
      setSuccessMessage('Email found. Enter a new password.')
    } catch (error) {
      setErrorMessage(getUserFacingMessage(error, "We couldn't check this email. Please try again."))
    } finally {
      setIsSubmitting(false)
    }
  }

  const resetPassword = async (event) => {
    event.preventDefault()
    setErrorMessage('')
    setSuccessMessage('')
    if (password.length < 8) {
      setErrorMessage('Password must be at least 8 characters.')
      return
    }
    if (confirmationStatus === 'mismatch') {
      setErrorMessage('Passwords do not match.')
      return
    }
    setIsSubmitting(true)
    try {
      await resetUserPassword(email, password)
      setPassword('')
      setConfirmPassword('')
      setSuccessMessage('Password updated. You can sign in now.')
      setEmailVerified(false)
    } catch (error) {
      setErrorMessage(getUserFacingMessage(error, "We couldn't update the password. Please try again."))
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="page-shell">
      <SiteHeader mode="flow" onHome={onBack} />
      <main id="top" className="signup-main student-signup-main">
        <section className="student-signup-card" aria-labelledby="forgot-password-title">
          <p className="eyebrow">
            <span className="eyebrow-dot" aria-hidden="true" />
            Temporary password reset
          </p>
          <h1 id="forgot-password-title">Reset password.</h1>
          <p className="student-signup-intro">
            Enter the account email, then choose a new password.
          </p>

          {!emailVerified ? (
            <form className="signup-form" onSubmit={checkEmail}>
              {successMessage ? <p className="signup-status" role="status">{successMessage}</p> : null}
              <label className="form-field">
                <span>Email</span>
                <input
                  autoComplete="email"
                  name="email"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                />
              </label>
              {errorMessage ? <p className="form-error" role="alert">{errorMessage}</p> : null}
              <button className="button button-primary button-large form-submit" type="submit" disabled={isSubmitting}>
                {isSubmitting ? <LoadingSpinner label="Checking email…" /> : 'Check email'}
              </button>
            </form>
          ) : (
            <form className="signup-form" onSubmit={resetPassword}>
              <p className="signup-status" role="status">{successMessage}</p>
              <label className="form-field">
                <span>New password</span>
                <PasswordInput
                  aria-label="New password"
                  autoComplete="new-password"
                  name="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  minLength={8}
                  required
                />
              </label>
              <label className="form-field">
                <span>Confirm new password</span>
                <PasswordInput
                  aria-label="Confirm new password"
                  autoComplete="new-password"
                  name="confirmPassword"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  minLength={8}
                  required
                  aria-describedby="forgot-password-confirmation"
                />
              </label>
              <PasswordConfirmationFeedback
                id="forgot-password-confirmation"
                status={confirmationStatus}
              />
              {errorMessage ? <p className="form-error" role="alert">{errorMessage}</p> : null}
              <button
                className="button button-primary button-large form-submit"
                type="submit"
                disabled={isSubmitting || confirmationStatus === 'mismatch'}
              >
                {isSubmitting ? <LoadingSpinner label="Updating password…" /> : 'Update password'}
              </button>
            </form>
          )}

          {successMessage && !emailVerified ? (
            <p className="login-signup-prompt">
              <button type="button" onClick={onLogin}>Return to sign in</button>
            </p>
          ) : null}
        </section>
      </main>
      <SiteFooter />
    </div>
  )
}

export default ForgotPasswordPage
