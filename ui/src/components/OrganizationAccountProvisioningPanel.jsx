import { useEffect, useState } from 'react'
import {
  checkOrganizationAccountEmail,
  createOrganizationAccount,
} from '../api/identityApi'
import { getUserFacingMessage } from '../api/userFacingErrors'
import PasswordInput from './PasswordInput'
import OrganizationEmailField from './OrganizationEmailField'
import {
  composeOrganizationEmail,
  isValidOrganizationEmailLocalPart,
} from '../utils/organizationEmail'

const roleDetails = {
  org_manager: {
    label: 'organization manager',
    success: 'Organization manager created.',
  },
  teacher: {
    label: 'teacher',
    success: 'Teacher account created.',
  },
  student: {
    label: 'student',
    success: 'Student account created.',
  },
}

function OrganizationAccountProvisioningPanel({ role, token, emailDomain, onCreated }) {
  const [name, setName] = useState('')
  const [emailLocalPart, setEmailLocalPart] = useState('')
  const [password, setPassword] = useState('')
  const [gender, setGender] = useState('')
  const [errorMessage, setErrorMessage] = useState('')
  const [successMessage, setSuccessMessage] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const [emailAvailability, setEmailAvailability] = useState({ status: 'idle' })
  const details = roleDetails[role]
  const normalizedEmailLocalPart = emailLocalPart.trim().toLowerCase()
  const emailIsValid = isValidOrganizationEmailLocalPart(emailLocalPart)
  const email = composeOrganizationEmail(emailLocalPart, emailDomain || '')
  const emailAvailabilityStatus = !normalizedEmailLocalPart
    ? 'idle'
    : !emailIsValid
      ? 'invalid'
      : emailAvailability.email !== email
        ? 'checking'
        : emailAvailability.status
  const emailAvailabilityMessage = {
    invalid: 'Enter a valid email username.',
    checking: 'Checking email availability…',
    available: 'Email is available.',
    taken: 'This email is already in use.',
    error: emailAvailability.message || "We couldn't check this email right now.",
  }[emailAvailabilityStatus] || ''

  useEffect(() => {
    if (!normalizedEmailLocalPart || !emailIsValid || !emailDomain) {
      return undefined
    }

    let active = true
    const checkedEmail = composeOrganizationEmail(emailLocalPart, emailDomain)
    const timer = setTimeout(async () => {
      try {
        const available = await checkOrganizationAccountEmail(token, role, checkedEmail)
        if (active) {
          setEmailAvailability({
            email: checkedEmail,
            status: available ? 'available' : 'taken',
          })
        }
      } catch (error) {
        if (active) {
          setEmailAvailability({
            email: checkedEmail,
            status: 'error',
            message: getUserFacingMessage(
              error,
              "We couldn't check this email right now. Please try again.",
            ),
          })
        }
      }
    }, 350)

    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [emailDomain, emailIsValid, emailLocalPart, normalizedEmailLocalPart, role, token])

  const handleSubmit = async (event) => {
    event.preventDefault()
    setErrorMessage('')
    setSuccessMessage('')
    setIsSaving(true)
    try {
      await createOrganizationAccount(token, role, {
        name,
        email: composeOrganizationEmail(emailLocalPart, emailDomain),
        password,
        ...(role === 'teacher' ? { gender } : {}),
      })
      setName('')
      setEmailLocalPart('')
      setPassword('')
      setGender('')
      setSuccessMessage(details.success)
      await onCreated?.()
    } catch (error) {
      setErrorMessage(
        getUserFacingMessage(error, `We couldn't create the ${details.label} account.`),
      )
    } finally {
      setIsSaving(false)
    }
  }

  if (!details) return null

  return (
    <section
      className="quiz-management-panel product-admin-panel"
      aria-label={`Create ${details.label} account`}
    >
      <h3>Create {details.label} account</h3>
      {emailDomain ? (
        <form className="signup-form" onSubmit={handleSubmit}>
          <label className="form-field">
            <span>Name</span>
            <input
              autoComplete="name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
            />
          </label>
          <OrganizationEmailField
            value={emailLocalPart}
            domain={emailDomain}
            onChange={(value) => {
              setEmailLocalPart(value)
              setEmailAvailability({ status: 'idle' })
            }}
            availabilityStatus={emailAvailabilityStatus}
            availabilityMessage={emailAvailabilityMessage}
          />
          {role === 'teacher' ? (
            <label className="form-field">
              <span>Gender</span>
              <select value={gender} onChange={(event) => setGender(event.target.value)} required>
                <option value="">Select gender</option>
                <option value="male">Male</option>
                <option value="female">Female</option>
                <option value="other">Other</option>
                <option value="prefer_not_to_say">Prefer not to say</option>
              </select>
            </label>
          ) : null}
          <label className="form-field">
            <span>Temporary password (change required at first sign-in)</span>
            <PasswordInput
              aria-label="Temporary password (change required at first sign-in)"
              autoComplete="new-password"
              minLength={8}
              maxLength={128}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </label>
          {errorMessage ? <p className="form-error" role="alert">{errorMessage}</p> : null}
          {successMessage ? (
            <p className="question-feedback question-feedback-success" role="status">
              {successMessage}
            </p>
          ) : null}
          <button
            className="button button-primary"
            type="submit"
            disabled={
              isSaving ||
              !emailIsValid ||
              emailAvailabilityStatus === 'checking' ||
              emailAvailabilityStatus === 'taken'
            }
          >
            {isSaving ? 'Creating…' : `Create ${details.label}`}
          </button>
        </form>
      ) : (
        <p className="existing-questions-empty">
          The organization email domain must be configured before accounts can be created.
        </p>
      )}
    </section>
  )
}

export default OrganizationAccountProvisioningPanel
