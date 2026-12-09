import { useState } from 'react'
import { registerStudent } from '../api/identityApi'
import CheckIcon from '../components/CheckIcon'
import LoadingSpinner from '../components/LoadingSpinner'
import SiteFooter from '../components/SiteFooter'
import SiteHeader from '../components/SiteHeader'
import '../styles/landing.css'
import '../styles/signup.css'
function StudentSignupPage({ onBack, onHome }) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errorMessage, setErrorMessage] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isComplete, setIsComplete] = useState(false)
  const handleSubmit = async (event) => {
    event.preventDefault()
    setErrorMessage('')
    setIsSubmitting(true)
    try {
      await registerStudent({ name, email, password })
      setPassword('')
      setIsComplete(true)
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Student sign-up failed because of an unexpected error.',
      )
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

          {isComplete ? (
            <div className="signup-success" role="status">
              <span className="success-mark" aria-hidden="true">
                <CheckIcon />
              </span>
              <p className="section-index">ACCOUNT CREATED</p>
              <h1 id="student-signup-title">You’re all set.</h1>
              <p>Your student account has been created successfully.</p>
              <button className="button button-primary button-large" type="button" onClick={onHome}>
                Back to home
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
                    <LoadingSpinner label="Creating account…" />
                  ) : (
                    'Create student account'
                  )}
                </button>
              </form>
            </>
          )}
        </section>
      </main>

      <SiteFooter />
    </div>
  )
}
export default StudentSignupPage
