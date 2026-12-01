import { Component, type ReactNode } from 'react'
import ErrorMessage from './ErrorMessage'
import { esFalloDeChunk } from '../../utils/falloDeChunk'

const MARCA_RECARGA = 'recarga-por-chunk'

interface Props {
  children: ReactNode
  fallback?: ReactNode
  recargar?: () => void
}

interface State {
  error: unknown
}

export default class LimiteDeError extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: unknown): State {
    return { error }
  }

  componentDidCatch(error: unknown) {
    console.error(error)
    // Tras un despliegue, el service worker puede servir un índice que pide
    // trozos ya borrados: una recarga trae los nuevos. Como mucho una por
    // minuto, para no entrar en bucle si el fallo es otro.
    const ultima = Number(sessionStorage.getItem(MARCA_RECARGA) ?? 0)
    if (esFalloDeChunk(error) && Date.now() - ultima > 60_000) {
      sessionStorage.setItem(MARCA_RECARGA, String(Date.now()))
      this.recargar()
    }
  }

  recargar = () => (this.props.recargar ?? (() => window.location.reload()))()

  render() {
    if (this.state.error === null) return this.props.children
    if (this.props.fallback !== undefined) return this.props.fallback
    return <ErrorMessage message="No se ha podido cargar." onRetry={this.recargar} />
  }
}
