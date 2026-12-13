import { useState } from 'react'
import ArrowIcon from '../components/ArrowIcon'
import SiteFooter from '../components/SiteFooter'
import SiteHeader from '../components/SiteHeader'
import '../styles/landing.css'
import '../styles/signup.css'
function SignupOptionsPage({ onHome, onStudentSignup }) {
  const [organizationMessage, setOrganizationMessage] = useState('')
  return (
    <div className="page-shell">
      <SiteHeader mode="flow" onHome={onHome} />

      <main id="top" className="signup-main">
        <section className="signup-content" aria-labelledby="signup-title">
          <p className="eyebrow">
            <span className="eyebrow-dot" aria-hidden="true" />A place to begin
          </p>
          <h1 id="signup-title">How would you like to join?</h1>
          <p className="signup-intro">
            Organization accounts are the long-term path. Student sign-up is available while
            organization onboarding is in development.
          </p>

          <div className="signup-options">
            <article className="signup-option">
              <div className="signup-option-heading">
                <span className="option-index">01</span>
                <span className="coming-soon">Coming soon</span>
              </div>
              <p className="option-audience">For schools and institutions</p>
              <h2>Sign up as an organization</h2>
              <p>Set up your organization and create a home for your learning community.</p>
              <button
                className="button button-secondary button-large"
                type="button"
                onClick={() => setOrganizationMessage('Organization sign-up is coming soon.')}
              >
                Organization sign-up
                <ArrowIcon />
              </button>
            </article>

            <article className="signup-option signup-option-featured">
              <div className="signup-option-heading">
                <span className="option-index">02</span>
                <span className="temporary-label">Available for now</span>
              </div>
              <p className="option-audience">For learners</p>
              <h2>Sign up as a student</h2>
              <p>Create a student account using the current sign-up flow.</p>
              <button
                className="button button-primary button-large"
                type="button"
                onClick={onStudentSignup}
              >
                Student sign-up
                <ArrowIcon />
              </button>
            </article>
          </div>

          <p className="signup-status" role="status" aria-live="polite">
            {organizationMessage}
          </p>
        </section>
      </main>

      <SiteFooter />
    </div>
  )
}
export default SignupOptionsPage
