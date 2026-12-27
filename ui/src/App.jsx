import { useEffect, useRef } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import {
  authenticateStoredUser,
  logoutStoredSession,
  restoreStoredSession,
} from './store/appThunks'
import { clearQuizDraft, setPage, setQuizDraft, setUser } from './store/appSlice'
import LoadingSpinner from './components/LoadingSpinner'
import LandingPage from './pages/LandingPage'
import SignupOptionsPage from './pages/SignupOptionsPage'
import StudentDashboardPage from './pages/StudentDashboardPage'
import StudentLoginPage from './pages/StudentLoginPage'
import OrganizationSignupPage from './pages/OrganizationSignupPage'
import ForgotPasswordPage from './pages/ForgotPasswordPage'
import FirstLoginPasswordPage from './pages/FirstLoginPasswordPage'
import ProductAdminDashboardPage from './pages/ProductAdminDashboardPage'
import OrganizationAdminDashboardPage from './pages/OrganizationAdminDashboardPage'
import OrganizationManagerDashboardPage from './pages/OrganizationManagerDashboardPage'
import TeacherAddQuestionPage from './pages/TeacherAddQuestionPage'
import TeacherQuestionsPage from './pages/TeacherQuestionsPage'
import TeacherDashboardPage from './pages/TeacherDashboardPage'
import TeacherManageQuizPage from './pages/TeacherManageQuizPage'
import TeacherQuizDetailsPage from './pages/TeacherQuizDetailsPage'
import TeacherQuizQuestionsPage from './pages/TeacherQuizQuestionsPage'
import { getAppPageFromHistoryState, withAppPageHistoryState } from './utils/appHistory'
import { getInitialQuestionSelection } from './utils/quizDetails'

