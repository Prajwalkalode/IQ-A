import { useEffect, useState } from 'react'
import {
  getOrganizationSettings,
  updateOrganizationSettings,
} from '../api/identityApi'
import { getUserFacingMessage } from '../api/userFacingErrors'

function OrganizationSettingsPanel({ token }) {
  const [organization, setOrganization] = useState(null)
  const [name, setName] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [successMessage, setSuccessMessage] = useState('')

  useEffect(() => {
    let active = true
    getOrganizationSettings(token)
      .then((loadedOrganization) => {
        if (active) {
          setOrganization(loadedOrganization)
          setName(loadedOrganization.name)
        }
      })
      .catch((error) => {
        if (active) {
          setErrorMessage(
            getUserFacingMessage(error, "We couldn't load organization settings."),
          )
        }
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })
    return () => {
      active = false
    }
  }, [token])

  const saveOrganizationName = async (event) => {
    event.preventDefault()
    setErrorMessage('')
    setSuccessMessage('')
    setIsSaving(true)
    try {
      const updatedOrganization = await updateOrganizationSettings(token, { name })
      setOrganization(updatedOrganization)
      setName(updatedOrganization.name)
      setSuccessMessage('Organization name updated.')
    } catch (error) {
      setErrorMessage(
        getUserFacingMessage(error, "We couldn't update the organization name."),
      )
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <section
      className="quiz-management-panel product-admin-panel"
      aria-labelledby="organization-settings-title"
    >
      <div className="organization-account-management-heading">
        <div>
          <p className="eyebrow">ORGANIZATION SETTINGS</p>
          <h2 id="organization-settings-title">Organization profile</h2>
        </div>
      </div>

      {errorMessage ? <p className="question-error" role="alert">{errorMessage}</p> : null}
      {successMessage ? (
        <p className="question-feedback question-feedback-success" role="status">
          {successMessage}
        </p>
      ) : null}

      {isLoading ? (
        <p className="existing-questions-loading" role="status">Loading organization settings…</p>
      ) : organization ? (
        <>
          <form className="signup-form organization-account-edit-form" onSubmit={saveOrganizationName}>
            <label className="form-field">
              <span>Organization name</span>
              <input
                autoComplete="organization"
                maxLength={100}
                value={name}
                onChange={(event) => setName(event.target.value)}
                required
              />
            </label>
            <button className="button button-primary" type="submit" disabled={isSaving}>
              {isSaving ? 'Saving…' : 'Save organization name'}
            </button>
          </form>

          <div className="student-table-wrap">
            <table className="student-table">
              <tbody>
                <tr>
                  <th scope="row">Organization ID</th>
                  <td>{organization.organizationId}</td>
                </tr>
                <tr>
                  <th scope="row">Email domain</th>
                  <td>{organization.emailDomain ? `@${organization.emailDomain}` : 'Not set'}</td>
                </tr>
                <tr>
                  <th scope="row">Status</th>
                  <td>{organization.status}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="existing-questions-empty">
            The email domain and organization status are managed by the product admin.
          </p>
        </>
      ) : null}
    </section>
  )
}

export default OrganizationSettingsPanel
