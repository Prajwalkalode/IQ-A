import CheckIcon from './CheckIcon'
import SparkleIcon from './SparkleIcon'
function QuizPreview() {
  return (
    <div className="hero-art" role="img" aria-label="Illustration of a quiz card">
      <div className="art-orbit orbit-one" />
      <div className="art-orbit orbit-two" />
      <div className="sparkle sparkle-one">
        <SparkleIcon />
      </div>
      <div className="sparkle sparkle-two">
        <SparkleIcon />
      </div>

      <article className="quiz-preview">
        <div className="preview-topline">
          <span className="preview-label">A little check-in</span>
          <span className="preview-status">
            <span aria-hidden="true" />
            READY
          </span>
        </div>
        <div className="preview-rule" />
        <p className="preview-kicker">QUESTION 01</p>
        <h2>What helps a new idea really stick?</h2>
        <div className="answer-option answer-selected">
          <span className="answer-icon">
            <CheckIcon />
          </span>
          <span>Curiosity and a little practice</span>
        </div>
        <div className="answer-option">
          <span className="answer-empty" aria-hidden="true" />
          <span>Getting everything right first try</span>
        </div>
        <div className="preview-bottom">
          <div className="progress-copy">
            <span>YOUR MOMENTUM</span>
            <span>
              01 <small>/ 05</small>
            </span>
          </div>
          <div
            className="progress-track"
            role="progressbar"
            aria-label="Quiz preview progress"
            aria-valuemin={0}
            aria-valuemax={5}
            aria-valuenow={1}
          >
            <span />
          </div>
        </div>
      </article>

      <div className="floating-note">
        <span className="note-icon" aria-hidden="true">
          <CheckIcon />
        </span>
        <span>
          <strong>Small steps</strong>
          <small>add up to big things</small>
        </span>
      </div>
      <div className="art-caption">
        <span className="caption-line" />
        <span>One question at a time</span>
      </div>
    </div>
  )
}
export default QuizPreview
