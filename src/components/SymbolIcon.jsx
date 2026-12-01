function SymbolIcon({ icon, className = 'keyhole-symbol' }) {
  switch (icon) {
    case 'snowflake':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M12 2v20M4.93 6.5l14.14 11M19.07 6.5 4.93 17.5M9.5 4.2 12 6.7l2.5-2.5M9.5 19.8 12 17.3l2.5 2.5M4.2 9.5l3.2-.6-.9-3.1M19.8 14.5l-3.2.6.9 3.1M19.8 9.5l-3.2-.6.9-3.1M4.2 14.5l3.2.6-.9 3.1"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )
    case 'bell':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M18 15.5V10a6 6 0 1 0-12 0v5.5L4 18h16l-2-2.5Z"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path
            d="M9.8 18a2.2 2.2 0 0 0 4.4 0M12 2.5V4"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
      )
    case 'lightning':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M13.5 2.5 5.5 13h6l-1 8.5 8-10.5h-6l1-8.5Z"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
        </svg>
      )
    case 'star':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="m12 2.8 2.75 5.57 6.15.9-4.45 4.34 1.05 6.12L12 16.84l-5.5 2.89 1.05-6.12L3.1 9.27l6.15-.9L12 2.8Z"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
        </svg>
      )
    default:
      return null
  }
}

export default SymbolIcon
