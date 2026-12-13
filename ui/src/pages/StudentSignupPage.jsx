import { useState } from 'react'
import { registerAndAuthenticateStudent } from '../api/identityApi'
import { getUserFacingMessage, UserFacingError } from '../api/userFacingErrors'
import CheckIcon from '../components/CheckIcon'
import LoadingSpinner from '../components/LoadingSpinner'
import SiteFooter from '../components/SiteFooter'
import SiteHeader from '../components/SiteHeader'
import '../styles/landing.css'
import '../styles/signup.css'
function StudentSignupPage({ onBack, onHome, onLogin, onAuthenticated }) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errorMessage, setErrorMessage] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [accountCreated, setAccountCreated] = useState(false)
  const handleSubmit = async (event) => {
    event.preventDefault()
    setErrorMessage('')
    setIsSubmitting(true)
    let registrationSucceeded = false
    try {
      const user = await registerAndAuthenticateStudent({ name, email, password })
      registrationSucceeded = true
      setPassword('')
      await onAuthenticated(user)
    } catch (error) {
      if (registrationSucceeded || (error instanceof UserFacingError && error.accountCreated)) {
        setPassword('')
        setAccountCreated(true)
      } else {
        setErrorMessage(
          getUserFacingMessage(error, "We couldn't create your account. Please try again."),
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
        <section className="student-signup-card" aria-labelledby="student-signup-title">
          <button className="back-link" type="button" onClick={onBack} disabled={isSubmitting}>
            Back to account types
          </button>

          {accountCreated ? (
            <div className="signup-success" role="status">
              <span className="success-mark" aria-hidden="true">
                <CheckIcon />
              </span>
              <p className="section-index">ACCOUNT CREATED</p>
              <h1 id="student-signup-title">You’re all set.</h1>
              <p>
                Your account was created, but we couldn’t sign you in. Please sign in to continue.
              </p>
              <button className="button button-primary button-large" type="button" onClick={onLogin}>
                Go to sign in
              </button>
            </div>
          ) : (
            <>
              <p className="eyebrow">
                <span className="eyebrow-dot" aria-hidden="true" />
                Student account
              </p>
              <h1 id="student-signup-title">Start with a question.</h1>
              <p className="student-signup-intro">
                Create your student account to get started with IQ-A.
              </p>

              <form className="signup-form" onSubmit={handleSubmit}>
                <label className="form-field">
                  <span>Name</span>
                  <input
                    autoComplete="name"
                    name="name"
                    type="text"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    required
                  />
                </label>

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

                <label className="form-field">
                  <span>Password</span>
                  <input
                    autoComplete="new-password"
                    name="password"
                    type="password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                  />
                </label>

                {errorMessage ? (
                  <p className="form-error" role="alert">
                    {errorMessage}
                  </p>
                ) : null}

                <button
                  className="button button-primary button-large form-submit"
                  type="submit"
                  disabled={isSubmitting}
                >
                  {isSubmitting ? (
                    <LoadingSpinner label="Creating account and signing you in…" />
                  ) : (
                    'Create student account'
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
export default StudentSignupPage
