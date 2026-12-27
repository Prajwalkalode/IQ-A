function PasswordConfirmationFeedback({ status, id = 'password-confirmation-status' }) {
  const message = status === 'match'
    ? 'Passwords match.'
    : status === 'mismatch'
      ? 'Passwords do not match.'
      : ''

  return (
    <p
      id={id}
      className={`password-confirmation-status is-${status}`}
      role={status === 'mismatch' ? 'alert' : 'status'}
      aria-live="polite"
    >
      {message ? (
        <>
          <span className="password-confirmation-icon" aria-hidden="true">
            {status === 'match' ? '✓' : '×'}
          </span>
          {message}
        </>
      ) : null}
    </p>
  )
}

export default PasswordConfirmationFeedback
