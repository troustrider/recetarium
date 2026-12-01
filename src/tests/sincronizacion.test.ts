import { renderHook, act, waitFor } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useEstadoCompartido } from '../hooks/useEstadoCompartido'
import { leer, reintentarTodo, reiniciarSincronizacion } from '../utils/sincronizacion'
import { Conflicto } from '../api/estado'

const cargar = vi.fn()
const guardar = vi.fn()

function montar(nombre = 'la despensa') {
  return renderHook(() =>
    useEstadoCompartido<string[], string[]>({
      nombre,
      inicial: [],
      cargar,
      guardar,
      serializar: (e) => e,
      hidratar: (dto) => dto,
      retardo: 10,
    })
  )
}

async function hidratado(nombre?: string) {
  const montado = montar(nombre)
  await waitFor(() => expect(cargar).toHaveBeenCalled())
  await act(async () => { await Promise.resolve() })
  return montado
}

beforeEach(() => {
  vi.clearAllMocks()
  reiniciarSincronizacion()
  cargar.mockResolvedValue({ valor: [], version: null })
  guardar.mockResolvedValue(undefined)
})

describe('guardado correcto', () => {
  it('no deja ningún fallo registrado', async () => {
    const { result } = await hidratado()
    act(() => result.current[1](['tomate']))

    await waitFor(() => expect(guardar).toHaveBeenCalledWith(['tomate'], null))
    await waitFor(() => expect(leer().fallos).toEqual([]))
  })
})

describe('guardado fallido', () => {
  it('registra el fallo con el nombre que ve el usuario', async () => {
    guardar.mockRejectedValue(new Error('sin red'))
    const { result } = await hidratado('la despensa')
    act(() => result.current[1](['tomate']))

    await waitFor(() => expect(leer().fallos).toEqual(['la despensa']))
  })

  it('no descarta el cambio: sigue en pantalla', async () => {
    guardar.mockRejectedValue(new Error('sin red'))
    const { result } = await hidratado()
    act(() => result.current[1](['tomate']))

    await waitFor(() => expect(leer().fallos).toHaveLength(1))
    expect(result.current[0]).toEqual(['tomate'])
  })

  it('un 401 por clave incorrecta también se registra', async () => {
    guardar.mockRejectedValue(new Error('Sesión inválida o caducada'))
    const { result } = await hidratado()
    act(() => result.current[1](['tomate']))

    await waitFor(() => expect(leer().fallos).toEqual(['la despensa']))
  })

  it('acumula los fallos de varios trozos del estado', async () => {
    guardar.mockRejectedValue(new Error('sin red'))
    const a = await hidratado('la despensa')
    const b = await hidratado('el plan de la semana')
    act(() => a.result.current[1](['tomate']))
    act(() => b.result.current[1](['lunes']))

    await waitFor(() => expect(leer().fallos.sort()).toEqual(['el plan de la semana', 'la despensa']))
  })

  it('un guardado posterior que sí funciona limpia el aviso', async () => {
    guardar.mockRejectedValue(new Error('sin red'))
    const { result } = await hidratado()
    act(() => result.current[1](['tomate']))
    await waitFor(() => expect(leer().fallos).toHaveLength(1))

    guardar.mockResolvedValue(undefined)
    act(() => result.current[1](['tomate', 'arroz']))

    await waitFor(() => expect(leer().fallos).toEqual([]))
  })
})

describe('revalidar al volver a la pestaña', () => {
  type Item = { nombre: string; familia: string; estado: string }

  function montarObjetos() {
    return renderHook(() =>
      useEstadoCompartido<Item[], Item[]>({
        nombre: 'la despensa',
        inicial: [],
        cargar,
        guardar,
        serializar: (e) => e,
        hidratar: (dto) => dto,
        retardo: 10,
      })
    )
  }

  const volverALaPestana = async () => {
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
      await new Promise((r) => setTimeout(r, 30))
    })
  }

  it('el mismo contenido con las claves en otro orden no toca el estado', async () => {
    cargar.mockResolvedValue({ valor: [], version: null })
    const { result } = montarObjetos()
    await waitFor(() => expect(cargar).toHaveBeenCalled())
    await act(async () => { await Promise.resolve() })

    act(() => result.current[1]([{ nombre: 'tomate', familia: 'verduras', estado: 'lleno' }]))
    await waitFor(() => expect(guardar).toHaveBeenCalled())

    const antes = result.current[0]
    cargar.mockResolvedValue({ valor: [{ estado: 'lleno', nombre: 'tomate', familia: 'verduras' }], version: null })
    await volverALaPestana()

    expect(result.current[0]).toBe(antes)
  })

  it('un cambio de verdad del otro dispositivo sí entra', async () => {
    cargar.mockResolvedValue({ valor: [], version: null })
    const { result } = montarObjetos()
    await waitFor(() => expect(cargar).toHaveBeenCalled())
    await act(async () => { await Promise.resolve() })

    act(() => result.current[1]([{ nombre: 'tomate', familia: 'verduras', estado: 'lleno' }]))
    await waitFor(() => expect(guardar).toHaveBeenCalled())

    cargar.mockResolvedValue({ valor: [{ estado: 'poco', nombre: 'tomate', familia: 'verduras' }], version: null })
    await volverALaPestana()

    expect(result.current[0][0].estado).toBe('poco')
  })

  it('lo que está sin guardar aquí no lo pisa el servidor', async () => {
    cargar.mockResolvedValue({ valor: [], version: null })
    let resolverGuardado: () => void = () => {}
    guardar.mockImplementation(() => new Promise<void>((r) => { resolverGuardado = r }))

    const { result } = montarObjetos()
    await waitFor(() => expect(cargar).toHaveBeenCalled())
    await act(async () => { await Promise.resolve() })

    act(() => result.current[1]([{ nombre: 'puerro', familia: 'verduras', estado: 'lleno' }]))
    await waitFor(() => expect(guardar).toHaveBeenCalled())

    cargar.mockResolvedValue({ valor: [{ estado: 'lleno', nombre: 'otra cosa', familia: 'otros' }], version: null })
    await volverALaPestana()

    expect(result.current[0][0].nombre).toBe('puerro')
    resolverGuardado()
  })
})

