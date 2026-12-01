import { lazy, Suspense, type ReactNode } from 'react'
import { useSesion } from '../../context/SesionContext'
import Splash from './Splash'

const Landing = lazy(() => import('../../pages/Landing'))

function Puerta({ children }: { children: ReactNode }) {
  const { estado } = useSesion()
  if (estado === 'comprobando') return <Splash />
  if (estado === 'fuera') return <Suspense fallback={<Splash />}><Landing /></Suspense>
  return <>{children}</>
}

export default Puerta
