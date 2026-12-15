import AccountMenu from '../components/AccountMenu'
import Brand from '../components/Brand'
import SiteFooter from '../components/SiteFooter'
import '../styles/dashboard.css'
import '../styles/landing.css'

const organizationAdminActions = [
  {
    number: '01',
    eyebrow: 'ORGANIZATION',
    title: 'Manage organization',
    description: 'View organization details and manage organization-wide settings.',
  },
  {
    number: '02',
    eyebrow: 'ORGANIZATION MANAGERS',
    title: 'Manage organization managers',
    description: 'Create, view, update, and remove org_manager accounts.',
  },
  {
    number: '03',
    eyebrow: 'TEACHER ACCOUNTS',
    title: 'Manage teachers',
    description: 'Create, view, update, and remove teacher accounts in this organization.',
  },
  {
    number: '04',
    eyebrow: 'STUDENT ACCOUNTS',
    title: 'Manage students',
    description: 'Create, view, update, and remove student accounts in this organization.',
  },
]

function OrganizationAdminDashboardPage({ profile, onLogout }) {
  return (
    <div className="page-shell dashboard-shell">
      <header className="dashboard-header">
        <Brand />
        <div className="dashboard-header-actions">
          <span className="dashboard-role-label">Organization admin space</span>
          <AccountMenu profile={profile} onLogout={onLogout} />
        </div>
      </header>

      <main id="top" className="dashboard-main">
        <section className="dashboard-welcome" aria-labelledby="organization-admin-title">
          <div>
            <p className="eyebrow">
              <span className="eyebrow-dot" aria-hidden="true" />
              Organization administration
            </p>
            <h1 id="organization-admin-title">Welcome back, {profile.name}.</h1>
            <p>Manage every account and setting within your organization.</p>
          </div>
          <span className="dashboard-welcome-mark" aria-hidden="true">IQ-A</span>
        </section>

        <section className="dashboard-grid" aria-label="Organization admin tools">
          {organizationAdminActions.map((action) => (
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

export default OrganizationAdminDashboardPage
