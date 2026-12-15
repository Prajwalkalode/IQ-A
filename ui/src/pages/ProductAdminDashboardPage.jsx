import AccountMenu from '../components/AccountMenu'
import Brand from '../components/Brand'
import SiteFooter from '../components/SiteFooter'
import '../styles/dashboard.css'
import '../styles/landing.css'

const productAdminActions = [
  {
    number: '01',
    eyebrow: 'ORGANIZATION SETUP',
    title: 'Create organization',
    description: 'Set up a new organization and its initial organization details.',
  },
  {
    number: '02',
    eyebrow: 'PLATFORM MANAGEMENT',
    title: 'Manage organizations',
    description: 'Review organization status, lifecycle, and organization-level settings.',
  },
  {
    number: '03',
    eyebrow: 'ACCOUNT PROVISIONING',
    title: 'Create organization admin',
    description: 'Create the org_admin account that will manage one organization.',
  },
]

function ProductAdminDashboardPage({ profile, onLogout }) {
  return (
    <div className="page-shell dashboard-shell">
      <header className="dashboard-header">
        <Brand />
        <div className="dashboard-header-actions">
          <span className="dashboard-role-label">Product admin space</span>
          <AccountMenu profile={profile} onLogout={onLogout} />
        </div>
      </header>

      <main id="top" className="dashboard-main">
        <section className="dashboard-welcome" aria-labelledby="product-admin-title">
          <div>
            <p className="eyebrow">
              <span className="eyebrow-dot" aria-hidden="true" />
              Platform administration
            </p>
            <h1 id="product-admin-title">Welcome back, {profile.name}.</h1>
            <p>Create organizations and assign their organization administrators.</p>
          </div>
          <span className="dashboard-welcome-mark" aria-hidden="true">IQ-A</span>
        </section>

        <section className="dashboard-grid" aria-label="Product admin tools">
          {productAdminActions.map((action) => (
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

export default ProductAdminDashboardPage
