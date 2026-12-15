import AccountMenu from '../components/AccountMenu'
import Brand from '../components/Brand'
import SiteFooter from '../components/SiteFooter'
import '../styles/dashboard.css'
import '../styles/landing.css'

const organizationManagerActions = [
  {
    number: '01',
    eyebrow: 'TEACHER ACCOUNTS',
    title: 'Manage teachers',
    description: 'Create, view, update, and remove teacher accounts in this organization.',
  },
  {
    number: '02',
    eyebrow: 'STUDENT ACCOUNTS',
    title: 'Manage students',
    description: 'Create, view, update, and remove student accounts in this organization.',
  },
]

function OrganizationManagerDashboardPage({ profile, onLogout }) {
  return (
    <div className="page-shell dashboard-shell">
      <header className="dashboard-header">
        <Brand />
        <div className="dashboard-header-actions">
          <span className="dashboard-role-label">Organization manager space</span>
          <AccountMenu profile={profile} onLogout={onLogout} />
        </div>
      </header>

      <main id="top" className="dashboard-main">
        <section className="dashboard-welcome" aria-labelledby="organization-manager-title">
          <div>
            <p className="eyebrow">
              <span className="eyebrow-dot" aria-hidden="true" />
              Account management
            </p>
            <h1 id="organization-manager-title">Welcome back, {profile.name}.</h1>
            <p>Manage teacher and student accounts within your organization.</p>
          </div>
          <span className="dashboard-welcome-mark" aria-hidden="true">IQ-A</span>
        </section>

        <section className="dashboard-grid" aria-label="Organization manager tools">
          {organizationManagerActions.map((action) => (
            <article className="dashboard-card" key={action.number}>
              <div className="dashboard-card-topline">
                <span className="dashboard-card-number">{action.number}</span>
                <span className="dashboard-placeholder-tag">Coming soon</span>
              </div>
              <p className="dashboard-card-eyebrow">{action.eyebrow}</p>
              <h2>{action.title}</h2>
              <p>{action.description}</p>
            </article>
          ))}
        </section>
      </main>

      <SiteFooter />
    </div>
  )
}

export default OrganizationManagerDashboardPage
