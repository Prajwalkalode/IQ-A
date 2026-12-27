import { useState } from 'react'
import { registerAndAuthenticateOrganization } from '../api/identityApi'
import { getUserFacingMessage, UserFacingError } from '../api/userFacingErrors'
import CheckIcon from '../components/CheckIcon'
import LoadingSpinner from '../components/LoadingSpinner'
import OrganizationEmailField from '../components/OrganizationEmailField'
import PasswordConfirmationFeedback from '../components/PasswordConfirmationFeedback'
import PasswordInput from '../components/PasswordInput'
import SiteFooter from '../components/SiteFooter'
import SiteHeader from '../components/SiteHeader'
import { getPasswordConfirmationStatus } from '../utils/passwordConfirmation'
import '../styles/landing.css'
import '../styles/signup.css'

function OrganizationSignupPage({ onBack, onHome, onLogin, onAuthenticated }) {
  const [organizationId, setOrganizationId] = useState('')
  const [organizationName, setOrganizationName] = useState('')
  const [emailDomain, setEmailDomain] = useState('')
  const [adminName, setAdminName] = useState('')
  const [emailLocalPart, setEmailLocalPart] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [errorMessage, setErrorMessage] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [accountCreated, setAccountCreated] = useState(false)
  const confirmationStatus = getPasswordConfirmationStatus(password, confirmPassword)

  const handleSubmit = async (event) => {
    event.preventDefault()
    setErrorMessage('')
    if (confirmationStatus === 'mismatch') {
      setErrorMessage('Passwords do not match.')
      return
    }
    setIsSubmitting(true)
    let registrationSucceeded = false
    try {
      const user = await registerAndAuthenticateOrganization({
        organizationId,
        organizationName,
        emailDomain,
        adminName,
        emailLocalPart,
        password,
      })
      registrationSucceeded = true
      setPassword('')
      setConfirmPassword('')
      await onAuthenticated(user)
    } catch (error) {
      if (registrationSucceeded || (error instanceof UserFacingError && error.accountCreated)) {
        setPassword('')
        setConfirmPassword('')
        setAccountCreated(true)
      } else {
        setErrorMessage(
          getUserFacingMessage(error, "We couldn't create your organization. Please try again."),
        )
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="page-shell">
      <SiteHeader mode="flow" onHome={onHome} />

      <main id="top" className="signup-main student-signup-main">
        <section className="student-signup-card" aria-labelledby="organization-signup-title">
          <button className="back-link" type="button" onClick={onBack} disabled={isSubmitting}>
            Back to account types
          </button>

          {accountCreated ? (
            <div className="signup-success" role="status">
              <span className="success-mark" aria-hidden="true">
                <CheckIcon />
              </span>
              <p className="section-index">ORGANIZATION CREATED</p>
              <h1 id="organization-signup-title">You’re all set.</h1>
              <p>
                Your organization and admin account were created, but we couldn’t sign you in.
                Please sign in to continue.
              </p>
              <button className="button button-primary button-large" type="button" onClick={onLogin}>
                Go to sign in
              </button>
            </div>
          ) : (
            <>
              <p className="eyebrow">
                <span className="eyebrow-dot" aria-hidden="true" />
                Organization account
              </p>
              <h1 id="organization-signup-title">Set up your organization.</h1>
              <p className="student-signup-intro">
                Create an organization and its first admin account. Use an email domain you are
                authorized to manage; domain ownership verification is not currently required.
              </p>

              <form className="signup-form" onSubmit={handleSubmit}>
                <label className="form-field">
                  <span>Organization name</span>
                  <input
                    autoComplete="organization"
                    maxLength={100}
                    value={organizationName}
                    onChange={(event) => setOrganizationName(event.target.value)}
                    required
                  />
                </label>

                <label className="form-field">
                  <span>Organization ID</span>
                  <input
                    autoComplete="off"
                    value={organizationId}
                    onChange={(event) => setOrganizationId(event.target.value)}
                    pattern="[a-zA-Z0-9]+(?:-[a-zA-Z0-9]+)*"
                    minLength={3}
                    maxLength={40}
                    required
                  />
                  <small>Use 3–40 letters, numbers, or hyphen-separated words.</small>
                </label>

                <label className="form-field">
                  <span>Organization email domain</span>
                  <input
                    autoComplete="url"
                    inputMode="url"
                    placeholder="example.edu"
                    value={emailDomain}
                    onChange={(event) => setEmailDomain(event.target.value)}
                    pattern="@?[a-zA-Z0-9-]+(?:\\.[a-zA-Z0-9-]+)+"
                    maxLength={253}
                    required
                  />
                  <small>Organization account emails will use this domain.</small>
                </label>

                <label className="form-field">
                  <span>Admin name</span>
                  <input
                    autoComplete="name"
                    maxLength={100}
                    value={adminName}
                    onChange={(event) => setAdminName(event.target.value)}
                    required
                  />
                </label>

                <OrganizationEmailField
                  value={emailLocalPart}
                  domain={emailDomain.trim().replace(/^@/, '').toLowerCase()}
                  onChange={setEmailLocalPart}
                />

                <label className="form-field">
                  <span>Password</span>
                  <PasswordInput
                    aria-label="Password"
                    autoComplete="new-password"
                    minLength={8}
                    maxLength={128}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                  />
                </label>
                <label className="form-field">
                  <span>Confirm password</span>
                  <PasswordInput
                    aria-label="Confirm password"
                    autoComplete="new-password"
                    minLength={8}
                    maxLength={128}
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    required
                    aria-describedby="organization-password-confirmation"
                  />
                </label>
                <PasswordConfirmationFeedback
                  id="organization-password-confirmation"
                  status={confirmationStatus}
                />

                {errorMessage ? (
                  <p className="form-error" role="alert">
                    {errorMessage}
                  </p>
                ) : null}

                <button
                  className="button button-primary button-large form-submit"
                  type="submit"
                  disabled={isSubmitting || confirmationStatus === 'mismatch'}
                >
                  {isSubmitting ? (
                    <LoadingSpinner label="Creating organization and signing you in…" />
                  ) : (
                    'Create organization account'
                  )}
                </button>
              </form>
              <p className="login-signup-prompt">
                Already have an account?{' '}
                <button type="button" onClick={onLogin}>
                  Sign in
                </button>
              </p>
            </>
          )}
        </section>
      </main>

      <SiteFooter />
    </div>
  )
}

export default OrganizationSignupPage