describe('reintentar', () => {
  it('vuelve a intentarlo y limpia el aviso si va bien', async () => {
    guardar.mockRejectedValue(new Error('sin red'))
    const { result } = await hidratado()
    act(() => result.current[1](['tomate']))
    await waitFor(() => expect(leer().fallos).toHaveLength(1))

    guardar.mockResolvedValue(undefined)
    await act(async () => { await reintentarTodo() })

    expect(leer().fallos).toEqual([])
  })

  it('sube el estado actual, no el que falló', async () => {
    guardar.mockRejectedValue(new Error('sin red'))
    const { result } = await hidratado()
    act(() => result.current[1](['tomate']))
    await waitFor(() => expect(leer().fallos).toHaveLength(1))

    act(() => result.current[1](['tomate', 'arroz']))
    await waitFor(() => expect(guardar).toHaveBeenCalledTimes(2))

    guardar.mockResolvedValue(undefined)
    await act(async () => { await reintentarTodo() })

    expect(guardar).toHaveBeenLastCalledWith(['tomate', 'arroz'], null)
    expect(leer().fallos).toEqual([])
  })

  it('si vuelve a fallar, el aviso se queda', async () => {
    guardar.mockRejectedValue(new Error('sin red'))
    const { result } = await hidratado()
    act(() => result.current[1](['tomate']))
    await waitFor(() => expect(leer().fallos).toHaveLength(1))

    await act(async () => { await reintentarTodo() })

    expect(leer().fallos).toEqual(['la despensa'])
  })
})

describe('guardado pendiente al salir de la app', () => {
  it('manda lo pendiente sin esperar al retardo cuando se oculta la pestaña', async () => {
    const { result } = await hidratado()
    act(() => result.current[1](['tomate']))

    Object.defineProperty(document, 'hidden', { value: true, configurable: true })
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })

    await waitFor(() => expect(guardar).toHaveBeenCalledWith(['tomate'], null))
    Object.defineProperty(document, 'hidden', { value: false, configurable: true })
  })

  it('no manda nada si no hay cambios pendientes', async () => {
    await hidratado()

    Object.defineProperty(document, 'hidden', { value: true, configurable: true })
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })

    expect(guardar).not.toHaveBeenCalled()
    Object.defineProperty(document, 'hidden', { value: false, configurable: true })
  })

  it('pagehide también fuerza el guardado', async () => {
    const { result } = await hidratado()
    act(() => result.current[1](['arroz']))
    act(() => { window.dispatchEvent(new Event('pagehide')) })

    await waitFor(() => expect(guardar).toHaveBeenCalledWith(['arroz'], null))
  })
})

describe('otro dispositivo escribió entretanto', () => {
  it('manda la versión leída y la que devuelve cada guardado', async () => {
    cargar.mockResolvedValue({ valor: [], version: 'v1' })
    guardar.mockResolvedValueOnce('v2')
    const { result } = await hidratado()

    act(() => result.current[1](['tomate']))
    await waitFor(() => expect(guardar).toHaveBeenCalledWith(['tomate'], 'v1'))
    act(() => result.current[1](['tomate', 'arroz']))
    await waitFor(() => expect(guardar).toHaveBeenLastCalledWith(['tomate', 'arroz'], 'v2'))
  })

  it('ante un conflicto funde los dos cambios y vuelve a subir, sin perder ninguno', async () => {
    cargar.mockResolvedValue({ valor: ['sal'], version: 'v1' })
    guardar
      .mockRejectedValueOnce(new Conflicto({ valor: ['sal', 'leche'], version: 'v2' }))
      .mockResolvedValueOnce('v3')
    const { result } = await hidratado()

    act(() => result.current[1](['sal', 'tomate']))

    await waitFor(() => expect(guardar).toHaveBeenLastCalledWith(['sal', 'leche', 'tomate'], 'v2'))
    expect(result.current[0]).toEqual(['sal', 'leche', 'tomate'])
    await waitFor(() => expect(leer().fallos).toEqual([]))
  })

  it('lo que el otro borró y aquí no se tocó desaparece', async () => {
    cargar.mockResolvedValue({ valor: ['sal', 'leche'], version: 'v1' })
    guardar
      .mockRejectedValueOnce(new Conflicto({ valor: ['sal'], version: 'v2' }))
      .mockResolvedValueOnce('v3')
    const { result } = await hidratado()

    act(() => result.current[1](['sal', 'leche', 'tomate']))

    await waitFor(() => expect(guardar).toHaveBeenLastCalledWith(['sal', 'tomate'], 'v2'))
  })
})
