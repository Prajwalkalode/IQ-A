import { useState } from 'react'
import { logoutStudent } from './api/identityApi'
import LandingPage from './pages/LandingPage'
import SignupOptionsPage from './pages/SignupOptionsPage'
import StudentDashboardPage from './pages/StudentDashboardPage'
import StudentLoginPage from './pages/StudentLoginPage'
import StudentSignupPage from './pages/StudentSignupPage'
function App() {
  const [page, setPage] = useState('landing')
  const [student, setStudent] = useState(null)
  const handleLogout = async () => {
    if (!student) {
      return
    }
    await logoutStudent(student.session.refreshToken)
    setStudent(null)
    setPage('landing')
  }
  if (page === 'student-dashboard' && student) {
    return <StudentDashboardPage profile={student.profile} onLogout={handleLogout} />
  }
  if (page === 'student-login') {
    return (
      <StudentLoginPage
        onAuthenticated={(authenticatedStudent) => {
          setStudent(authenticatedStudent)
          setPage('student-dashboard')
        }}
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
