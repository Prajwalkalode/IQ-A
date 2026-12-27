import { useState } from 'react'
import { authenticateUser } from '../api/identityApi'
import { getUserFacingMessage } from '../api/userFacingErrors'
import LoadingSpinner from '../components/LoadingSpinner'
import PasswordInput from '../components/PasswordInput'
import SiteFooter from '../components/SiteFooter'
import SiteHeader from '../components/SiteHeader'
import '../styles/landing.css'
import '../styles/signup.css'
function StudentLoginPage({
  onAuthenticated,
  onHome,
  onSignup,
  onForgotPassword,
  restoreNotice,
}) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errorMessage, setErrorMessage] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const handleSubmit = async (event) => {
    event.preventDefault()
    setErrorMessage('')
    setIsSubmitting(true)
    try {
      const user = await authenticateUser({ email, password })
      setPassword('')
      await onAuthenticated(user)
    } catch (error) {
      setErrorMessage(getUserFacingMessage(error, "We couldn't sign you in. Please try again."))
    } finally {
      setIsSubmitting(false)
    }
  }
  return (
    <div className="page-shell">
      <SiteHeader mode="flow" onHome={onHome} />

      <main id="top" className="signup-main student-signup-main">
        <section className="student-signup-card" aria-labelledby="student-login-title">
          <p className="eyebrow">
            <span className="eyebrow-dot" aria-hidden="true" />
            IQ-A account
          </p>
          <h1 id="student-login-title">Welcome back.</h1>
          <p className="student-signup-intro">Sign in with your student or teacher account.</p>

          <form className="signup-form" onSubmit={handleSubmit}>
            {restoreNotice ? (
              <p className="form-error" role="status">
                {restoreNotice}
              </p>
            ) : null}

            <label className="form-field">
              <span>Email</span>
              <input
                autoComplete="username"
                name="email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
            </label>

            <label className="form-field">
              <span>Password</span>
              <PasswordInput
                aria-label="Password"
                autoComplete="current-password"
                name="password"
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
              {isSubmitting ? <LoadingSpinner label="Signing you in…" /> : 'Sign in'}
            </button>
          </form>

          <p className="login-signup-prompt">
            New to IQ-A?{' '}
            <button type="button" onClick={onSignup}>
              Create a student account
            </button>
          </p>
          <p className="login-signup-prompt">
            <button type="button" onClick={onForgotPassword}>
              Forgot password?
            </button>
          </p>
        </section>
      </main>

      <SiteFooter />
    </div>
  )
}
export default StudentLoginPage
