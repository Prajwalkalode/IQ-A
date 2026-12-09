import ArrowIcon from './ArrowIcon'
import QuizPreview from './QuizPreview'
function HeroSection({ onLogin, onSignup }) {
  return (
    <section className="hero-section" aria-labelledby="hero-title">
      <div className="hero-copy">
        <p className="eyebrow">
          <span className="eyebrow-dot" aria-hidden="true" />A brighter way to learn
        </p>
        <h1 id="hero-title">
          Great ideas
          <br />
          start with a
          <br />
          <span>question.</span>
        </h1>
        <p className="hero-description">
          IQ-A brings quizzes and learning together—giving educators room to create and learners a
          place to grow, one question at a time.
        </p>

        <div className="hero-actions">
          <button className="button button-primary button-large" type="button" onClick={onSignup}>
            Get started
            <ArrowIcon />
          </button>
          <button className="button button-secondary button-large" type="button" onClick={onLogin}>
            I already have an account
          </button>
        </div>
        <p className="action-feedback" role="status">
          For students and educators
        </p>
      </div>

      <QuizPreview />
    </section>
  )
}
export default HeroSection
