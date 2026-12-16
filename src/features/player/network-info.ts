/**
 * The Network Information API, as far as Tagr reads it. `type` only exists on Chrome for Android;
 * desktop Chrome has `effectiveType` and `saveData`, Safari and Firefox have none of it.
 */
interface NetworkInformationLike extends EventTarget {
  type?: string
  effectiveType?: string
  downlink?: number
  saveData?: boolean
}

export function getNetworkInformation(): NetworkInformationLike | null {
  if (typeof navigator === 'undefined') return null
  return (navigator as Navigator & { connection?: NetworkInformationLike }).connection ?? null
}

/** Whether this browser can tell mobile data from wifi at all. */
export function canDetectNetworkType(): boolean {
  return typeof getNetworkInformation()?.type === 'string'
}

/** On mobile data, or asked by the user to save data. False when the browser cannot tell. */
export function isMeteredConnection(): boolean {
  const connection = getNetworkInformation()
  return connection?.type === 'cellular' || connection?.saveData === true
}

/** `cellular 4g 1.5Mbps`, for the diagnostics panel; null when the browser exposes nothing. */
export function describeNetwork(): string | null {
  const connection = getNetworkInformation()
  if (!connection) return null

  const parts = [
    connection.type,
    connection.effectiveType,
    connection.downlink !== undefined ? `${connection.downlink}Mbps` : undefined
  ].filter(Boolean)

  return parts.length > 0 ? parts.join(' ') : null
}
