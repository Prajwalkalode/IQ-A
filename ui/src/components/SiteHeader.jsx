import ArrowIcon from './ArrowIcon'
import Brand from './Brand'
function SiteHeader(props) {
  return (
    <header className="site-header">
      <Brand onClick={props.mode === 'flow' ? props.onHome : undefined} />

      {props.mode === 'landing' ? (
        <div className="header-actions" aria-label="Account access">
          <button className="button button-quiet" type="button" onClick={props.onLogin}>
            Log in
          </button>
          <button
            className="button button-small button-primary"
            type="button"
            onClick={props.onSignup}
          >
            Sign up
            <ArrowIcon />
          </button>
        </div>
      ) : props.mode === 'locked' ? null : (
        <button className="button button-quiet" type="button" onClick={props.onHome}>
          Back to home
        </button>
      )}
    </header>
  )
}
export default SiteHeader
