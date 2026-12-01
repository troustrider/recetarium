import { describe, it, expect } from 'vitest'
import { fusionar } from '../utils/fusionar'

const porNombre = (x: unknown) => (x as { nombre: string }).nombre

describe('fusionar a tres bandas', () => {
  it('sin base conocida gana lo local', () => {
    expect(fusionar(null, [1], [2])).toEqual([1])
  })

  it('conserva lo añadido en cada lado', () => {
    expect(fusionar(['a'], ['a', 'b'], ['a', 'c'])).toEqual(['a', 'c', 'b'])
  })

  it('respeta lo borrado en un lado si el otro no lo tocó', () => {
    expect(fusionar(['a', 'b'], ['a'], ['a', 'b', 'c'])).toEqual(['a', 'c'])
  })

  it('un elemento cambiado en un solo lado se queda con el cambio', () => {
    const base = [{ nombre: 'leche', estado: 'lleno' }, { nombre: 'pan', estado: 'lleno' }]
    const local = [{ nombre: 'leche', estado: 'poco' }, { nombre: 'pan', estado: 'lleno' }]
    const remoto = [{ nombre: 'leche', estado: 'lleno' }, { nombre: 'pan', estado: 'poco' }]
    expect(fusionar(base, local, remoto, porNombre)).toEqual([
      { nombre: 'leche', estado: 'poco' },
      { nombre: 'pan', estado: 'poco' },
    ])
  })

  it('si los dos tocan lo mismo gana lo local, sin duplicarlo', () => {
    const base = [{ nombre: 'leche', estado: 'lleno' }]
    const local = [{ nombre: 'leche', estado: 'poco' }]
    const remoto = [{ nombre: 'leche', estado: 'lleno', caducidad: '2026-12-09' }]
    expect(fusionar(base, local, remoto, porNombre)).toEqual(local)
  })

  it('dos elementos con la misma clave no se funden en uno', () => {
    expect(fusionar(['x'], ['x', 'x'], ['x'])).toEqual(['x', 'x'])
  })

  it('en objetos funde propiedad a propiedad', () => {
    const base = { cenas: 7, desayunos: 3 }
    expect(fusionar(base, { cenas: 5, desayunos: 3 }, { cenas: 7, desayunos: 0 })).toEqual({ cenas: 5, desayunos: 0 })
  })
})
