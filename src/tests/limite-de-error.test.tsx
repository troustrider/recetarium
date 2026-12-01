import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import LimiteDeError from '../components/shared/LimiteDeError'
import { esFalloDeChunk } from '../utils/falloDeChunk'

function Rompe({ error }: { error: Error }): never {
  throw error
}

beforeEach(() => {
  sessionStorage.clear()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('LimiteDeError', () => {
  it('un fallo de render muestra el aviso con reintento y no recarga sola', () => {
    const recargar = vi.fn()
    render(<LimiteDeError recargar={recargar}><Rompe error={new Error('boom')} /></LimiteDeError>)
    expect(screen.getByText('No se ha podido cargar.')).toBeInTheDocument()
    expect(recargar).not.toHaveBeenCalled()
    screen.getByRole('button', { name: 'Reintentar' }).click()
    expect(recargar).toHaveBeenCalledTimes(1)
  })

  it('un trozo de código que no llega recarga una vez, no en bucle', () => {
    const recargar = vi.fn()
    const chunk = new TypeError('Failed to fetch dynamically imported module: /assets/Despensa-abc.js')
    render(<LimiteDeError recargar={recargar}><Rompe error={chunk} /></LimiteDeError>)
    render(<LimiteDeError recargar={recargar}><Rompe error={chunk} /></LimiteDeError>)
    expect(recargar).toHaveBeenCalledTimes(1)
  })

  it('reconoce el fallo de chunk en Chrome, Safari y Firefox', () => {
    expect(esFalloDeChunk(new TypeError('Failed to fetch dynamically imported module: x'))).toBe(true)
    expect(esFalloDeChunk(new TypeError('Importing a module script failed.'))).toBe(true)
    expect(esFalloDeChunk(new TypeError('error loading dynamically imported module: x'))).toBe(true)
    expect(esFalloDeChunk(new Error('boom'))).toBe(false)
  })
})
