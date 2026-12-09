const valueCards = [
  {
    number: '01',
    title: 'Create with purpose',
    description: 'Build thoughtful quizzes around the questions that matter.',
  },
  {
    number: '02',
    title: 'Practice with focus',
    description: 'Give every learner a clear place to test what they know.',
  },
  {
    number: '03',
    title: 'Grow with confidence',
    description: 'Make progress feel like a journey, not a finish line.',
  },
]
function ValueSection() {
  return (
    <section className="value-section" aria-label="What you can do with IQ-A">
      <div className="value-intro">
        <span className="section-index">01 / THE IQ-A WAY</span>
        <h2>Learning that keeps moving.</h2>
      </div>
      <div className="value-grid">
        {valueCards.map((card) => (
          <article className="value-card" key={card.number}>
            <span className="value-number">{card.number}</span>
            <h3>{card.title}</h3>
            <p>{card.description}</p>
          </article>
        ))}
      </div>
    </section>
  )
}
export default ValueSection
