function OrganizationEmailField({
  value,
  domain,
  onChange,
  required = true,
  maxLength = 64,
  availabilityStatus = 'idle',
  availabilityMessage = '',
}) {
  return (
    <label className="form-field">
      <span>Email username</span>
      <div className="organization-email-input">
        <input
          type="text"
          inputMode="email"
          autoComplete="off"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          required={required}
          maxLength={maxLength}
          pattern="[A-Za-z0-9_+-]+([.][A-Za-z0-9_+-]+)*"
          title="Use letters, numbers, dots, underscores, plus signs, or hyphens."
          aria-label="Email username before the organization domain"
          aria-describedby="organization-email-description organization-email-availability"
          aria-invalid={availabilityStatus === 'invalid' || availabilityStatus === 'taken'}
        />
        <span aria-hidden="true">@{domain}</span>
      </div>
      <small id="organization-email-description">
        {value.trim()
          ? `Account email: ${value.trim().toLowerCase()}@${domain}`
          : `The organization domain @${domain} will be appended.`}
      </small>
      <small
        id="organization-email-availability"
        className={`organization-email-availability is-${availabilityStatus}`}
        role={['invalid', 'taken', 'error'].includes(availabilityStatus) ? 'alert' : 'status'}
        aria-live="polite"
      >
        {availabilityMessage}
      </small>
    </label>
  )
}

export default OrganizationEmailField
