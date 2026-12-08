import { useEffect, useState } from 'react'
import type { Fighter } from '../state/battle'
import { uuid } from '../state/util'

const DEVICE_ID_KEY = 'karaoke.deviceId.v1'
const DISPLAY_NAME_KEY = 'karaoke.displayName.v1'
const FIGHTER_KEY = 'karaoke.fighter.v1'
const EVENT_KEY = 'karaoke.guestEvent.v1'

export function getGuestEventId() {
  return localStorage.getItem(EVENT_KEY)
}

export function resetGuestRegistration(eventId: string) {
  if (getGuestEventId() === eventId) return
  localStorage.removeItem(DISPLAY_NAME_KEY)
  localStorage.removeItem(FIGHTER_KEY)
  localStorage.setItem(EVENT_KEY, eventId)
}

export type DeviceIdentity = {
  deviceId: string
  displayName: string
  fighter: Fighter | null
}

function readFighter(): Fighter | null {
  const value = localStorage.getItem(FIGHTER_KEY)
  return value === 'male' || value === 'female' ? value : null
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
    return { deviceId: getDeviceId(), displayName: localStorage.getItem(DISPLAY_NAME_KEY) ?? '', fighter: readFighter() }
  })

  useEffect(() => {
    localStorage.setItem(DEVICE_ID_KEY, identity.deviceId)
    localStorage.setItem(DISPLAY_NAME_KEY, identity.displayName)
    if (identity.fighter) localStorage.setItem(FIGHTER_KEY, identity.fighter)
  }, [identity])

  return {
    identity,
    setDisplayName: (name: string) => setIdentity((cur) => ({ ...cur, displayName: name })),
    setFighter: (fighter: Fighter) => setIdentity((cur) => ({ ...cur, fighter })),
  }
}
