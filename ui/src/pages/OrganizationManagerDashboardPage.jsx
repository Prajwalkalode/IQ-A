import { useState } from 'react'
import AccountMenu from '../components/AccountMenu'
import Brand from '../components/Brand'
import OrganizationAccountManagementPanel from '../components/OrganizationAccountManagementPanel'
import OrganizationGroupsPanel from '../components/OrganizationGroupsPanel'
import SiteFooter from '../components/SiteFooter'
import '../styles/dashboard.css'
import '../styles/landing.css'
import '../styles/quiz-management.css'
import '../styles/signup.css'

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

function OrganizationManagerDashboardPage({ profile, token, onLogout }) {
  const [accountRole, setAccountRole] = useState('')
  const [showGroups, setShowGroups] = useState(false)
  const accountRoleByAction = {
    '01': 'teacher',
    '02': 'student',
  }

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
                <span className="dashboard-placeholder-tag">Account management</span>
              </div>
              <p className="dashboard-card-eyebrow">{action.eyebrow}</p>
              <h2>{action.title}</h2>
              <p>{action.description}</p>
              <button
                className="button button-primary"
                type="button"
                onClick={() => {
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
                  : `Manage ${accountRoleByAction[action.number]}s`}
              </button>
            </article>
          ))}
          <article className="dashboard-card">
            <div className="dashboard-card-topline">
              <span className="dashboard-card-number">03</span>
              <span className="dashboard-placeholder-tag">Student groups</span>
            </div>
            <p className="dashboard-card-eyebrow">STUDENT GROUPS</p>
            <h2>Manage student groups</h2>
            <p>Create groups and add or remove students for future quiz assignments.</p>
            <button
              className="button button-primary"
              type="button"
              onClick={() => {
                setAccountRole('')
                setShowGroups((current) => !current)
              }}
            >
              {showGroups ? 'Close groups' : 'Manage groups'}
            </button>
          </article>
        </section>
        {showGroups ? <OrganizationGroupsPanel profile={profile} token={token} /> : null}
        {accountRole ? (
          <OrganizationAccountManagementPanel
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

export default OrganizationManagerDashboardPage
