function OrganizationEmailField({ value, domain, onChange, required = true, maxLength = 64 }) {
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
          aria-label="Email username before the organization domain"
        />
        <span aria-hidden="true">@{domain}</span>
      </div>
      <small>
        {value.trim()
          ? `Account email: ${value.trim().toLowerCase()}@${domain}`
          : `The organization domain @${domain} will be appended.`}
      </small>
    </label>
  )
}

export default OrganizationEmailField
