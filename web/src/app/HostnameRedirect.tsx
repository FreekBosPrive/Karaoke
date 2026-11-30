import { Navigate } from 'react-router-dom'
import { routeForHostname } from './hostRouting'

export function HostnameRedirect() {
  const target = routeForHostname(window.location.hostname)
  return <Navigate to={target} replace />
}
