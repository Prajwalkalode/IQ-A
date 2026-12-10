export function getTeacherGreeting(profile, currentDate = new Date()) {
  const hour = currentDate.getHours()
  const timeOfDay = hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'
  const firstName = profile.name.trim().split(/\s+/)[0] || 'there'
  const honorific = profile.gender === 'male' ? 'Sir' : profile.gender === 'female' ? "Ma'am" : ''

  return `Good ${timeOfDay}, ${firstName}${honorific ? ` ${honorific}` : ''}.`
}
