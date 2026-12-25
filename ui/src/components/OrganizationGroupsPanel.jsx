import { useEffect, useMemo, useState } from 'react'
import {
  createOrganizationGroup,
  deleteOrganizationGroup,
  getOrganizationGroup,
  listOrganizationGroups,
  listStudents,
  renameOrganizationGroup,
  updateOrganizationGroupMembers,
} from '../api/identityApi'
import { getUserFacingMessage } from '../api/userFacingErrors'
import LoadingSpinner from './LoadingSpinner'

function OrganizationGroupsPanel({ profile, token }) {
  const [groups, setGroups] = useState([])
  const [students, setStudents] = useState([])
  const [selectedGroup, setSelectedGroup] = useState(null)
  const [selectedMembers, setSelectedMembers] = useState([])
  const [newGroupName, setNewGroupName] = useState('')
  const [editedGroupName, setEditedGroupName] = useState('')
  const [studentSearch, setStudentSearch] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [successMessage, setSuccessMessage] = useState('')

  const canRename = ['org_admin', 'org_manager'].includes(profile.role)
  const canDelete = profile.role === 'org_admin'

  const loadGroups = async () => {
    setErrorMessage('')
    setIsLoading(true)
    try {
      const [loadedGroups, loadedStudents] = await Promise.all([
        listOrganizationGroups(token),
        listStudents(token),
      ])
      setGroups(loadedGroups)
      setStudents(loadedStudents)
    } catch (error) {
      setErrorMessage(getUserFacingMessage(error, "We couldn't load organization groups."))
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    Promise.all([listOrganizationGroups(token), listStudents(token)])
      .then(([loadedGroups, loadedStudents]) => {
        if (active) {
          setGroups(loadedGroups)
          setStudents(loadedStudents)
        }
      })
      .catch((error) => {
        if (active) {
          setErrorMessage(getUserFacingMessage(error, "We couldn't load organization groups."))
        }
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })
    return () => {
      active = false
    }
  }, [token])

  const visibleStudents = useMemo(() => {
    const search = studentSearch.trim().toLowerCase()
    if (!search) return students
    return students.filter(
      (student) =>
        student.name.toLowerCase().includes(search) ||
        student.email.toLowerCase().includes(search),
    )
  }, [studentSearch, students])

  const openGroup = async (group) => {
    setErrorMessage('')
    setSuccessMessage('')
    setIsSaving(true)
    try {
      const detail = await getOrganizationGroup(token, group.groupId)
      setSelectedGroup(detail)
      setEditedGroupName(detail.name)
      setSelectedMembers(detail.members.map((member) => member.email))
    } catch (error) {
      setErrorMessage(getUserFacingMessage(error, "We couldn't load this group."))
    } finally {
      setIsSaving(false)
    }
  }

  const createGroup = async (event) => {
    event.preventDefault()
    if (!newGroupName.trim() || isSaving) return
    setIsSaving(true)
    setErrorMessage('')
    setSuccessMessage('')
    try {
      const group = await createOrganizationGroup(token, newGroupName)
      setGroups((current) => [...current, group].sort((a, b) => a.name.localeCompare(b.name)))
      setNewGroupName('')
      setSuccessMessage(`Created ${group.name}.`)
    } catch (error) {
      setErrorMessage(getUserFacingMessage(error, "We couldn't create this group."))
    } finally {
      setIsSaving(false)
    }
  }

  const saveGroupName = async (event) => {
    event.preventDefault()
    if (!selectedGroup || !editedGroupName.trim() || isSaving || !canRename) return
    setIsSaving(true)
    setErrorMessage('')
    setSuccessMessage('')
    try {
      const updated = await renameOrganizationGroup(token, selectedGroup.groupId, editedGroupName)
      setSelectedGroup((current) => ({ ...current, ...updated }))
      setGroups((current) =>
        current.map((group) => group.groupId === updated.groupId ? updated : group)
          .sort((a, b) => a.name.localeCompare(b.name)),
      )
      setSuccessMessage('Group name updated.')
    } catch (error) {
      setErrorMessage(getUserFacingMessage(error, "We couldn't rename this group."))
    } finally {
      setIsSaving(false)
    }
  }

  const saveMembers = async (event) => {
    event.preventDefault()
    if (!selectedGroup || isSaving) return
    const currentEmails = selectedGroup.members.map((member) => member.email)
    const currentSet = new Set(currentEmails)
    const selectedSet = new Set(selectedMembers)
    const addEmails = selectedMembers.filter((email) => !currentSet.has(email))
    const removeEmails = currentEmails.filter((email) => !selectedSet.has(email))
    if (!addEmails.length && !removeEmails.length) {
      setSuccessMessage('Group membership is unchanged.')
      return
    }
    setIsSaving(true)
    setErrorMessage('')
    setSuccessMessage('')
    try {
      const batchCount = Math.max(
        Math.ceil(addEmails.length / 100),
        Math.ceil(removeEmails.length / 100),
      )
      let updated = null
      for (let batch = 0; batch < batchCount; batch += 1) {
        updated = await updateOrganizationGroupMembers(token, selectedGroup.groupId, {
          addEmails: addEmails.slice(batch * 100, (batch + 1) * 100),
          removeEmails: removeEmails.slice(batch * 100, (batch + 1) * 100),
        })
      }
      const detail = await getOrganizationGroup(token, updated.groupId)
      setSelectedGroup(detail)
      setSelectedMembers(detail.members.map((member) => member.email))
      setGroups((current) =>
        current.map((group) => group.groupId === updated.groupId ? updated : group),
      )
      setSuccessMessage('Group membership updated. Existing quiz assignments are unchanged.')
    } catch (error) {
      setErrorMessage(getUserFacingMessage(error, "We couldn't update group membership."))
    } finally {
      setIsSaving(false)
    }
  }

  const removeGroup = async () => {
    if (!selectedGroup || !canDelete || isSaving) return
    if (!window.confirm(`Delete the group "${selectedGroup.name}"? Existing student quiz assignments will remain.`)) {
      return
    }
    setIsSaving(true)
    setErrorMessage('')
    setSuccessMessage('')
    try {
      await deleteOrganizationGroup(token, selectedGroup.groupId)
      setGroups((current) => current.filter((group) => group.groupId !== selectedGroup.groupId))
      setSelectedGroup(null)
      setSuccessMessage('Group deleted. Existing student quiz assignments remain.')
    } catch (error) {
      setErrorMessage(getUserFacingMessage(error, "We couldn't delete this group."))
    } finally {
      setIsSaving(false)
    }
  }

  const toggleStudent = (email) => {
    setSelectedMembers((current) =>
      current.includes(email)
        ? current.filter((item) => item !== email)
        : [...current, email],
    )
  }

  return (
    <section
      className="quiz-management-panel product-admin-panel organization-groups-panel"
      aria-label="Manage student groups"
    >
      <div className="organization-account-management-heading">
        <div>
          <p className="eyebrow">STUDENT GROUPS</p>
          <h2>Manage groups</h2>
        </div>
        <button
          className="button button-secondary"
          type="button"
          onClick={loadGroups}
          disabled={isLoading || isSaving}
        >
          Refresh
        </button>
      </div>
      <p className="question-helper">
        Groups contain students in your organization. New members receive only quizzes assigned
        after they join; removing a student does not remove existing assignments.
      </p>
      {errorMessage ? <p className="question-error" role="alert">{errorMessage}</p> : null}
      {successMessage ? (
        <p className="question-feedback question-feedback-success" role="status">{successMessage}</p>
      ) : null}
      {isLoading ? (
        <div className="existing-questions-loading" role="status">
          <LoadingSpinner label="Loading groups…" />
        </div>
      ) : (
        <>
          <form className="signup-form organization-group-create-form" onSubmit={createGroup}>
            <label className="form-field">
              <span>New group name</span>
              <input
                maxLength={80}
                required
                value={newGroupName}
                onChange={(event) => setNewGroupName(event.target.value)}
              />
            </label>
            <button className="button button-primary" type="submit" disabled={isSaving}>
              Create group
            </button>
          </form>
          {groups.length ? (
            <div className="organization-search-results" aria-label="Organization groups">
              {groups.map((group) => (
                <button
                  className="organization-search-result"
                  key={group.groupId}
                  type="button"
                  aria-pressed={selectedGroup?.groupId === group.groupId}
                  onClick={() => openGroup(group)}
                >
                  <span>{group.name}</span>
                  <small>{group.memberCount} students</small>
                </button>
              ))}
            </div>
          ) : (
            <p className="existing-questions-empty" role="status">No groups yet. Create one to get started.</p>
          )}
        </>
      )}

      {selectedGroup ? (
        <div className="organization-group-editor">
          <div className="organization-account-management-heading">
            <h3>{selectedGroup.name}</h3>
            {canDelete ? (
              <button
                className="button button-secondary"
                type="button"
                onClick={removeGroup}
                disabled={isSaving}
              >
                Delete group
              </button>
            ) : null}
          </div>
          {canRename ? (
            <form className="signup-form" onSubmit={saveGroupName}>
              <label className="form-field">
                <span>Group name</span>
                <input
                  maxLength={80}
                  required
                  value={editedGroupName}
                  onChange={(event) => setEditedGroupName(event.target.value)}
                />
              </label>
              <button className="button button-secondary" type="submit" disabled={isSaving}>
                Save name
              </button>
            </form>
          ) : (
            <p className="question-helper">Only organization managers and admins can rename groups.</p>
          )}
          <form onSubmit={saveMembers}>
            <label className="question-field">
              <span>Search students</span>
              <input
                type="search"
                value={studentSearch}
                onChange={(event) => setStudentSearch(event.target.value)}
              />
            </label>
            <div className="quiz-roster-toolbar">
              <span>{selectedMembers.length} selected</span>
              <span>Changes affect future group assignments only</span>
            </div>
            <div className="quiz-roster-list">
              {visibleStudents.map((student) => (
                <label className="quiz-roster-student" key={student.email}>
                  <input
                    type="checkbox"
                    checked={selectedMembers.includes(student.email)}
                    disabled={isSaving}
                    onChange={() => toggleStudent(student.email)}
                  />
                  <span><strong>{student.name}</strong><small>{student.email}</small></span>
                </label>
              ))}
              {!visibleStudents.length ? (
                <p className="existing-questions-empty">No students match this search.</p>
              ) : null}
            </div>
            <div className="quiz-management-actions">
              <button className="button button-primary" type="submit" disabled={isSaving}>
                {isSaving ? 'Saving…' : 'Save student membership'}
              </button>
              <button
                className="button button-secondary"
                type="button"
                onClick={() => setSelectedGroup(null)}
                disabled={isSaving}
              >
                Close group
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </section>
  )
}

export default OrganizationGroupsPanel
