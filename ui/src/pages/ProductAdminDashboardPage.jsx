import { useEffect, useState } from 'react'
import {
  createOrganization,
  createOrganizationAdmin,
  deleteOrganization,
  deleteOrganizationAdmin,
  listOrganizationAdmins,
  listOrganizations,
  updateOrganization,
  updateOrganizationAdmin,
} from '../api/identityApi'
import { getUserFacingMessage } from '../api/userFacingErrors'
import AccountMenu from '../components/AccountMenu'
import Brand from '../components/Brand'
import LoadingSpinner from '../components/LoadingSpinner'
import OrganizationEmailField from '../components/OrganizationEmailField'
import PasswordInput from '../components/PasswordInput'
import SiteFooter from '../components/SiteFooter'
import {
  filterOrganizations,
  getOrganizationPage,
  getOrganizationPageCount,
} from '../utils/organizations'
import { composeOrganizationEmail } from '../utils/organizationEmail'
import '../styles/dashboard.css'
import '../styles/landing.css'
import '../styles/question-builder.css'
import '../styles/quiz-management.css'
import '../styles/signup.css'

const ORGANIZATION_PAGE_SIZE = 5

function ProductAdminDashboardPage({ profile, token, onLogout }) {
  const [organizations, setOrganizations] = useState([])
  const [selectedOrganizationId, setSelectedOrganizationId] = useState('')
  const [organizationSearch, setOrganizationSearch] = useState('')
  const [organizationPage, setOrganizationPage] = useState(0)
  const [orgAdminOrganizationSearch, setOrgAdminOrganizationSearch] = useState('')
  const [orgAdmins, setOrgAdmins] = useState([])
  const [activePanel, setActivePanel] = useState('')
  const [isLoadingOrganizations, setIsLoadingOrganizations] = useState(true)
  const [isLoadingOrgAdmins, setIsLoadingOrgAdmins] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [successMessage, setSuccessMessage] = useState('')
  const [organizationForm, setOrganizationForm] = useState({
    organizationId: '',
    name: '',
    emailDomain: '',
    status: 'active',
  })
  const [editOrganization, setEditOrganization] = useState(null)
  const [orgAdminForm, setOrgAdminForm] = useState({
    name: '',
    emailLocalPart: '',
    password: '',
  })
  const [editOrgAdmin, setEditOrgAdmin] = useState(null)

  useEffect(() => {
    let active = true
    listOrganizations(token)
      .then((loaded) => {
        if (!active) return
        setOrganizations(loaded)
      })
      .catch((error) => {
        if (active) {
          setErrorMessage(getUserFacingMessage(error, "We couldn't load organizations right now."))
        }
      })
      .finally(() => {
        if (active) setIsLoadingOrganizations(false)
      })
    return () => {
      active = false
    }
  }, [token])

  const filteredOrganizations = filterOrganizations(organizations, organizationSearch)
  const organizationPageCount = getOrganizationPageCount(
    filteredOrganizations,
    ORGANIZATION_PAGE_SIZE,
  )
  const currentOrganizationPage = Math.min(
    organizationPage,
    Math.max(organizationPageCount - 1, 0),
  )
  const pageOrganizations = getOrganizationPage(
    filteredOrganizations,
    currentOrganizationPage,
    ORGANIZATION_PAGE_SIZE,
  )
  const organizationPickerMatches = filterOrganizations(
    organizations,
    orgAdminOrganizationSearch,
  )
  const visibleOrganizationPickerMatches = getOrganizationPage(
    organizationPickerMatches,
    0,
    ORGANIZATION_PAGE_SIZE,
  )
  const selectedOrganization = organizations.find(
    (organization) => organization.organizationId === selectedOrganizationId,
  )

  useEffect(() => {
    if (activePanel !== 'orgAdmins' || !selectedOrganizationId) {
      return undefined
    }
    let active = true
    listOrganizationAdmins(token, selectedOrganizationId)
      .then((loaded) => {
        if (active) setOrgAdmins(loaded)
      })
      .catch((error) => {
        if (active) {
          setOrgAdmins([])
          setErrorMessage(getUserFacingMessage(error, "We couldn't load organization admins."))
        }
      })
      .finally(() => {
        if (active) setIsLoadingOrgAdmins(false)
      })
    return () => {
      active = false
    }
  }, [activePanel, selectedOrganizationId, token])

  const openPanel = (panel) => {
    setActivePanel((current) => (current === panel ? '' : panel))
    if (panel === 'orgAdmins' && selectedOrganizationId) {
      setIsLoadingOrgAdmins(true)
    }
    setErrorMessage('')
    setSuccessMessage('')
  }

  const createOrganizationRecord = async (event) => {
    event.preventDefault()
    setIsSaving(true)
    setErrorMessage('')
    setSuccessMessage('')
    try {
      const created = await createOrganization(token, organizationForm)
      setOrganizations((current) => [created, ...current])
      setSelectedOrganizationId(created.organizationId)
      setOrgAdminOrganizationSearch(`${created.name} (${created.organizationId})`)
      setOrganizationForm({
        organizationId: '',
        name: '',
        emailDomain: '',
        status: 'active',
      })
      setSuccessMessage(`Created ${created.name}.`)
    } catch (error) {
      setErrorMessage(getUserFacingMessage(error, "We couldn't create the organization."))
    } finally {
      setIsSaving(false)
    }
  }

  const saveOrganizationEdit = async (event) => {
    event.preventDefault()
    if (!editOrganization) return
    setIsSaving(true)
    setErrorMessage('')
    setSuccessMessage('')
    try {
      const updated = await updateOrganization(
        token,
        editOrganization.organizationId,
        {
          name: editOrganization.name,
          status: editOrganization.status,
          ...(!editOrganization.emailDomain
            ? { emailDomain: editOrganization.emailDomainInput }
            : {}),
        },
      )
      setOrganizations((current) =>
        current.map((organization) =>
          organization.organizationId === updated.organizationId ? updated : organization,
        ),
      )
      if (selectedOrganizationId === updated.organizationId) {
        setOrgAdminOrganizationSearch(`${updated.name} (${updated.organizationId})`)
      }
      setEditOrganization(null)
      setSuccessMessage(`Updated ${updated.name}.`)
    } catch (error) {
      setErrorMessage(getUserFacingMessage(error, "We couldn't update the organization."))
    } finally {
      setIsSaving(false)
    }
  }

  const removeOrganization = async (organization) => {
    setIsSaving(true)
    setErrorMessage('')
    setSuccessMessage('')
    try {
      await deleteOrganization(token, organization.organizationId)
      setOrganizations((current) =>
        current.filter((item) => item.organizationId !== organization.organizationId),
      )
      if (selectedOrganizationId === organization.organizationId) {
        setSelectedOrganizationId('')
        setOrgAdminOrganizationSearch('')
        setOrgAdmins([])
      }
      setSuccessMessage(`Deleted ${organization.name}.`)
    } catch (error) {
      setErrorMessage(getUserFacingMessage(error, "We couldn't delete the organization."))
    } finally {
      setIsSaving(false)
    }
  }

  const loadOrgAdmins = async (organizationId = selectedOrganizationId) => {
    if (!organizationId) return
    setIsLoadingOrgAdmins(true)
    setErrorMessage('')
    try {
      setOrgAdmins(await listOrganizationAdmins(token, organizationId))
    } catch (error) {
      setOrgAdmins([])
      setErrorMessage(getUserFacingMessage(error, "We couldn't load organization admins."))
    } finally {
      setIsLoadingOrgAdmins(false)
    }
  }

  const createOrgAdmin = async (event) => {
    event.preventDefault()
    if (!selectedOrganizationId) return
    const organization = organizations.find(
      (item) => item.organizationId === selectedOrganizationId,
    )
    if (!organization?.emailDomain) {
      setErrorMessage('Set an email domain for this organization before creating accounts.')
      return
    }
    setIsSaving(true)
    setErrorMessage('')
    setSuccessMessage('')
    try {
      await createOrganizationAdmin(token, {
        name: orgAdminForm.name,
        email: composeOrganizationEmail(
          orgAdminForm.emailLocalPart,
          organization.emailDomain,
        ),
        password: orgAdminForm.password,
        organizationId: selectedOrganizationId,
      })
      setOrgAdminForm({ name: '', emailLocalPart: '', password: '' })
      await loadOrgAdmins(selectedOrganizationId)
      setSuccessMessage('Organization admin created.')
    } catch (error) {
      setErrorMessage(getUserFacingMessage(error, "We couldn't create the organization admin."))
    } finally {
      setIsSaving(false)
    }
  }

  const saveOrgAdminEdit = async (event) => {
    event.preventDefault()
    if (!editOrgAdmin) return
    setIsSaving(true)
    setErrorMessage('')
    setSuccessMessage('')
    try {
      const updates = { name: editOrgAdmin.name }
      if (editOrgAdmin.password) updates.password = editOrgAdmin.password
      const updated = await updateOrganizationAdmin(token, editOrgAdmin.email, updates)
      setOrgAdmins((current) =>
        current.map((admin) => (admin.email === updated.email ? updated : admin)),
      )
      setEditOrgAdmin(null)
      setSuccessMessage('Organization admin updated.')
    } catch (error) {
      setErrorMessage(getUserFacingMessage(error, "We couldn't update the organization admin."))
    } finally {
      setIsSaving(false)
    }
  }

  const removeOrgAdmin = async (admin) => {
    setIsSaving(true)
    setErrorMessage('')
    setSuccessMessage('')
    try {
      await deleteOrganizationAdmin(token, admin.email)
      setOrgAdmins((current) => current.filter((item) => item.email !== admin.email))
      setSuccessMessage(`Deleted ${admin.name}.`)
    } catch (error) {
      setErrorMessage(getUserFacingMessage(error, "We couldn't delete the organization admin."))
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div className="page-shell dashboard-shell">
      <header className="dashboard-header">
        <Brand />
        <div className="dashboard-header-actions">
          <span className="dashboard-role-label">Product admin space</span>
          <AccountMenu profile={profile} onLogout={onLogout} />
        </div>
      </header>

      <main id="top" className="dashboard-main">
        <section className="dashboard-welcome" aria-labelledby="product-admin-title">
          <div>
            <p className="eyebrow">
              <span className="eyebrow-dot" aria-hidden="true" />
              Platform administration
            </p>
            <h1 id="product-admin-title">Welcome back, {profile.name}.</h1>
            <p>Create organizations and assign their organization administrators.</p>
          </div>
          <span className="dashboard-welcome-mark" aria-hidden="true">IQ-A</span>
        </section>

        {errorMessage ? <p className="question-error" role="alert">{errorMessage}</p> : null}
        {successMessage ? <p className="question-feedback question-feedback-success" role="status">{successMessage}</p> : null}

        <section className="dashboard-grid" aria-label="Product admin tools">
          <article className="dashboard-card">
            <div className="dashboard-card-topline">
              <span className="dashboard-card-number">01</span>
              <span className="dashboard-placeholder-tag">Available</span>
            </div>
            <p className="dashboard-card-eyebrow">ORGANIZATION SETUP</p>
            <h2>Create organization</h2>
            <p>Set up an organization and lock its email domain to its accounts.</p>
            <button className="button button-primary" type="button" onClick={() => openPanel('create')}>
              {activePanel === 'create' ? 'Close' : 'Create'}
            </button>
          </article>

          <article className="dashboard-card">
            <div className="dashboard-card-topline">
              <span className="dashboard-card-number">02</span>
              <span className="dashboard-placeholder-tag">Available</span>
            </div>
            <p className="dashboard-card-eyebrow">PLATFORM MANAGEMENT</p>
            <h2>Manage organizations</h2>
            <p>Review organization status, lifecycle, and organization-level settings.</p>
            <button className="button button-primary" type="button" onClick={() => openPanel('organizations')}>
              {activePanel === 'organizations' ? 'Close' : 'Manage'}
            </button>
          </article>

          <article className="dashboard-card">
            <div className="dashboard-card-topline">
              <span className="dashboard-card-number">03</span>
              <span className="dashboard-placeholder-tag">Available</span>
            </div>
            <p className="dashboard-card-eyebrow">ACCOUNT PROVISIONING</p>
            <h2>Create organization admin</h2>
            <p>Create and manage the org_admin accounts for organizations.</p>
            <button className="button button-primary" type="button" onClick={() => {
              openPanel('orgAdmins')
            }}>
              {activePanel === 'orgAdmins' ? 'Close' : 'Manage'}
            </button>
          </article>
        </section>

        {activePanel === 'create' ? (
          <section className="quiz-management-panel product-admin-panel" aria-label="Create organization">
            <h3>Create organization</h3>
            <form className="signup-form" onSubmit={createOrganizationRecord}>
              <label className="form-field">
                <span>Organization ID</span>
                <input
                  value={organizationForm.organizationId}
                  onChange={(event) => setOrganizationForm((current) => ({
                    ...current,
                    organizationId: event.target.value,
                  }))}
                  pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
                  minLength={3}
                  maxLength={40}
                  required
                />
              </label>
              <label className="form-field">
                <span>Organization name</span>
                <input
                  value={organizationForm.name}
                  onChange={(event) => setOrganizationForm((current) => ({
                    ...current,
                    name: event.target.value,
                  }))}
                  required
                />
              </label>
              <label className="form-field">
                <span>Organization email domain</span>
                <input
                  type="text"
                  inputMode="url"
                  placeholder="example.edu"
                  value={organizationForm.emailDomain}
                  onChange={(event) => setOrganizationForm((current) => ({
                    ...current,
                    emailDomain: event.target.value,
                  }))}
                  pattern="@?[a-zA-Z0-9-]+(?:\\.[a-zA-Z0-9-]+)+"
                  maxLength={253}
                  required
                />
                <small>Enter a domain such as example.edu. Organization emails use this domain.</small>
              </label>
              <button className="button button-primary" type="submit" disabled={isSaving}>
                {isSaving ? 'Creating…' : 'Create organization'}
              </button>
            </form>
          </section>
        ) : null}

        {activePanel === 'organizations' ? (
          <section className="quiz-management-panel product-admin-panel" aria-label="Manage organizations">
            <h3>Organizations</h3>
            {isLoadingOrganizations ? (
              <LoadingSpinner label="Loading organizations…" />
            ) : null}
            {!isLoadingOrganizations && organizations.length > 0 ? (
              <div className="quiz-search">
                <label htmlFor="organization-search">
                  Search organizations
                  <input
                    id="organization-search"
                    type="search"
                    value={organizationSearch}
                    onChange={(event) => {
                      setOrganizationSearch(event.target.value)
                      setOrganizationPage(0)
                    }}
                    placeholder="Search by organization name or ID"
                  />
                </label>
                <p>{filteredOrganizations.length} found</p>
              </div>
            ) : null}
            {!isLoadingOrganizations && organizations.length === 0 ? (
              <p className="existing-questions-empty">No organizations have been created.</p>
            ) : null}
            {!isLoadingOrganizations &&
            organizations.length > 0 &&
            filteredOrganizations.length === 0 ? (
              <p className="existing-questions-empty">No organizations match your search.</p>
            ) : null}
            <div className="student-table-wrap">
              {pageOrganizations.length > 0 ? (
                <table className="student-table" aria-label="Organizations">
                  <thead>
                    <tr>
                      <th scope="col">Organization</th>
                      <th scope="col">ID</th>
                      <th scope="col">Email domain</th>
                      <th scope="col">Status</th>
                      <th scope="col">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pageOrganizations.map((organization) => (
                      <tr key={organization.organizationId}>
                        <th scope="row">{organization.name}</th>
                        <td>{organization.organizationId}</td>
                        <td>{organization.emailDomain ? `@${organization.emailDomain}` : 'Not set'}</td>
                        <td>{organization.status}</td>
                        <td>
                          <div className="quiz-management-actions">
                            <button
                              className="button button-secondary"
                              type="button"
                              disabled={isSaving}
                              onClick={() => setEditOrganization({
                                organizationId: organization.organizationId,
                                name: organization.name,
                                emailDomain: organization.emailDomain || '',
                                emailDomainInput: organization.emailDomain || '',
                                status: organization.status,
                              })}
                            >
                              Edit
                            </button>
                            <button
                              className="button button-secondary"
                              type="button"
                              disabled={isSaving}
                              onClick={() => removeOrganization(organization)}
                            >
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : null}
            </div>
            {filteredOrganizations.length > ORGANIZATION_PAGE_SIZE ? (
              <nav className="existing-questions-pagination" aria-label="Organization pages">
                <button
                  className="button button-secondary"
                  type="button"
                  disabled={currentOrganizationPage === 0}
                  onClick={() => setOrganizationPage(currentOrganizationPage - 1)}
                >
                  Previous
                </button>
                <span>Page {currentOrganizationPage + 1} of {organizationPageCount}</span>
                <button
                  className="button button-secondary"
                  type="button"
                  disabled={currentOrganizationPage >= organizationPageCount - 1}
                  onClick={() => setOrganizationPage(currentOrganizationPage + 1)}
                >
                  Next
                </button>
              </nav>
            ) : null}
            {editOrganization ? (
              <form className="signup-form" onSubmit={saveOrganizationEdit}>
                <h4>Edit {editOrganization.organizationId}</h4>
                <label className="form-field">
                  <span>Organization name</span>
                  <input
                    value={editOrganization.name}
                    onChange={(event) => setEditOrganization((current) => ({
                      ...current,
                      name: event.target.value,
                    }))}
                    required
                  />
                </label>
                <label className="form-field">
                  <span>Organization email domain</span>
                  <input
                    type="text"
                    inputMode="url"
                    placeholder="example.edu"
                    value={editOrganization.emailDomainInput}
                    onChange={(event) => setEditOrganization((current) => ({
                      ...current,
                      emailDomainInput: event.target.value,
                    }))}
                    pattern="@?[a-zA-Z0-9-]+(?:\\.[a-zA-Z0-9-]+)+"
                    maxLength={253}
                    disabled={Boolean(editOrganization.emailDomain)}
                    required
                  />
                  <small>
                    {editOrganization.emailDomain
                      ? `Locked as @${editOrganization.emailDomain}.`
                      : 'Set once before creating organization accounts; it cannot be changed later.'}
                  </small>
                </label>
                <label className="form-field">
                  <span>Status</span>
                  <select
                    value={editOrganization.status}
                    onChange={(event) => setEditOrganization((current) => ({
                      ...current,
                      status: event.target.value,
                    }))}
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </label>
                <div className="quiz-management-actions">
                  <button className="button button-primary" type="submit" disabled={isSaving}>
                    Save
                  </button>
                  <button className="button button-secondary" type="button" onClick={() => setEditOrganization(null)}>
                    Cancel
                  </button>
                </div>
              </form>
            ) : null}
          </section>
        ) : null}

        {activePanel === 'orgAdmins' ? (
          <section className="quiz-management-panel product-admin-panel" aria-label="Organization admin accounts">
            <h3>Organization admins</h3>
            <label className="form-field">
              <span>Search organizations</span>
              <input
                type="search"
                value={orgAdminOrganizationSearch}
                onChange={(event) => {
                  setOrgAdminOrganizationSearch(event.target.value)
                  setSelectedOrganizationId('')
                  setOrgAdmins([])
                  setEditOrgAdmin(null)
                  setIsLoadingOrgAdmins(false)
                }}
                placeholder="Search by organization name or ID"
                disabled={organizations.length === 0}
              />
            </label>
            {selectedOrganizationId ? (
              <button
                className="button button-secondary"
                type="button"
                onClick={() => {
                  setSelectedOrganizationId('')
                  setOrgAdminOrganizationSearch('')
                  setOrgAdmins([])
                  setEditOrgAdmin(null)
                }}
              >
                Change organization
              </button>
            ) : null}
            {organizations.length === 0 && !isLoadingOrganizations ? (
              <p className="existing-questions-empty">
                Create an organization before adding organization administrators.
              </p>
            ) : null}
            {!selectedOrganizationId && organizations.length > 0 ? (
              <>
                {visibleOrganizationPickerMatches.length > 0 ? (
                  <div className="organization-search-results" aria-label="Organization search results">
                    {visibleOrganizationPickerMatches.map((organization) => (
                      <button
                        key={organization.organizationId}
                        className="organization-search-result"
                        type="button"
                        onClick={() => {
                          setSelectedOrganizationId(organization.organizationId)
                          setOrgAdminOrganizationSearch(
                            `${organization.name} (${organization.organizationId})`,
                          )
                          setOrgAdmins([])
                          setIsLoadingOrgAdmins(true)
                        }}
                      >
                        <span>{organization.name}</span>
                        <small>{organization.organizationId}</small>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="existing-questions-empty">No organizations match your search.</p>
                )}
                {organizationPickerMatches.length > ORGANIZATION_PAGE_SIZE ? (
                  <p className="organization-search-hint">
                    Showing the first {ORGANIZATION_PAGE_SIZE} of {organizationPickerMatches.length} matches.
                    Refine your search to find the organization.
                  </p>
                ) : null}
              </>
            ) : null}

            {selectedOrganizationId ? (
              <>
                {selectedOrganization?.emailDomain ? (
                  <form className="signup-form" onSubmit={createOrgAdmin}>
                  <h4>Create organization admin</h4>
                  <label className="form-field">
                    <span>Name</span>
                    <input
                      value={orgAdminForm.name}
                      onChange={(event) => setOrgAdminForm((current) => ({
                        ...current,
                        name: event.target.value,
                      }))}
                      required
                    />
                  </label>
                  <OrganizationEmailField
                    value={orgAdminForm.emailLocalPart}
                    domain={selectedOrganization.emailDomain}
                    onChange={(emailLocalPart) => setOrgAdminForm((current) => ({
                      ...current,
                      emailLocalPart,
                    }))}
                  />
                  <label className="form-field">
                    <span>Temporary password (change required at first sign-in)</span>
                    <PasswordInput
                      aria-label="Temporary password (change required at first sign-in)"
                      value={orgAdminForm.password}
                      minLength={8}
                      onChange={(event) => setOrgAdminForm((current) => ({
                        ...current,
                        password: event.target.value,
                      }))}
                      required
                    />
                  </label>
                  <button className="button button-primary" type="submit" disabled={isSaving}>
                    Create organization admin
                  </button>
                  </form>
                ) : (
                  <p className="existing-questions-empty">
                    Set this organization’s email domain before creating an organization admin.
                  </p>
                )}

                {isLoadingOrgAdmins ? (
                  <LoadingSpinner label="Loading organization admins…" />
                ) : null}
                {!isLoadingOrgAdmins && orgAdmins.length === 0 ? (
                  <p className="existing-questions-empty">No organization admins are linked to this organization.</p>
                ) : null}
                {orgAdmins.length > 0 ? (
                  <div className="student-table-wrap">
                    <table className="student-table" aria-label="Organization admins">
                      <thead>
                        <tr>
                          <th scope="col">Name</th>
                          <th scope="col">Email</th>
                          <th scope="col">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {orgAdmins.map((admin) => (
                          <tr key={admin.email}>
                            <th scope="row">{admin.name}</th>
                            <td>{admin.email}</td>
                            <td>
                              <div className="quiz-management-actions">
                                <button
                                  className="button button-secondary"
                                  type="button"
                                  onClick={() => setEditOrgAdmin({
                                    email: admin.email,
                                    name: admin.name,
                                    password: '',
                                  })}
                                >
                                  Edit
                                </button>
                                <button
                                  className="button button-secondary"
                                  type="button"
                                  onClick={() => removeOrgAdmin(admin)}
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
                ) : null}

                {editOrgAdmin ? (
                  <form className="signup-form" onSubmit={saveOrgAdminEdit}>
                    <h4>Edit {editOrgAdmin.email}</h4>
                    <label className="form-field">
                      <span>Name</span>
                      <input
                        value={editOrgAdmin.name}
                        onChange={(event) => setEditOrgAdmin((current) => ({
                          ...current,
                          name: event.target.value,
                        }))}
                        required
                      />
                    </label>
                    <label className="form-field">
                      <span>New password (optional)</span>
                      <PasswordInput
                        aria-label="New password (optional)"
                        value={editOrgAdmin.password}
                        minLength={8}
                        onChange={(event) => setEditOrgAdmin((current) => ({
                          ...current,
                          password: event.target.value,
                        }))}
                      />
                    </label>
                    <div className="quiz-management-actions">
                      <button className="button button-primary" type="submit" disabled={isSaving}>Save</button>
                      <button className="button button-secondary" type="button" onClick={() => setEditOrgAdmin(null)}>Cancel</button>
                    </div>
                  </form>
                ) : null}
              </>
            ) : null}
          </section>
        ) : null}
      </main>

      <SiteFooter />
    </div>
  )
}

export default ProductAdminDashboardPage
