import AccountMenu from '../components/AccountMenu'
import Brand from '../components/Brand'
import SiteFooter from '../components/SiteFooter'
import '../styles/dashboard.css'
import '../styles/landing.css'
const dashboardSections = [
  {
    number: '02',
    title: 'Test history',
    eyebrow: 'YOUR ACTIVITY',
    description: 'Completed tests and past attempts will appear here.',
    status: 'No test history yet',
  },
  {
    number: '03',
    title: 'Results',
    eyebrow: 'YOUR PROGRESS',
    description: 'Scores and feedback from your completed tests will be shown here.',
    status: 'No results yet',
  },
]
function StudentDashboardPage({ profile, onLogout }) {
  return (
    <div className="page-shell dashboard-shell">
      <header className="dashboard-header">
        <Brand />
        <div className="dashboard-header-actions">
          <span className="dashboard-role-label">Student space</span>
          <AccountMenu profile={profile} onLogout={onLogout} />
        </div>
      </header>

      <main id="top" className="dashboard-main">
        <section className="dashboard-welcome" aria-labelledby="dashboard-title">
          <div>
            <p className="eyebrow">
              <span className="eyebrow-dot" aria-hidden="true" />
              Your learning space
            </p>
            <h1 id="dashboard-title">Welcome back, {profile.name}.</h1>
            <p>Your tests, history, and results will find a home here.</p>
          </div>
          <span className="dashboard-welcome-mark" aria-hidden="true">
            IQ-A
          </span>
        </section>

        <section className="dashboard-grid" aria-label="Student dashboard sections">
          <article className="dashboard-card dashboard-card-upcoming">
            <div className="dashboard-card-topline">
              <span className="dashboard-card-number">01</span>
              <span className="dashboard-placeholder-tag">Coming up</span>
            </div>
            <p className="dashboard-card-eyebrow">NEXT ON YOUR LIST</p>
            <h2>Upcoming tests</h2>
            <p>Tests assigned to you by your organization will appear here.</p>
            <span className="dashboard-empty-state">No upcoming tests</span>
          </article>

          {dashboardSections.map((section) => (
            <article className="dashboard-card" key={section.number}>
              <div className="dashboard-card-topline">
                <span className="dashboard-card-number">{section.number}</span>
              </div>
              <p className="dashboard-card-eyebrow">{section.eyebrow}</p>
              <h2>{section.title}</h2>
              <p>{section.description}</p>
              <span className="dashboard-empty-state">{section.status}</span>
            </article>
          ))}
        </section>

        <p className="dashboard-note">
          These sections are placeholders while student test workflows are being built.
        </p>
      </main>

      <SiteFooter />
    </div>
  )
}
export default StudentDashboardPage
