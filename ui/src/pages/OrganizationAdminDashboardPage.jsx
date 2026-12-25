import { useState } from 'react'
import AccountMenu from '../components/AccountMenu'
import Brand from '../components/Brand'
import OrganizationAccountManagementPanel from '../components/OrganizationAccountManagementPanel'
import OrganizationGroupsPanel from '../components/OrganizationGroupsPanel'
import OrganizationSettingsPanel from '../components/OrganizationSettingsPanel'
import SiteFooter from '../components/SiteFooter'
import '../styles/dashboard.css'
import '../styles/landing.css'
import '../styles/quiz-management.css'
import '../styles/signup.css'

const organizationAdminActions = [
  {
    number: '01',
    eyebrow: 'ORGANIZATION',
    title: 'Manage organization',
    description: 'View organization details and update its name.',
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

function OrganizationAdminDashboardPage({ profile, token, onLogout }) {
  const [accountRole, setAccountRole] = useState('')
  const [showOrganizationSettings, setShowOrganizationSettings] = useState(false)
  const [showGroups, setShowGroups] = useState(false)
  const accountRoleByAction = {
    '02': 'org_manager',
    '03': 'teacher',
    '04': 'student',
  }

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
                <span className="dashboard-placeholder-tag">
                  {action.number === '01' ? 'Organization settings' : 'Account management'}
                </span>
              </div>
              <p className="dashboard-card-eyebrow">{action.eyebrow}</p>
              <h2>{action.title}</h2>
              <p>{action.description}</p>
              {accountRoleByAction[action.number] ? (
                <button
                  className="button button-primary"
                  type="button"
                  onClick={() => {
                    setShowOrganizationSettings(false)
                    setShowGroups(false)
                    setAccountRole((current) =>
                      current === accountRoleByAction[action.number]
                        ? ''
                        : accountRoleByAction[action.number],
                    )
                  }}
                >
                  {accountRole === accountRoleByAction[action.number]
                    ? 'Close'
                    : `Manage ${roleLabel(accountRoleByAction[action.number])}s`}
                </button>
              ) : (
                <button
                  className="button button-primary"
                  type="button"
                  onClick={() => {
                    setAccountRole('')
                    setShowOrganizationSettings((current) => !current)
                    setShowGroups(false)
                  }}
                >
                  {showOrganizationSettings ? 'Close' : 'Manage organization'}
                </button>
              )}
            </article>
          ))}
          <article className="dashboard-card">
            <div className="dashboard-card-topline">
              <span className="dashboard-card-number">05</span>
              <span className="dashboard-placeholder-tag">Student groups</span>
            </div>
            <p className="dashboard-card-eyebrow">STUDENT GROUPS</p>
            <h2>Manage student groups</h2>
            <p>Create, rename, delete groups, and manage their student membership.</p>
            <button
              className="button button-primary"
              type="button"
              onClick={() => {
                setAccountRole('')
                setShowOrganizationSettings(false)
                setShowGroups((current) => !current)
              }}
            >
              {showGroups ? 'Close groups' : 'Manage groups'}
            </button>
          </article>
        </section>
        {showOrganizationSettings ? (
          <OrganizationSettingsPanel token={token} />
        ) : null}
        {showGroups ? <OrganizationGroupsPanel profile={profile} token={token} /> : null}
        {accountRole ? (
          <OrganizationAccountManagementPanel
            key={accountRole}
            role={accountRole}
            token={token}
            emailDomain={profile.emailDomain}
          />
        ) : null}
      </main>

      <SiteFooter />
    </div>
  )
}

function roleLabel(role) {
  return role === 'org_manager' ? 'organization manager' : role
}

export default OrganizationAdminDashboardPage
