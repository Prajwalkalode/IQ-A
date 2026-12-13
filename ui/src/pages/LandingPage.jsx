import HeroSection from '../components/HeroSection'
import SiteFooter from '../components/SiteFooter'
import SiteHeader from '../components/SiteHeader'
import ValueSection from '../components/ValueSection'
import '../styles/landing.css'
function LandingPage({ onLogin, onSignup }) {
  return (
    <div className="page-shell">
      <SiteHeader mode="landing" onLogin={onLogin} onSignup={onSignup} />

      <main id="top">
        <HeroSection onLogin={onLogin} onSignup={onSignup} />
        <ValueSection />
      </main>

      <SiteFooter />
    </div>
  )
}
export default LandingPage
