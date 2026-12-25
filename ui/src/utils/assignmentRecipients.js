export function filterAssignmentRecipients(students, groups, query) {
  const search = query.trim().toLowerCase()
  if (!search) {
    return { students, groups }
  }

  return {
    students: students.filter(
      (student) =>
        student.name.toLowerCase().includes(search) ||
        student.email.toLowerCase().includes(search),
    ),
    groups: groups.filter(
      (group) =>
        group.name.toLowerCase().includes(search) ||
        group.groupId.toLowerCase().includes(search),
    ),
  }
}
