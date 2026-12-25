import ArrowIcon from '../components/ArrowIcon'
import SiteFooter from '../components/SiteFooter'
import SiteHeader from '../components/SiteHeader'
import '../styles/landing.css'
import '../styles/signup.css'
function SignupOptionsPage({ onHome, onOrganizationSignup }) {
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
            Create an organization account to set up your learning community and invite learners.
          </p>

          <div className="signup-options signup-options-single">
            <article className="signup-option signup-option-featured">
              <div className="signup-option-heading">
                <span className="option-index">01</span>
                <span className="temporary-label">Available now</span>
              </div>
              <p className="option-audience">For schools and institutions</p>
              <h2>Sign up as an organization</h2>
              <p>
                Create your organization and its first admin account. Student accounts are
                created by organization administrators.
              </p>
              <button
                className="button button-primary button-large"
                type="button"
                onClick={onOrganizationSignup}
              >
                Organization sign-up
                <ArrowIcon />
              </button>
            </article>
          </div>

        </section>
      </main>

      <SiteFooter />
    </div>
  )
}
export default SignupOptionsPage
