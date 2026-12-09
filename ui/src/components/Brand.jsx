function Brand({ onClick }) {
  return (
    <a
      className="brand"
      href="#top"
      aria-label="IQ-A home"
      onClick={
        onClick
          ? (event) => {
              event.preventDefault()
              onClick()
            }
          : undefined
      }
    >
      <span className="brand-mark" aria-hidden="true">
        IQ
      </span>
      <span className="brand-name">IQ-A</span>
    </a>
  )
}
export default Brand
