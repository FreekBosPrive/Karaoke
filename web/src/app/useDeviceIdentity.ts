import { useEffect, useState } from 'react'
import { uuid } from '../state/util'

const DEVICE_ID_KEY = 'karaoke.deviceId.v1'
const DISPLAY_NAME_KEY = 'karaoke.displayName.v1'

export type DeviceIdentity = {
  deviceId: string
  displayName: string
}

export function getDeviceId() {
  const existingId = localStorage.getItem(DEVICE_ID_KEY)
  if (existingId) return existingId
  const deviceId = uuid()
  localStorage.setItem(DEVICE_ID_KEY, deviceId)
  return deviceId
}

export function useDeviceIdentity() {
  const [identity, setIdentity] = useState<DeviceIdentity>(() => {
    return { deviceId: getDeviceId(), displayName: localStorage.getItem(DISPLAY_NAME_KEY) ?? '' }
  })

  useEffect(() => {
    localStorage.setItem(DEVICE_ID_KEY, identity.deviceId)
    localStorage.setItem(DISPLAY_NAME_KEY, identity.displayName)
  }, [identity])

  return {
    identity,
    setDisplayName: (name: string) => setIdentity((cur) => ({ ...cur, displayName: name })),
  }
}
