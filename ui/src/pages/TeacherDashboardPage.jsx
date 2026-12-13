import AccountMenu from '../components/AccountMenu'
import Brand from '../components/Brand'
import SiteFooter from '../components/SiteFooter'
import { getTeacherGreeting } from '../utils/teacherGreeting'
import '../styles/dashboard.css'
import '../styles/landing.css'

const teacherActions = [
  {
    number: '01',
    eyebrow: 'ASSESSMENT BUILDER',
    title: 'Create a quiz',
    description: 'Set up a quiz and choose questions for your learners.',
    available: true,
    action: 'create',
  },
  {
    number: '02',
    eyebrow: 'QUIZ MANAGEMENT',
    title: 'Manage quizzes',
    description: 'Review your quizzes, update questions, and assign them to students.',
    available: true,
    action: 'manage',
  },
  {
    number: '03',
    eyebrow: 'QUESTION BANK',
    title: 'Add questions',
    description: 'Create and grow a collection of questions for future quizzes.',
    available: true,
    action: 'add',
  },
  {
    number: '04',
    eyebrow: 'YOUR LIBRARY',
    title: 'See existing questions',
    description: 'Browse the questions already available in your library.',
    available: true,
    action: 'browse',
  },
  {
    number: '05',
    eyebrow: 'STUDENT PROGRESS',
    title: 'Track quiz progress',
    description: 'Search quizzes and review submitted student scores.',
    available: true,
    action: 'progress',
  },
]

function TeacherDashboardPage({
  profile,
  onLogout,
  onAddQuestion,
  onBrowseQuestions,
  onCreateQuiz,
  onManageQuizzes,
  onTrackProgress,
}) {
  const actionHandlers = {
    create: onCreateQuiz,
    manage: onManageQuizzes,
    add: onAddQuestion,
    browse: onBrowseQuestions,
    progress: onTrackProgress,
  }
  const actionLabels = {
    create: 'Create a quiz',
    manage: 'Manage quizzes',
    add: 'Open question form',
    browse: 'Browse questions',
    progress: 'Track quiz progress',
  }

  return (
    <div className="page-shell dashboard-shell">
      <header className="dashboard-header">
        <Brand />
        <div className="dashboard-header-actions">
          <span className="dashboard-role-label">Teacher space</span>
          <AccountMenu profile={profile} onLogout={onLogout} />
        </div>
      </header>

      <main id="top" className="dashboard-main">
        <section className="dashboard-welcome" aria-labelledby="dashboard-title">
          <div>
            <p className="eyebrow">
              <span className="eyebrow-dot" aria-hidden="true" />
              Your teaching space
            </p>
            <h1 id="dashboard-title">{getTeacherGreeting(profile)}</h1>
            <p>Create quizzes and manage questions for your learners.</p>
          </div>
          <span className="dashboard-welcome-mark" aria-hidden="true">
            IQ-A
          </span>
        </section>

        <section className="dashboard-grid" aria-label="Teacher tools">
          {teacherActions.map((action) => (
            <article className="dashboard-card teacher-dashboard-card" key={action.number}>
              <div className="dashboard-card-topline">
                <span className="dashboard-card-number">{action.number}</span>
                <span className="dashboard-placeholder-tag">
                  {action.available ? 'Available' : 'Coming soon'}
                </span>
              </div>
              <p className="dashboard-card-eyebrow">{action.eyebrow}</p>
              <h2>{action.title}</h2>
              <p>{action.description}</p>
              {action.available ? (
                <button
                  className="button button-primary teacher-action-button"
                  type="button"
                  onClick={actionHandlers[action.action]}
                >
                  {actionLabels[action.action]}
                </button>
              ) : null}
            </article>
          ))}
        </section>

        <p className="dashboard-note">Quiz setup stays in draft until question selection is complete.</p>
      </main>

      <SiteFooter />
    </div>
  )
}

export default TeacherDashboardPage
