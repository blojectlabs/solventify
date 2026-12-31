import { useLayoutEffect } from 'react'
import { initializeSolventify } from '../runtime/initializeSolventify'

export function useSolventify() {
  useLayoutEffect(() => initializeSolventify(), [])
}
