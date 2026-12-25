type Release = { buildInfo: typeof __APP_INFO__; changelog: string }

// The cached document carries the exact release it belongs to, even offline.
const release: Release = import.meta.env.PROD
  ? JSON.parse(document.getElementById('release-info')!.textContent!)
  : { buildInfo: __APP_INFO__, changelog: __CHANGELOG__ }

export const { buildInfo, changelog } = release