function App() {
  const dispatch = useDispatch()
  const {
    page,
    user,
    quizDraft,
    isRestoringSession,
    refreshToken,
    restoreNotice,
  } = useSelector((state) => state.app)
  const currentPageRef = useRef(page)
  const skipNextPagePushRef = useRef(false)

  useEffect(() => {
    if (!refreshToken) {
      return
    }
    dispatch(restoreStoredSession({ refreshToken }))
  }, [dispatch, refreshToken])

  useEffect(() => {
    const historyPage = getAppPageFromHistoryState(window.history.state)
    if (historyPage && historyPage !== currentPageRef.current) {
      skipNextPagePushRef.current = true
      dispatch(setPage(historyPage))
    } else {
      window.history.replaceState(
        withAppPageHistoryState(window.history.state, currentPageRef.current),
        '',
        window.location.href,
      )
    }

    const handlePopState = (event) => {
      const nextPage = getAppPageFromHistoryState(event.state)
      if (!nextPage || nextPage === currentPageRef.current) {
        return
      }
      skipNextPagePushRef.current = true
      dispatch(setPage(nextPage))
    }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [dispatch])

  useEffect(() => {
    currentPageRef.current = page
    if (skipNextPagePushRef.current) {
      skipNextPagePushRef.current = false
      return
    }
    if (getAppPageFromHistoryState(window.history.state) !== page) {
      window.history.pushState(
        withAppPageHistoryState(window.history.state, page),
        '',
        window.location.href,
      )
    }
  }, [page])

  const handleLogout = async () => {
    if (!user) {
      return
    }
    await dispatch(logoutStoredSession())
  }

  if (user?.profile.mustChangePassword) {
    return (
      <FirstLoginPasswordPage
        token={user.session.token}
        onLogout={handleLogout}
        onPasswordChanged={(token) => {
          dispatch(setUser({
            ...user,
            session: { ...user.session, token },
            profile: { ...user.profile, mustChangePassword: false },
          }))
          dispatch(setPage('dashboard'))
        }}
      />
    )
  }

  const handleAuthenticated = async (authenticatedUser) => {
    await dispatch(authenticateStoredUser(authenticatedUser))
  }

  if (isRestoringSession) {
    return (
      <div className="page-shell">
        <main className="signup-main" aria-live="polite">
          <LoadingSpinner label="Restoring your session…" />
        </main>
      </div>
    )
  }

  if (page === 'dashboard' && user) {
    if (user.profile.role === 'admin') {
      return (
        <ProductAdminDashboardPage
          profile={user.profile}
          token={user.session.token}
          onLogout={handleLogout}
        />
      )
    }
    if (user.profile.role === 'org_admin') {
      return (
        <OrganizationAdminDashboardPage
          profile={user.profile}
          token={user.session.token}
          onLogout={handleLogout}
        />
      )
    }
    if (user.profile.role === 'org_manager') {
      return (
        <OrganizationManagerDashboardPage
          profile={user.profile}
          token={user.session.token}
          onLogout={handleLogout}
        />
      )
    }
    if (user.profile.role === 'teacher') {
      return (
        <TeacherDashboardPage
          profile={user.profile}
          token={user.session.token}
          onLogout={handleLogout}
          onAddQuestion={() => dispatch(setPage('teacher-add-question'))}
          onBrowseQuestions={() => dispatch(setPage('teacher-questions'))}
          onCreateQuiz={() => dispatch(setPage('teacher-quiz-details'))}
          onManageQuizzes={() => dispatch(setPage('teacher-manage-quizzes'))}
          onTrackProgress={() => dispatch(setPage('teacher-progress'))}
        />
      )
    }
    return (
      <StudentDashboardPage
        profile={user.profile}
        token={user.session.token}
        onLogout={handleLogout}
      />
    )
  }
  if (page === 'teacher-add-question' && user?.profile.role === 'teacher') {
    return (
      <TeacherAddQuestionPage
        profile={user.profile}
        token={user.session.token}
        onLogout={handleLogout}
        onDashboard={() => dispatch(setPage('dashboard'))}
      />
    )
  }
  if (page === 'teacher-questions' && user?.profile.role === 'teacher') {
    return (
      <TeacherQuestionsPage
        profile={user.profile}
        token={user.session.token}
        onLogout={handleLogout}
        onDashboard={() => dispatch(setPage('dashboard'))}
      />
    )
  }
  if (page === 'teacher-quiz-details' && user?.profile.role === 'teacher') {
    return (
      <TeacherQuizDetailsPage
        profile={user.profile}
        token={user.session.token}
        initialDraft={quizDraft}
        onLogout={handleLogout}
        onDashboard={() => {
          dispatch(clearQuizDraft())
          dispatch(setPage('dashboard'))
        }}
        onNext={(draft, importedQuestionIds) => {
          const selectedQuestionIds = getInitialQuestionSelection(
            importedQuestionIds,
            draft.questionCount,
            quizDraft?.selectedQuestionIds,
          )
          dispatch(setQuizDraft({
            ...draft,
            importedQuestionIds,
            selectedQuestionIds,
          }))
          dispatch(setPage('teacher-quiz-questions'))
        }}
      />
    )
  }
  if (page === 'teacher-quiz-questions' && user?.profile.role === 'teacher' && quizDraft) {
    return (
      <TeacherQuizQuestionsPage
        profile={user.profile}
        token={user.session.token}
        draft={quizDraft}
        initialSelectedIds={quizDraft.selectedQuestionIds || []}
        onLogout={handleLogout}
        onComplete={() => {
          dispatch(clearQuizDraft())
          dispatch(setPage('dashboard'))
        }}
        onBackToDetails={() => dispatch(setPage('teacher-quiz-details'))}
        onSelectionChange={(selectedQuestionIds) =>
          dispatch(setQuizDraft({ ...quizDraft, selectedQuestionIds }))
        }
      />
    )
  }
  if (page === 'teacher-manage-quizzes' && user?.profile.role === 'teacher') {
    return (
      <TeacherManageQuizPage
        profile={user.profile}
        token={user.session.token}
        onLogout={handleLogout}
        onDashboard={() => dispatch(setPage('dashboard'))}
      />
    )
  }
  if (page === 'teacher-progress' && user?.profile.role === 'teacher') {
    return (
      <TeacherManageQuizPage
        profile={user.profile}
        token={user.session.token}
        onLogout={handleLogout}
        onDashboard={() => dispatch(setPage('dashboard'))}
        initialProgressMode
      />
    )
  }
  if (page === 'student-login') {
    return (
      <StudentLoginPage
        onAuthenticated={handleAuthenticated}
        restoreNotice={restoreNotice}
        onHome={() => dispatch(setPage('landing'))}
        onSignup={() => dispatch(setPage('signup-options'))}
        onForgotPassword={() => dispatch(setPage('forgot-password'))}
      />
    )
  }
  if (page === 'signup-options') {
    return (
      <SignupOptionsPage
        onHome={() => dispatch(setPage('landing'))}
        onOrganizationSignup={() => dispatch(setPage('organization-signup'))}
      />
    )
  }
  if (page === 'organization-signup') {
    return (
      <OrganizationSignupPage
        onBack={() => dispatch(setPage('signup-options'))}
        onHome={() => dispatch(setPage('landing'))}
        onLogin={() => dispatch(setPage('student-login'))}
        onAuthenticated={handleAuthenticated}
      />
    )
  }
  if (page === 'forgot-password') {
    return (
      <ForgotPasswordPage
        onBack={() => dispatch(setPage('landing'))}
        onLogin={() => dispatch(setPage('student-login'))}
      />
    )
  }
  return (
    <LandingPage
      onLogin={() => dispatch(setPage('student-login'))}
      onSignup={() => dispatch(setPage('signup-options'))}
    />
  )
}
export default App
