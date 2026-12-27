import { useState } from 'react'

function PasswordInput(props) {
  const [isVisible, setIsVisible] = useState(false)

  return (
    <div className="password-input-control">
      <input {...props} type={isVisible ? 'text' : 'password'} />
      <button
        className="password-visibility-toggle"
        type="button"
        aria-label={isVisible ? 'Hide password' : 'Show password'}
        aria-pressed={isVisible}
        onClick={() => setIsVisible((visible) => !visible)}
      >
        {isVisible ? 'Hide' : 'Show'}
      </button>
    </div>
  )
}

export default PasswordInput
