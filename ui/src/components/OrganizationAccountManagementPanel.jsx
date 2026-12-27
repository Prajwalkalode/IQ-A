import { useEffect, useState } from 'react'
import {
  deleteOrganizationAccount,
  listOrganizationAccounts,
  updateOrganizationAccount,
} from '../api/identityApi'
import { getUserFacingMessage } from '../api/userFacingErrors'
import OrganizationAccountProvisioningPanel from './OrganizationAccountProvisioningPanel'
import PasswordInput from './PasswordInput'

const roleLabels = {
  org_manager: 'organization manager',
  teacher: 'teacher',
  student: 'student',
}

function OrganizationAccountManagementPanel({ role, token, emailDomain }) {
  const [accounts, setAccounts] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [showCreateForm, setShowCreateForm] = useState(false)
  const [editingAccount, setEditingAccount] = useState(null)
  const [errorMessage, setErrorMessage] = useState('')
  const [successMessage, setSuccessMessage] = useState('')

  const loadAccounts = async () => {
    setErrorMessage('')
    setIsLoading(true)
    try {
      setAccounts(await listOrganizationAccounts(token, role))
    } catch (error) {
      setErrorMessage(getUserFacingMessage(error, "We couldn't load organization accounts."))
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    listOrganizationAccounts(token, role)
      .then((loaded) => {
        if (active) setAccounts(loaded)
      })
      .catch((error) => {
        if (active) {
          setErrorMessage(getUserFacingMessage(error, "We couldn't load organization accounts."))
        }
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })
    return () => {
      active = false
    }
  }, [role, token])

  const beginEdit = (account) => {
    setEditingAccount({
      ...account,
      password: '',
    })
    setErrorMessage('')
    setSuccessMessage('')
  }

  const saveAccount = async (event) => {
    event.preventDefault()
    if (!editingAccount) return
    setIsSaving(true)
    setErrorMessage('')
    setSuccessMessage('')
    const updates = { name: editingAccount.name }
    if (editingAccount.password) updates.password = editingAccount.password
    if (role === 'teacher' && editingAccount.gender) {
      updates.gender = editingAccount.gender
    }
    try {
      const updated = await updateOrganizationAccount(
        token,
        role,
        editingAccount.email,
        updates,
      )
      setAccounts((current) =>
        current.map((account) => account.email === updated.email ? updated : account),
      )
      setEditingAccount(null)
      setSuccessMessage(`${roleLabels[role]} account updated.`)
    } catch (error) {
      setErrorMessage(getUserFacingMessage(error, "We couldn't update this account."))
    } finally {
      setIsSaving(false)
    }
  }

  const removeAccount = async (account) => {
    if (!window.confirm(`Delete ${account.name} (${account.email})?`)) return
    setIsSaving(true)
    setErrorMessage('')
    setSuccessMessage('')
    try {
      await deleteOrganizationAccount(token, role, account.email)
      setAccounts((current) => current.filter((item) => item.email !== account.email))
      if (editingAccount?.email === account.email) setEditingAccount(null)
      setSuccessMessage(`${roleLabels[role]} account deleted.`)
    } catch (error) {
      setErrorMessage(getUserFacingMessage(error, "We couldn't delete this account."))
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <section
      className="quiz-management-panel product-admin-panel organization-account-management"
      aria-label={`Manage ${roleLabels[role]} accounts`}
    >
      <div className="organization-account-management-heading">
        <div>
          <p className="eyebrow">ORGANIZATION ACCOUNTS</p>
          <h2>Manage {roleLabels[role]}s</h2>
        </div>
        <div className="quiz-management-actions">
          <button
            className="button button-secondary"
            type="button"
            onClick={() => setShowCreateForm((current) => !current)}
          >
            {showCreateForm ? 'Close create form' : `Create ${roleLabels[role]}`}
          </button>
          <button
            className="button button-secondary"
            type="button"
            onClick={loadAccounts}
            disabled={isLoading || isSaving}
          >
            Refresh
          </button>
        </div>
      </div>

      {errorMessage ? <p className="question-error" role="alert">{errorMessage}</p> : null}
      {successMessage ? (
        <p className="question-feedback question-feedback-success" role="status">
          {successMessage}
        </p>
      ) : null}

      {showCreateForm ? (
        <OrganizationAccountProvisioningPanel
          role={role}
          token={token}
          emailDomain={emailDomain}
          onCreated={loadAccounts}
        />
      ) : null}

      {editingAccount ? (
        <form className="signup-form organization-account-edit-form" onSubmit={saveAccount}>
          <h3>Edit {roleLabels[role]} account</h3>
          <label className="form-field">
            <span>Email address</span>
            <input value={editingAccount.email} readOnly />
          </label>
          <label className="form-field">
            <span>Name</span>
            <input
              value={editingAccount.name}
              onChange={(event) =>
                setEditingAccount((current) => ({ ...current, name: event.target.value }))
              }
              required
            />
          </label>
          {role === 'teacher' ? (
            <label className="form-field">
              <span>Gender</span>
              <select
                value={editingAccount.gender || ''}
                required
                onChange={(event) =>
                  setEditingAccount((current) => ({ ...current, gender: event.target.value }))
                }
              >
                <option value="" disabled>Select gender</option>
                <option value="male">Male</option>
                <option value="female">Female</option>
                <option value="other">Other</option>
                <option value="prefer_not_to_say">Prefer not to say</option>
              </select>
            </label>
          ) : null}
          <label className="form-field">
            <span>New password (leave blank to keep current)</span>
            <PasswordInput
            aria-label="New password (leave blank to keep current)"
              autoComplete="new-password"
              minLength={8}
              maxLength={128}
              value={editingAccount.password}
              onChange={(event) =>
                setEditingAccount((current) => ({ ...current, password: event.target.value }))
              }
            />
          </label>
          <div className="quiz-management-actions">
            <button className="button button-primary" type="submit" disabled={isSaving}>
              {isSaving ? 'Saving…' : 'Save changes'}
            </button>
            <button
              className="button button-secondary"
              type="button"
              onClick={() => setEditingAccount(null)}
              disabled={isSaving}
            >
              Cancel
            </button>
          </div>
        </form>
      ) : null}

      {isLoading ? (
        <p className="existing-questions-loading" role="status">Loading accounts…</p>
      ) : accounts.length ? (
        <div className="student-table-wrap">
          <table className="student-table">
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Email</th>
                {role === 'teacher' ? <th scope="col">Gender</th> : null}
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {accounts.map((account) => (
                <tr key={account.email}>
                  <th scope="row">{account.name}</th>
                  <td>{account.email}</td>
                  {role === 'teacher' ? <td>{account.gender || 'Not specified'}</td> : null}
                  <td>
                    <div className="quiz-management-actions">
                      <button
                        className="button button-secondary"
                        type="button"
                        onClick={() => beginEdit(account)}
                        disabled={isSaving}
                      >
                        Edit
                      </button>
                      <button
                        className="button button-secondary"
                        type="button"
                        onClick={() => removeAccount(account)}
                        disabled={isSaving}
                      >
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="existing-questions-empty">No {roleLabels[role]} accounts found.</p>
      )}
    </section>
  )
}

export default OrganizationAccountManagementPanel
