import { useEffect, useRef, useState } from 'react'
import { logoutUser, restoreUser } from './api/identityApi'
import LoadingSpinner from './components/LoadingSpinner'
import LandingPage from './pages/LandingPage'
import SignupOptionsPage from './pages/SignupOptionsPage'
import StudentDashboardPage from './pages/StudentDashboardPage'
import StudentLoginPage from './pages/StudentLoginPage'
import StudentSignupPage from './pages/StudentSignupPage'
import TeacherAddQuestionPage from './pages/TeacherAddQuestionPage'
import TeacherQuestionsPage from './pages/TeacherQuestionsPage'
import TeacherDashboardPage from './pages/TeacherDashboardPage'
import TeacherManageQuizPage from './pages/TeacherManageQuizPage'
import TeacherQuizDetailsPage from './pages/TeacherQuizDetailsPage'
import TeacherQuizQuestionsPage from './pages/TeacherQuizQuestionsPage'

const REFRESH_TOKEN_STORAGE_KEY = 'iq-a-refresh-token'

function readStoredSession() {
  try {
    return {
      refreshToken: window.sessionStorage.getItem(REFRESH_TOKEN_STORAGE_KEY),
      notice: '',
    }
  } catch {
    return {
      refreshToken: null,
      notice: 'This browser could not access session storage. Please sign in again.',
    }
  }
}

function App() {
  const [storedSession] = useState(readStoredSession)
  const [page, setPage] = useState(storedSession.notice ? 'student-login' : 'landing')
  const [user, setUser] = useState(null)
  const [quizDraft, setQuizDraft] = useState(null)
  const [isRestoringSession, setIsRestoringSession] = useState(
    Boolean(storedSession.refreshToken),
  )
  const [restoreNotice, setRestoreNotice] = useState(storedSession.notice)
  const restorePromise = useRef(null)

  useEffect(() => {
    if (!storedSession.refreshToken || restorePromise.current) {
      return
    }

    restorePromise.current = restoreUser(storedSession.refreshToken, (rotatedRefreshToken) => {
      window.sessionStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, rotatedRefreshToken)
    })
      .then((restoredUser) => {
        setUser(restoredUser)
        setPage('dashboard')
      })
      .catch(() => {
        window.sessionStorage.removeItem(REFRESH_TOKEN_STORAGE_KEY)
        setRestoreNotice('Your session could not be restored. Please sign in again.')
        setPage('student-login')
      })
      .finally(() => setIsRestoringSession(false))
  }, [storedSession.refreshToken])

  const handleLogout = async () => {
    if (!user) {
      return
    }
    await logoutUser(user.session.refreshToken)
    window.sessionStorage.removeItem(REFRESH_TOKEN_STORAGE_KEY)
    setUser(null)
    setQuizDraft(null)
    setPage('landing')
  }

  const handleAuthenticated = async (authenticatedUser) => {
    try {
      window.sessionStorage.setItem(
        REFRESH_TOKEN_STORAGE_KEY,
        authenticatedUser.session.refreshToken,
      )
    } catch {
      try {
        await logoutUser(authenticatedUser.session.refreshToken)
      } catch {
        throw new Error(
          'This browser could not save the session, and the sign-in session could not be revoked.',
        )
      }
      throw new Error('This browser could not save the session. Please enable session storage.')
    }

    setRestoreNotice('')
    setUser(authenticatedUser)
    setPage('dashboard')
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
    if (user.profile.role === 'teacher') {
      return (
        <TeacherDashboardPage
          profile={user.profile}
          onLogout={handleLogout}
          onAddQuestion={() => setPage('teacher-add-question')}
          onBrowseQuestions={() => setPage('teacher-questions')}
          onCreateQuiz={() => setPage('teacher-quiz-details')}
          onManageQuizzes={() => setPage('teacher-manage-quizzes')}
          onTrackProgress={() => setPage('teacher-progress')}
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
        onDashboard={() => setPage('dashboard')}
      />
    )
  }
  if (page === 'teacher-questions' && user?.profile.role === 'teacher') {
    return (
      <TeacherQuestionsPage
        profile={user.profile}
        token={user.session.token}
        onLogout={handleLogout}
        onDashboard={() => setPage('dashboard')}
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
        onDashboard={() => setPage('dashboard')}
        onNext={(draft) => {
          setQuizDraft(draft)
          setPage('teacher-quiz-questions')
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
          setQuizDraft(null)
          setPage('dashboard')
        }}
        onBackToDetails={() => setPage('teacher-quiz-details')}
        onSelectionChange={(selectedQuestionIds) =>
          setQuizDraft((currentDraft) => ({ ...currentDraft, selectedQuestionIds }))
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
        onDashboard={() => setPage('dashboard')}
      />
    )
  }
  if (page === 'teacher-progress' && user?.profile.role === 'teacher') {
    return (
      <TeacherManageQuizPage
        profile={user.profile}
        token={user.session.token}
        onLogout={handleLogout}
        onDashboard={() => setPage('dashboard')}
        initialProgressMode
      />
    )
  }
  if (page === 'student-login') {
    return (
      <StudentLoginPage
        onAuthenticated={handleAuthenticated}
        restoreNotice={restoreNotice}
        onHome={() => setPage('landing')}
        onSignup={() => setPage('signup-options')}
      />
    )
  }
  if (page === 'signup-options') {
    return (
      <SignupOptionsPage
        onHome={() => setPage('landing')}
        onStudentSignup={() => setPage('student-signup')}
      />
    )
  }
  if (page === 'student-signup') {
    return (
      <StudentSignupPage
        onBack={() => setPage('signup-options')}
        onHome={() => setPage('landing')}
        onLogin={() => setPage('student-login')}
        onAuthenticated={handleAuthenticated}
      />
    )
  }
  return (
    <LandingPage
      onLogin={() => setPage('student-login')}
      onSignup={() => setPage('signup-options')}
    />
  )
}
export default App
