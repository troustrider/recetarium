import type { ReactNode } from 'react'
import { renderHook, act, waitFor } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { Receta } from '../types/receta'

const api = vi.hoisted(() => ({
  getPlan: vi.fn().mockResolvedValue({ valor: [], version: null }),
  savePlan: vi.fn().mockResolvedValue(undefined),
  getPendientes: vi.fn().mockResolvedValue({ valor: [], version: null }),
  savePendientes: vi.fn().mockResolvedValue(undefined),
  getExtras: vi.fn().mockResolvedValue({ valor: [], version: null }),
  saveExtras: vi.fn().mockResolvedValue(undefined),
  getDespensa: vi.fn().mockResolvedValue({ valor: [], version: null }),
  saveDespensa: vi.fn().mockResolvedValue(undefined),
  getPreferencias: vi.fn().mockResolvedValue({ valor: {}, version: null }),
  savePreferencias: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('../api/estado', () => api)

function receta(id: string, nombre: string, ingredientes: Receta['ingredientes']): Receta {
  return {
    id, nombre, categoria: 'test', sabor: 'salado', tiempoPreparacion: 20,
    favorita: false, pasos: [], porciones: 1, precioPorPorcion: 2, ingredientes,
  }
}

const POLLO = receta('r1', 'Pollo al curry', [
  { nombre: 'pollo', cantidad: 200, unidad: 'g', familia: 'carnes' },
  { nombre: 'curry', cantidad: 1, unidad: 'cda', familia: 'especias' },
])
const PASTA = receta('r2', 'Pasta al pesto', [
  { nombre: 'pasta', cantidad: 100, unidad: 'g', familia: 'cereales' },
  { nombre: 'pollo', cantidad: 50, unidad: 'g', familia: 'carnes' },
])
const SOPA = receta('r3', 'Sopa de verduras', [
  { nombre: 'zanahoria', cantidad: 2, unidad: 'ud', familia: 'verduras' },
])

const CATALOGO = [POLLO, PASTA, SOPA]

vi.mock('../context/RecetasContext', () => ({
  RecetasProvider: ({ children }: { children: ReactNode }) => children,
  useRecetasContext: () => ({ recetas: CATALOGO, loading: false }),
}))

const { DespensaProvider, useDespensa } = await import('../context/DespensaContext')
const { ListaCompraProvider, useListaCompraContext } = await import('../context/ListaCompraContext')
const { PendientesPlanProvider, usePendientesPlan } = await import('../context/PendientesPlanContext')
const { PreferenciasProvider, usePreferencias } = await import('../context/PreferenciasContext')
const { PlanificadorProvider, usePlanificador } = await import('../context/PlanificadorContext')

function envoltorio({ children }: { children: ReactNode }) {
  return (
    <DespensaProvider>
      <ListaCompraProvider>
        <PendientesPlanProvider>
          <PreferenciasProvider>
            <PlanificadorProvider>{children}</PlanificadorProvider>
          </PreferenciasProvider>
        </PendientesPlanProvider>
      </ListaCompraProvider>
    </DespensaProvider>
  )
}

function montar() {
  return renderHook(
    () => ({
      plan: usePlanificador(),
      lista: useListaCompraContext(),
      pendientes: usePendientesPlan(),
      prefs: usePreferencias(),
    }),
    { wrapper: envoltorio }
  )
}

async function montarHidratado() {
  const montado = montar()
  await waitFor(() => expect(api.getPlan).toHaveBeenCalled())
  await waitFor(() => expect(api.getPendientes).toHaveBeenCalled())
  await act(async () => { await Promise.resolve() })
  return montado
}

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  api.getPlan.mockResolvedValue({ valor: [], version: null })
  api.getPendientes.mockResolvedValue({ valor: [], version: null })
  api.getExtras.mockResolvedValue({ valor: [], version: null })
  api.getDespensa.mockResolvedValue({ valor: [], version: null })
  api.getPreferencias.mockResolvedValue({ valor: {}, version: null })
})

describe('plan -> lista de la compra', () => {
  it('meter una receta en un día la selecciona en la lista', async () => {
    const { result } = await montarHidratado()
    act(() => result.current.plan.añadir('Lunes', POLLO, 2))

    await waitFor(() => expect(result.current.lista.estaSeleccionada('r1')).toBe(true))
    expect(result.current.lista.seleccionadas[0].raciones).toBe(2)
    expect(result.current.lista.listaCompra.map((i) => i.nombre)).toContain('pollo')
  })

  it('suma las raciones de la misma receta repartida en varios días', async () => {
    const { result } = await montarHidratado()
    act(() => result.current.plan.añadir('Lunes', POLLO, 2))
    act(() => result.current.plan.añadir('Jueves', POLLO, 3))

    await waitFor(() => expect(result.current.lista.seleccionadas[0].raciones).toBe(5))
    const pollo = result.current.lista.listaCompra.find((i) => i.nombre === 'pollo')
    expect(pollo?.cantidad).toBe(1000)
  })

  it('agrupa el mismo ingrediente de dos recetas distintas', async () => {
    const { result } = await montarHidratado()
    act(() => result.current.plan.añadir('Lunes', POLLO, 1))
    act(() => result.current.plan.añadir('Martes', PASTA, 1))

    await waitFor(() => expect(result.current.lista.seleccionadas).toHaveLength(2))
    const pollo = result.current.lista.listaCompra.find((i) => i.nombre === 'pollo')
    expect(pollo?.cantidad).toBe(250)
    expect(pollo?.recetas).toEqual(['Pollo al curry', 'Pasta al pesto'])
  })

  it('quitar la receta del plan la saca de la lista', async () => {
    const { result } = await montarHidratado()
    act(() => result.current.plan.añadir('Lunes', POLLO, 1))
    await waitFor(() => expect(result.current.lista.estaSeleccionada('r1')).toBe(true))

    const entradaId = result.current.plan.plan.Lunes[0].id
    act(() => result.current.plan.quitar('Lunes', entradaId))

    await waitFor(() => expect(result.current.lista.estaSeleccionada('r1')).toBe(false))
  })

  it('vaciar el plan no borra lo que el usuario había puesto a mano en la lista', async () => {
    const { result } = await montarHidratado()
    act(() => result.current.lista.toggleReceta(SOPA))
    act(() => result.current.plan.añadir('Lunes', POLLO, 1))
    await waitFor(() => expect(result.current.lista.seleccionadas).toHaveLength(2))

    act(() => result.current.plan.limpiar())

    await waitFor(() => expect(result.current.lista.estaSeleccionada('r1')).toBe(false))
    expect(result.current.lista.estaSeleccionada('r3')).toBe(true)
  })

  it('cambiar las raciones en el plan las propaga a la lista', async () => {
    const { result } = await montarHidratado()
    act(() => result.current.plan.añadir('Lunes', POLLO, 1))
    await waitFor(() => expect(result.current.lista.seleccionadas[0].raciones).toBe(1))

    const entradaId = result.current.plan.plan.Lunes[0].id
    act(() => result.current.plan.setRaciones('Lunes', entradaId, 4))

    await waitFor(() => expect(result.current.lista.seleccionadas[0].raciones).toBe(4))
  })

  it('mover una receta de día no altera la lista', async () => {
    const { result } = await montarHidratado()
    act(() => result.current.plan.añadir('Lunes', POLLO, 3))
    await waitFor(() => expect(result.current.lista.seleccionadas[0].raciones).toBe(3))

    const entradaId = result.current.plan.plan.Lunes[0].id
    act(() => result.current.plan.mover('Lunes', 'Viernes', entradaId))

    expect(result.current.plan.plan.Lunes).toHaveLength(0)
    expect(result.current.plan.plan.Viernes).toHaveLength(1)
    await waitFor(() => expect(result.current.lista.seleccionadas[0].raciones).toBe(3))
  })
})

describe('raciones y límites del plan', () => {
  it('acota las raciones del plan entre 1 y 4', async () => {
    const { result } = await montarHidratado()
    act(() => result.current.plan.añadir('Lunes', POLLO, 1))
    const entradaId = result.current.plan.plan.Lunes[0].id

    act(() => result.current.plan.setRaciones('Lunes', entradaId, 99))
    expect(result.current.plan.plan.Lunes[0].raciones).toBe(4)

    act(() => result.current.plan.setRaciones('Lunes', entradaId, 0))
    expect(result.current.plan.plan.Lunes[0].raciones).toBe(1)
  })

  it('la lista NO acota por arriba: acepta más raciones que el plan', async () => {
    const { result } = await montarHidratado()
    act(() => result.current.lista.toggleReceta(POLLO))
    act(() => result.current.lista.setRaciones('r1', 10))
    expect(result.current.lista.seleccionadas[0].raciones).toBe(10)
  })

  it('autollenar deja los siete días con una receta cada uno', async () => {
    const { result } = await montarHidratado()
    act(() => result.current.plan.autollenar(CATALOGO, 2))

    for (const dia of result.current.plan.dias) {
      expect(result.current.plan.plan[dia], dia).toHaveLength(1)
      expect(result.current.plan.plan[dia][0].raciones).toBe(2)
    }
    await waitFor(() => expect(result.current.lista.seleccionadas.length).toBeGreaterThan(0))
  })

  it('autollenar respeta lo cocinado y lo puesto a mano', async () => {
    const { result } = await montarHidratado()
    act(() => result.current.plan.añadir('Miércoles', SOPA, 1))
    act(() => result.current.plan.añadir('Lunes', POLLO, 1))
    const hecha = result.current.plan.plan['Miércoles'][0].id
    const aMano = result.current.plan.plan.Lunes[0].id
    act(() => result.current.plan.marcarCocinada('Miércoles', hecha, true))

    act(() => result.current.plan.autollenar(CATALOGO, 2))

    expect(result.current.plan.plan['Miércoles']).toHaveLength(1)
    expect(result.current.plan.plan['Miércoles'][0]).toMatchObject({
      id: hecha, raciones: 1, cocinada: true,
    })
    expect(result.current.plan.plan.Lunes).toHaveLength(1)
    expect(result.current.plan.plan.Lunes[0]).toMatchObject({ id: aMano, raciones: 1 })
    expect(result.current.plan.plan.Lunes[0].auto).toBeUndefined()
    // Lo puesto a mano no se vuelve a proponer en otro día.
    const resto = result.current.plan.dias
      .filter((d) => d !== 'Lunes')
      .flatMap((d) => result.current.plan.plan[d])
    expect(resto.some((e) => e.receta.id === POLLO.id)).toBe(false)
  })

  it('volver a pulsar solo rehace lo que puso la pasada anterior', async () => {
    const { result } = await montarHidratado()
    act(() => result.current.plan.añadir('Jueves', SOPA, 3))
    const aMano = result.current.plan.plan.Jueves[0].id

    act(() => result.current.plan.autollenar(CATALOGO, 2))
    const puestas = result.current.plan.dias.flatMap((d) => result.current.plan.plan[d])
    expect(puestas).toHaveLength(7)
    expect(puestas.filter((e) => e.auto)).toHaveLength(6)

    act(() => result.current.plan.autollenar(CATALOGO, 2))
    expect(result.current.plan.plan.Jueves).toHaveLength(1)
    expect(result.current.plan.plan.Jueves[0]).toMatchObject({ id: aMano, raciones: 3 })
    expect(result.current.plan.dias.flatMap((d) => result.current.plan.plan[d])).toHaveLength(7)
  })

  it('mover un plato de la auto-semana lo fija', async () => {
    const { result } = await montarHidratado()
    act(() => result.current.plan.autollenar(CATALOGO, 2))
    const movida = result.current.plan.plan.Lunes[0]
    act(() => result.current.plan.mover('Lunes', 'Martes', movida.id))
    expect(result.current.plan.plan.Martes.find((e) => e.id === movida.id)?.auto).toBeUndefined()

    act(() => result.current.plan.autollenar(CATALOGO, 2))
    expect(result.current.plan.plan.Martes.some((e) => e.id === movida.id)).toBe(true)
  })

  it('cambiar raciones o guarnición de un plato de la auto-semana lo fija', async () => {
    const conGuarniciones = {
      ...receta('r7', 'Pollo asado', [{ nombre: 'pollo', cantidad: 200, unidad: 'g', familia: 'carnes' }]),
      guarniciones: [
        { id: 'patata', nombre: 'Patata', aporta: [], ingredientes: [{ nombre: 'patata', cantidad: 1, unidad: 'ud', familia: 'verduras' }], pasos: [] },
        { id: 'arroz', nombre: 'Arroz', aporta: [], ingredientes: [{ nombre: 'arroz', cantidad: 80, unidad: 'g', familia: 'cereales' }], pasos: [] },
      ],
    }
    const catalogo = [...CATALOGO, conGuarniciones]
    const { result } = await montarHidratado()
    act(() => result.current.plan.autollenar(catalogo, 2))

    const conRaciones = result.current.plan.plan.Lunes[0]
    const conGuarnicion = result.current.plan.plan.Martes[0]
    act(() => result.current.plan.setRaciones('Lunes', conRaciones.id, 3))
    act(() => result.current.plan.setGuarnicionPlan('Martes', conGuarnicion.id, undefined))

    act(() => result.current.plan.autollenar(catalogo, 2))
    expect(result.current.plan.plan.Lunes.find((e) => e.id === conRaciones.id)).toMatchObject({ raciones: 3 })
    const martes = result.current.plan.plan.Martes.find((e) => e.id === conGuarnicion.id)
    expect(martes).toBeDefined()
    expect(martes?.guarnicionId).toBeUndefined()
  })

  it('la marca de la auto-semana se guarda y vuelve del backend', async () => {
    api.getPlan.mockResolvedValue({ valor: [
      { dia: 'Lunes', recetaId: 'r1', raciones: 2, auto: true },
      { dia: 'Martes', recetaId: 'r2', raciones: 2 },
    ], version: null })
    const { result } = await montarHidratado()
    await waitFor(() => expect(result.current.plan.plan.Lunes).toHaveLength(1))
    expect(result.current.plan.plan.Lunes[0].auto).toBe(true)
    expect(result.current.plan.plan.Martes[0].auto).toBeUndefined()

    act(() => result.current.plan.añadir('Miércoles', SOPA, 1))
    await waitFor(() => expect(api.savePlan).toHaveBeenCalled(), { timeout: 3000 })
    const guardado = api.savePlan.mock.calls.at(-1)![0]
    expect(guardado.find((e: { dia: string }) => e.dia === 'Lunes')).toMatchObject({ auto: true })
    expect(guardado.find((e: { dia: string }) => e.dia === 'Martes').auto).toBeUndefined()
  })

  it('autollenar no vuelve a proponer la receta que ya está hecha', async () => {
    const { result } = await montarHidratado()
    act(() => result.current.plan.añadir('Martes', SOPA, 1))
    const hecha = result.current.plan.plan.Martes[0].id
    act(() => result.current.plan.marcarCocinada('Martes', hecha, true))

    act(() => result.current.plan.autollenar(CATALOGO, 2))

    const resto = result.current.plan.dias
      .filter((d) => d !== 'Martes')
      .flatMap((d) => result.current.plan.plan[d])
    expect(resto).toHaveLength(6)
    expect(resto.some((e) => e.receta.id === SOPA.id)).toBe(false)
  })

  it('autollenar sin recetas no toca el plan', async () => {
    const { result } = await montarHidratado()
    act(() => result.current.plan.añadir('Lunes', POLLO, 1))
    act(() => result.current.plan.autollenar([], 2))
    expect(result.current.plan.plan.Lunes).toHaveLength(1)
  })
})

describe('pendientes de planificar', () => {
  it('una receta comprada deja de estar pendiente al entrar en el plan', async () => {
    const { result } = await montarHidratado()
    act(() => result.current.pendientes.marcarPendientes([{ receta: POLLO, raciones: 2 }]))
    await waitFor(() => expect(result.current.pendientes.pendientes).toHaveLength(1))

    act(() => result.current.plan.añadir('Miércoles', POLLO, 2))

    await waitFor(() => expect(result.current.pendientes.pendientes).toHaveLength(0))
  })

  it('planificar otra receta no descuenta la pendiente', async () => {
    const { result } = await montarHidratado()
    act(() => result.current.pendientes.marcarPendientes([{ receta: POLLO, raciones: 2 }]))
    await waitFor(() => expect(result.current.pendientes.pendientes).toHaveLength(1))

    act(() => result.current.plan.añadir('Miércoles', SOPA, 1))

    await waitFor(() => expect(result.current.plan.plan['Miércoles']).toHaveLength(1))
    expect(result.current.pendientes.pendientes).toHaveLength(1)
  })

  it('no duplica una pendiente ya marcada', async () => {
    const { result } = await montarHidratado()
    act(() => result.current.pendientes.marcarPendientes([{ receta: POLLO, raciones: 2 }]))
    act(() => result.current.pendientes.marcarPendientes([{ receta: POLLO, raciones: 4 }]))
    await waitFor(() => expect(result.current.pendientes.pendientes).toHaveLength(1))
    expect(result.current.pendientes.pendientes[0].raciones).toBe(2)
  })
})

describe('platos ya cocinados', () => {
  it('marcar una receta como hecha la saca de la lista de la compra', async () => {
    const { result } = await montarHidratado()
    act(() => result.current.plan.añadir('Lunes', POLLO, 2))
    await waitFor(() => expect(result.current.lista.estaSeleccionada('r1')).toBe(true))

    const entradaId = result.current.plan.plan.Lunes[0].id
    act(() => result.current.plan.marcarCocinada('Lunes', entradaId, true))

    await waitFor(() => expect(result.current.lista.estaSeleccionada('r1')).toBe(false))
    expect(result.current.plan.plan.Lunes[0].cocinada).toBe(true)
  })

  it('deshacerlo la devuelve a la lista', async () => {
    const { result } = await montarHidratado()
    act(() => result.current.plan.añadir('Lunes', POLLO, 2))
    const entradaId = result.current.plan.plan.Lunes[0].id

    act(() => result.current.plan.marcarCocinada('Lunes', entradaId, true))
    await waitFor(() => expect(result.current.lista.estaSeleccionada('r1')).toBe(false))

    act(() => result.current.plan.marcarCocinada('Lunes', entradaId, false))
    await waitFor(() => expect(result.current.lista.estaSeleccionada('r1')).toBe(true))
  })

  it('lo cocinado se guarda y vuelve del backend', async () => {
    api.getPlan.mockResolvedValue({ valor: [{ dia: 'Lunes', recetaId: 'r1', raciones: 2, cocinada: true }], version: null })
    const { result } = montar()

    await waitFor(() => expect(result.current.plan.plan.Lunes).toHaveLength(1))
    expect(result.current.plan.plan.Lunes[0].cocinada).toBe(true)

    act(() => result.current.plan.marcarCocinada('Lunes', result.current.plan.plan.Lunes[0].id, false))
    await waitFor(() => expect(api.savePlan).toHaveBeenCalledTimes(1), { timeout: 3000 })
    expect(api.savePlan).toHaveBeenCalledWith([{ dia: 'Lunes', recetaId: 'r1', raciones: 2, momento: 'cena' }], null)
  })

  it('consumir vacía lo gastado y rebaja lo que sobra', async () => {
    api.getDespensa.mockResolvedValue({ valor: [
      { nombre: 'pollo', familia: 'carnes', estado: 'lleno', cantidad: 800, unidad: 'g' },
      { nombre: 'curry', familia: 'especias', estado: 'lleno' },
    ], version: null })
    const { result } = renderHook(() => useDespensa(), { wrapper: envoltorio })
    await waitFor(() => expect(result.current.despensa).toHaveLength(2))

    act(() =>
      result.current.consumir([
        { nombre: 'pollo', familia: 'carnes', usadoPor: ['pollo'], accion: 'restar', cantidad: 600, unidad: 'g' },
        { nombre: 'curry', familia: 'especias', usadoPor: ['curry'], accion: 'quitar' },
      ])
    )

    expect(result.current.despensa).toHaveLength(1)
    expect(result.current.despensa[0]).toMatchObject({ nombre: 'pollo', cantidad: 600, unidad: 'g' })
  })
})

describe('hidratación del plan desde el backend', () => {
  it('rehidrata por id contra el catálogo', async () => {
    api.getPlan.mockResolvedValue({ valor: [
      { dia: 'Lunes', recetaId: 'r1', raciones: 2 },
      { dia: 'Domingo', recetaId: 'r3', raciones: 1 },
    ], version: null })
    const { result } = montar()

    await waitFor(() => expect(result.current.plan.plan.Lunes).toHaveLength(1))
    expect(result.current.plan.plan.Lunes[0].receta.nombre).toBe('Pollo al curry')
    expect(result.current.plan.plan.Domingo[0].raciones).toBe(1)
  })

  it('descarta las entradas cuya receta ya no existe', async () => {
    api.getPlan.mockResolvedValue({ valor: [
      { dia: 'Lunes', recetaId: 'r1', raciones: 1 },
      { dia: 'Martes', recetaId: 'receta-borrada', raciones: 1 },
    ], version: null })
    const { result } = montar()

    await waitFor(() => expect(result.current.plan.plan.Lunes).toHaveLength(1))
    expect(result.current.plan.plan.Martes).toHaveLength(0)
  })

  it('descarta los días que no son del catálogo de días', async () => {
    api.getPlan.mockResolvedValue({ valor: [{ dia: 'Lundi', recetaId: 'r1', raciones: 1 }], version: null })
    const { result } = montar()

    await waitFor(() => expect(api.getPlan).toHaveBeenCalled())
    for (const dia of result.current.plan.dias) expect(result.current.plan.plan[dia]).toHaveLength(0)
  })

  it('hidratar no dispara un guardado de vuelta', async () => {
    api.getPlan.mockResolvedValue({ valor: [{ dia: 'Lunes', recetaId: 'r1', raciones: 2 }], version: null })
    const { result } = montar()

    await waitFor(() => expect(result.current.plan.plan.Lunes).toHaveLength(1))
    await new Promise((r) => setTimeout(r, 1000))
    expect(api.savePlan).not.toHaveBeenCalled()
  })

  it('un cambio posterior sí se guarda, con debounce', async () => {
    const { result } = montar()
    await waitFor(() => expect(api.getPlan).toHaveBeenCalled())

    act(() => result.current.plan.añadir('Lunes', POLLO, 1))
    expect(api.savePlan).not.toHaveBeenCalled()

    await waitFor(() => expect(api.savePlan).toHaveBeenCalledTimes(1), { timeout: 3000 })
    expect(api.savePlan).toHaveBeenCalledWith([{ dia: 'Lunes', recetaId: 'r1', raciones: 1, momento: 'cena' }], null)
  })

  it('una ráfaga de cambios colapsa en un solo guardado', async () => {
    const { result } = montar()
    await waitFor(() => expect(api.getPlan).toHaveBeenCalled())

    act(() => result.current.plan.añadir('Lunes', POLLO, 1))
    act(() => result.current.plan.añadir('Martes', PASTA, 1))
    act(() => result.current.plan.añadir('Jueves', SOPA, 1))

    await waitFor(() => expect(api.savePlan).toHaveBeenCalledTimes(1), { timeout: 3000 })
    expect(api.savePlan.mock.calls[0][0]).toHaveLength(3)
  })

  it('si el backend falla, la app sigue con el plan vacío', async () => {
    api.getPlan.mockRejectedValue(new Error('sin red'))
    const { result } = montar()

    await waitFor(() => expect(api.getPlan).toHaveBeenCalled())
    expect(result.current.plan.plan.Lunes).toHaveLength(0)

    act(() => result.current.plan.añadir('Lunes', POLLO, 1))
    expect(result.current.plan.plan.Lunes).toHaveLength(1)
  })
})

describe('la hidratación no pisa lo que el usuario hizo mientras cargaba', () => {
  it('lo añadido al plan antes de que responda el backend se conserva y se sube', async () => {
    let responder: (r: { valor: unknown[]; version: null }) => void = () => {}
    api.getPlan.mockReturnValue(new Promise((resolve) => { responder = resolve as typeof responder }))

    const { result } = montar()
    act(() => result.current.plan.añadir('Lunes', POLLO, 2))
    expect(result.current.plan.plan.Lunes).toHaveLength(1)

    await act(async () => { responder({ valor: [{ dia: 'Jueves', recetaId: 'r3', raciones: 1 }], version: null }); await Promise.resolve() })

    expect(result.current.plan.plan.Lunes).toHaveLength(1)
    expect(result.current.plan.plan.Jueves).toHaveLength(0)
    expect(api.savePlan).toHaveBeenCalledWith([{ dia: 'Lunes', recetaId: 'r1', raciones: 2, momento: 'cena' }], null)
  })

  it('una receta marcada como comprada antes de la respuesta se conserva', async () => {
    let responder: (r: { valor: unknown[]; version: null }) => void = () => {}
    api.getPendientes.mockReturnValue(new Promise((resolve) => { responder = resolve as typeof responder }))

    const { result } = montar()
    act(() => result.current.pendientes.marcarPendientes([{ receta: POLLO, raciones: 2 }]))
    expect(result.current.pendientes.pendientes).toHaveLength(1)

    await act(async () => { responder({ valor: [], version: null }); await Promise.resolve() })

    expect(result.current.pendientes.pendientes).toHaveLength(1)
    expect(api.savePendientes).toHaveBeenCalledWith([{ recetaId: 'r1', raciones: 2 }], null)
  })

  it('en la despensa pasa lo mismo', async () => {
    let responder: (items: unknown[]) => void = () => {}
    api.getDespensa.mockReturnValue(new Promise((resolve) => { responder = resolve as typeof responder }))

    const { result } = renderHook(() => useDespensa(), { wrapper: envoltorio })
    act(() => result.current.añadir('tomate', 'verduras'))
    expect(result.current.despensa).toHaveLength(1)

    await act(async () => {
      responder([{ nombre: 'arroz', familia: 'cereales', estado: 'lleno' }])
      await Promise.resolve()
    })

    expect(result.current.despensa.map((i) => i.nombre)).toEqual(['tomate'])
    expect(api.saveDespensa).toHaveBeenCalled()
  })

  it('sin cambios locales, la respuesta del backend sigue mandando', async () => {
    api.getPlan.mockResolvedValue({ valor: [{ dia: 'Martes', recetaId: 'r2', raciones: 1 }], version: null })
    const { result } = await montarHidratado()
    expect(result.current.plan.plan.Martes).toHaveLength(1)
    expect(api.savePlan).not.toHaveBeenCalled()
  })
})

const DESAYUNO_1 = { ...receta('d1', 'Tostada con huevo', [{ nombre: 'huevos', cantidad: 2, unidad: 'ud', familia: 'huevos' }]), tipo: 'desayuno' as const }
const DESAYUNO_2 = { ...receta('d2', 'Avena con fruta', [{ nombre: 'avena', cantidad: 80, unidad: 'g', familia: 'cereales' }]), tipo: 'desayuno' as const }
const DESAYUNO_3 = { ...receta('d3', 'Yogur con nueces', [{ nombre: 'yogur', cantidad: 200, unidad: 'g', familia: 'lácteos' }]), tipo: 'desayuno' as const }

const LENTA = { ...receta('r4', 'Cocido de domingo', [{ nombre: 'garbanzos', cantidad: 300, unidad: 'g', familia: 'legumbres' }]), tipoPreparacion: undefined, tiempoPreparacion: 120 }
const SIN_GLUTEN = { ...receta('r5', 'Ensalada de arroz', [{ nombre: 'arroz', cantidad: 200, unidad: 'g', familia: 'cereales' }]), sinGluten: true }

describe('desayunos en la auto-semana', () => {
  const catalogo = [...CATALOGO, DESAYUNO_1, DESAYUNO_2, DESAYUNO_3]

  it('mete los tres desayunos de por defecto, repartidos por la semana', async () => {
    const { result } = await montarHidratado()
    let informe!: ReturnType<typeof result.current.plan.autollenar>
    act(() => { informe = result.current.plan.autollenar(catalogo, 2) })

    expect(informe.desayunos).toBe(3)
    const conDesayuno = result.current.plan.dias.filter((d) =>
      result.current.plan.plan[d].some((e) => e.receta.tipo === 'desayuno')
    )
    expect(conDesayuno).toHaveLength(3)
    // Repartidos, no tres días seguidos.
    const indices = conDesayuno.map((d) => result.current.plan.dias.indexOf(d))
    expect(indices[1] - indices[0]).toBeGreaterThan(1)
  })

  it('el desayuno va antes que la cena en el día', async () => {
    const { result } = await montarHidratado()
    act(() => { result.current.plan.autollenar(catalogo, 2) })

    for (const dia of result.current.plan.dias) {
      const entradas = result.current.plan.plan[dia]
      if (entradas.length < 2) continue
      expect(entradas[0].receta.tipo).toBe('desayuno')
    }
  })

  it('ningún día se queda sin principal por meter desayunos', async () => {
    const { result } = await montarHidratado()
    act(() => { result.current.plan.autollenar(catalogo, 2) })

    for (const dia of result.current.plan.dias) {
      const principales = result.current.plan.plan[dia].filter((e) => e.receta.tipo !== 'desayuno')
      expect(principales.length, dia).toBe(1)
    }
  })

  it('a cero desayunos, la semana es solo de principales', async () => {
    const { result } = await montarHidratado()
    act(() => result.current.prefs.setHuecos('desayunos', 0))
    let informe!: ReturnType<typeof result.current.plan.autollenar>
    act(() => { informe = result.current.plan.autollenar(catalogo, 2) })

    expect(informe.desayunos).toBe(0)
    const desayunos = result.current.plan.dias.flatMap((d) =>
      result.current.plan.plan[d].filter((e) => e.receta.tipo === 'desayuno')
    )
    expect(desayunos).toHaveLength(0)
  })

  it('un desayuno ya cocinado cuenta para el cupo y no se toca', async () => {
    const { result } = await montarHidratado()
    act(() => result.current.plan.añadir('Viernes', DESAYUNO_1, 2))
    const hecha = result.current.plan.plan.Viernes[0].id
    act(() => result.current.plan.marcarCocinada('Viernes', hecha, true))

    let informe!: ReturnType<typeof result.current.plan.autollenar>
    act(() => { informe = result.current.plan.autollenar(catalogo, 2) })

    expect(informe.desayunos).toBe(2)
    expect(result.current.plan.plan.Viernes.some((e) => e.id === hecha)).toBe(true)
    const total = result.current.plan.dias.flatMap((d) =>
      result.current.plan.plan[d].filter((e) => e.receta.tipo === 'desayuno')
    )
    expect(total).toHaveLength(3)
  })
})

describe('momentos del día', () => {
  const catalogo = [...CATALOGO, DESAYUNO_1, DESAYUNO_2, DESAYUNO_3]

  // Diez huecos de principal (siete cenas y tres comidas) piden diez platos
  // distintos: con el catálogo mínimo de tres, lo que se mide es la repetición
  // y no el reparto.
  const surtido = [
    ...Array.from({ length: 12 }, (_, i) =>
      receta(`p${i}`, `Principal ${i}`, [{ nombre: 'pollo', cantidad: 200, unidad: 'g', familia: 'carnes' }])
    ),
    DESAYUNO_1, DESAYUNO_2, DESAYUNO_3,
  ]

  it('lo que se añade sin decir momento cae donde toca por su tipo', async () => {
    const { result } = await montarHidratado()
    act(() => result.current.plan.añadir('Lunes', POLLO, 2))
    act(() => result.current.plan.añadir('Lunes', DESAYUNO_1, 2))

    const porReceta = new Map(result.current.plan.plan.Lunes.map((e) => [e.receta.id, e.momento]))
    expect(porReceta.get('r1')).toBe('cena')
    expect(porReceta.get('d1')).toBe('desayuno')
  })

  it('un plan guardado sin momento se lee como se leía antes: todo cenas', async () => {
    api.getPlan.mockResolvedValue({ valor: [
      { dia: 'Lunes', recetaId: 'r1', raciones: 2 },
      { dia: 'Martes', recetaId: 'r2', raciones: 2 },
    ], version: null })
    const { result } = await montarHidratado()

    expect(result.current.plan.plan.Lunes[0].momento).toBe('cena')
    expect(result.current.plan.plan.Martes[0].momento).toBe('cena')
  })

  it('cambiar el momento de una entrada la recoloca en el día', async () => {
    const { result } = await montarHidratado()
    act(() => result.current.plan.añadir('Lunes', POLLO, 2))
    act(() => result.current.plan.añadir('Lunes', PASTA, 2, 'comida'))
    expect(result.current.plan.plan.Lunes.map((e) => e.receta.id)).toEqual(['r2', 'r1'])

    const pasta = result.current.plan.plan.Lunes.find((e) => e.receta.id === 'r2')!.id
    act(() => result.current.plan.setMomento('Lunes', pasta, 'desayuno'))

    expect(result.current.plan.plan.Lunes.map((e) => e.momento)).toEqual(['desayuno', 'cena'])
  })

  it('a cero comidas la auto-semana solo reparte cenas y desayunos', async () => {
    const { result } = await montarHidratado()
    let informe!: ReturnType<typeof result.current.plan.autollenar>
    act(() => { informe = result.current.plan.autollenar(catalogo, 2) })

    expect(informe.comidas).toBe(0)
    expect(informe.cenas).toBe(7)
  })

  it('con comidas puestas reparte los dos huecos, sin repetir plato el mismo día', async () => {
    const { result } = await montarHidratado()
    act(() => result.current.prefs.setHuecos('comidas', 3))

    let informe!: ReturnType<typeof result.current.plan.autollenar>
    act(() => { informe = result.current.plan.autollenar(surtido, 2) })

    expect(informe.comidas).toBe(3)
    expect(informe.cenas).toBe(7)

    const conComida = result.current.plan.dias.filter((d) =>
      result.current.plan.plan[d].some((e) => e.momento === 'comida')
    )
    expect(conComida).toHaveLength(3)
    // Repartidas por la semana, no tres días seguidos.
    const indices = conComida.map((d) => result.current.plan.dias.indexOf(d))
    expect(indices[1] - indices[0]).toBeGreaterThan(1)

    for (const dia of result.current.plan.dias) {
      const ids = result.current.plan.plan[dia].map((e) => e.receta.id)
      expect(new Set(ids).size, dia).toBe(ids.length)
    }
  })

  it('las cenas también se ajustan por días, y los días sin cena se quedan libres', async () => {
    const { result } = await montarHidratado()
    act(() => result.current.prefs.setHuecos('cenas', 4))

    let informe!: ReturnType<typeof result.current.plan.autollenar>
    act(() => { informe = result.current.plan.autollenar(catalogo, 2) })

    expect(informe.cenas).toBe(4)
    const conCena = result.current.plan.dias.filter((d) =>
      result.current.plan.plan[d].some((e) => e.momento === 'cena')
    )
    expect(conCena).toHaveLength(4)
  })

  it('sin cenas ni comidas la auto-semana solo pone desayunos', async () => {
    const { result } = await montarHidratado()
    act(() => result.current.prefs.setHuecos('cenas', 0))

    let informe!: ReturnType<typeof result.current.plan.autollenar>
    act(() => { informe = result.current.plan.autollenar(catalogo, 2) })

    expect(informe.cenas).toBe(0)
    expect(informe.comidas).toBe(0)
    expect(informe.desayunos).toBeGreaterThan(0)
  })

  it('una comida ya cocinada cuenta para el cupo y deja su día en paz', async () => {
    const { result } = await montarHidratado()
    act(() => result.current.prefs.setHuecos('comidas', 2))
    act(() => result.current.plan.añadir('Jueves', PASTA, 2, 'comida'))
    const hecha = result.current.plan.plan.Jueves[0].id
    act(() => result.current.plan.marcarCocinada('Jueves', hecha, true))

    let informe!: ReturnType<typeof result.current.plan.autollenar>
    act(() => { informe = result.current.plan.autollenar(catalogo, 2) })

    expect(informe.comidas).toBe(1)
    expect(result.current.plan.plan.Jueves.some((e) => e.id === hecha)).toBe(true)
    const comidas = result.current.plan.dias.flatMap((d) =>
      result.current.plan.plan[d].filter((e) => e.momento === 'comida')
    )
    expect(comidas).toHaveLength(2)
  })

  it('el día se ordena desayuno, comida y cena', async () => {
    const { result } = await montarHidratado()
    act(() => result.current.prefs.setHuecos('comidas', 7))
    act(() => { result.current.plan.autollenar(catalogo, 2) })

    const orden = { desayuno: 0, comida: 1, cena: 2 }
    for (const dia of result.current.plan.dias) {
      const puestos = result.current.plan.plan[dia].map((e) => orden[e.momento!])
      expect(puestos, dia).toEqual([...puestos].sort((a, b) => a - b))
    }
  })
})

describe('límites duros de la auto-semana', () => {
  it('el tiempo máximo deja fuera al plato lento', async () => {
    const { result } = await montarHidratado()
    act(() => result.current.prefs.setLimites({ tiempoMax: 30, tiempoMaxFinde: 30 }))
    act(() => { result.current.plan.autollenar([...CATALOGO, LENTA], 2) })

    const puestas = result.current.plan.dias.flatMap((d) => result.current.plan.plan[d])
    expect(puestas.some((e) => e.receta.id === 'r4')).toBe(false)
  })

  it('si el tiempo deja el catálogo sin platos para la semana, lo ensancha y lo dice', async () => {
    const { result } = await montarHidratado()
    act(() => result.current.prefs.setLimites({ tiempoMax: 5, tiempoMaxFinde: 5 }))

    let informe!: ReturnType<typeof result.current.plan.autollenar>
    act(() => { informe = result.current.plan.autollenar(CATALOGO, 2) })

    expect(informe.tiempoEnsanchado).toBe(true)
    expect(informe.cenas).toBe(7)
  })

  it('la dieta no se ensancha aunque no dé para la semana: antes menos días que un plato con carne', async () => {
    const { result } = await montarHidratado()
    act(() => result.current.prefs.setLimites({ dieta: 'vegetariana' }))

    let informe!: ReturnType<typeof result.current.plan.autollenar>
    act(() => { informe = result.current.plan.autollenar(CATALOGO, 2) })

    // Ninguna receta del catálogo de prueba trae ficha apto, así que no se puede
    // afirmar de ninguna: la semana se queda vacía en vez de colar carne.
    expect(informe.cenas).toBe(0)
    // Siete cenas y tres desayunos sin una sola candidata.
    expect(informe.huecosVacios).toBe(10)
    const puestas = result.current.plan.dias.flatMap((d) => result.current.plan.plan[d])
    expect(puestas).toHaveLength(0)
  })

  it('sin gluten solo deja pasar lo que consta como sin gluten', async () => {
    const { result } = await montarHidratado()
    act(() => result.current.prefs.setLimites({ sinGluten: true }))
    act(() => { result.current.plan.autollenar([...CATALOGO, SIN_GLUTEN], 2) })

    const puestas = result.current.plan.dias.flatMap((d) => result.current.plan.plan[d])
    expect(puestas.every((e) => e.receta.id === 'r5')).toBe(true)
  })

  it('un ingrediente vetado saca a la receta que lo lleva', async () => {
    const { result } = await montarHidratado()
    act(() => result.current.prefs.setLimites({ vetados: ['pollo'] }))
    act(() => { result.current.plan.autollenar(CATALOGO, 2) })

    const puestas = result.current.plan.dias.flatMap((d) => result.current.plan.plan[d])
    expect(puestas.some((e) => e.receta.id === 'r1' || e.receta.id === 'r2')).toBe(false)
    expect(puestas.every((e) => e.receta.id === 'r3')).toBe(true)
  })

  it('el vetado tampoco entra por la guarnición que se enciende', async () => {
    const conPita = {
      ...receta('r6', 'Kebab de garbanzos', [{ nombre: 'garbanzos', cantidad: 200, unidad: 'g', familia: 'legumbres' }]),
      guarniciones: [
        { id: 'pita', nombre: 'Pan de pita', aporta: [], ingredientes: [{ nombre: 'pan de pita', cantidad: 1, unidad: 'ud', familia: 'panaderia' }], pasos: [] },
        { id: 'ensalada', nombre: 'Ensalada', aporta: [], ingredientes: [{ nombre: 'lechuga', cantidad: 1, unidad: 'ud', familia: 'verduras' }], pasos: [] },
      ],
    }
    const { result } = await montarHidratado()
    act(() => result.current.prefs.setLimites({ vetados: ['pan'] }))
    act(() => { result.current.plan.autollenar([conPita], 2) })

    const puestas = result.current.plan.dias.flatMap((d) => result.current.plan.plan[d])
    expect(puestas.length).toBeGreaterThan(0)
    expect(puestas.every((e) => e.guarnicionId === 'ensalada')).toBe(true)
  })
})

describe('aviso de cena ensanchada', () => {
  it('no avisa si todas las cenas puestas caben de noche, aunque haya tenido que repetir', async () => {
    const { result } = await montarHidratado()
    let informe!: ReturnType<typeof result.current.plan.autollenar>
    act(() => { informe = result.current.plan.autollenar(CATALOGO, 2) })
    expect(informe.cenas).toBe(7)
    expect(informe.cenaEnsanchada).toBe(false)
  })

  it('avisa cuando una cena puesta se pasa del tope de la noche', async () => {
    const contundente = { ...receta('r8', 'Cocido', [{ nombre: 'garbanzos', cantidad: 300, unidad: 'g', familia: 'legumbres' }]), calorias: 1400 }
    const { result } = await montarHidratado()
    let informe!: ReturnType<typeof result.current.plan.autollenar>
    act(() => { informe = result.current.plan.autollenar([...CATALOGO, contundente], 2) })
    const puesta = result.current.plan.dias.flatMap((d) => result.current.plan.plan[d]).some((e) => e.receta.id === 'r8')
    expect(puesta).toBe(true)
    expect(informe.cenaEnsanchada).toBe(true)
  })
})

describe('la semana recuerda lo que quitaste', () => {
  const AMPLIO = Array.from({ length: 14 }, (_, i) =>
    receta(`a${i}`, `Plato ${i}`, [{ nombre: `verdura ${i}`, cantidad: 100, unidad: 'g', familia: 'verduras' }])
  )

  it('quitar un plato a mano y rehacer la semana no lo devuelve', async () => {
    const { result } = await montarHidratado()
    act(() => { result.current.plan.autollenar(AMPLIO, 2) })

    const quitada = result.current.plan.plan.Lunes[0]
    act(() => result.current.plan.quitar('Lunes', quitada.id))
    act(() => { result.current.plan.autollenar(AMPLIO, 2) })

    const puestas = result.current.plan.dias.flatMap((d) => result.current.plan.plan[d])
    expect(puestas.some((e) => e.receta.id === quitada.receta.id)).toBe(false)
  })
})

describe('tiempo y compradas en la auto-semana', () => {
  const lento = (id: string) => ({ ...receta(id, `Guiso ${id}`, [{ nombre: `carne ${id}`, cantidad: 200, unidad: 'g', familia: 'carnes' }]), tiempoPreparacion: 60 })
  const rapido = (id: string, tipo?: 'desayuno') => ({ ...receta(id, `Rápido ${id}`, [{ nombre: `cosa ${id}`, cantidad: 1, unidad: 'ud', familia: 'verduras' }]), tiempoPreparacion: 15, ...(tipo ? { tipo } : {}) })

  it('el desayuno de entre semana respeta el tope de tiempo', async () => {
    const catalogo = [
      ...CATALOGO,
      ...['a', 'b', 'c', 'd', 'e'].map((id) => rapido(`dr-${id}`, 'desayuno')),
      { ...lento('dl-1'), tipo: 'desayuno' as const },
      { ...lento('dl-2'), tipo: 'desayuno' as const },
    ]
    const { result } = await montarHidratado()
    act(() => result.current.prefs.setHuecos('desayunos', 7))
    act(() => result.current.prefs.setLimites({ tiempoMax: 20 }))
    act(() => { result.current.plan.autollenar(catalogo, 2) })

    for (const dia of ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'] as const) {
      const desayuno = result.current.plan.plan[dia].find((e) => e.receta.tipo === 'desayuno')
      expect(desayuno?.receta.tiempoPreparacion, dia).toBeLessThanOrEqual(20)
    }
  })

  it('quita el tope solo en los días que hace falta', async () => {
    // Cinco días de entre semana y solo tres platos rápidos: faltan dos, no cinco.
    const catalogo = [rapido('p1'), rapido('p2'), rapido('p3'), lento('l1'), lento('l2'), lento('l3'), lento('l4')]
    const { result } = await montarHidratado()
    act(() => result.current.prefs.setHuecos('desayunos', 0))
    act(() => result.current.prefs.setLimites({ tiempoMax: 20 }))
    let informe!: ReturnType<typeof result.current.plan.autollenar>
    act(() => { informe = result.current.plan.autollenar(catalogo, 2) })

    const entreSemana = (['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'] as const)
      .flatMap((d) => result.current.plan.plan[d])
    expect(entreSemana.filter((e) => e.receta.tiempoPreparacion > 20).length).toBeLessThanOrEqual(2)
    const todas = result.current.plan.dias.flatMap((d) => result.current.plan.plan[d])
    expect(new Set(todas.map((e) => e.receta.id)).size).toBe(7)
    expect(informe.repetidos).toBe(0)
  })

  it('no avisa de tiempo ensanchado si todo cabe en el tope', async () => {
    const { result } = await montarHidratado()
    act(() => result.current.prefs.setLimites({ tiempoMax: 30 }))
    let informe!: ReturnType<typeof result.current.plan.autollenar>
    act(() => { informe = result.current.plan.autollenar(CATALOGO, 2) })
    expect(informe.tiempoEnsanchado).toBe(false)
  })

  it('mete primero lo comprado, con sus raciones, y lo deja fijado', async () => {
    const catalogo = [...CATALOGO, rapido('p1'), rapido('p2'), rapido('p3'), rapido('p4'), rapido('p5')]
    const { result } = await montarHidratado()
    act(() => result.current.pendientes.marcarPendientes([{ receta: SOPA, raciones: 3 }]))
    let informe!: ReturnType<typeof result.current.plan.autollenar>
    act(() => { informe = result.current.plan.autollenar(catalogo, 2) })

    const sopa = result.current.plan.dias.flatMap((d) => result.current.plan.plan[d]).find((e) => e.receta.id === SOPA.id)
    expect(sopa).toMatchObject({ raciones: 3 })
    expect(sopa?.auto).toBeUndefined()
    expect(informe.compradas).toBe(1)
    await waitFor(() => expect(result.current.pendientes.pendientes).toHaveLength(0))

    act(() => { result.current.plan.autollenar(catalogo, 2) })
    const tras = result.current.plan.dias.flatMap((d) => result.current.plan.plan[d])
    expect(tras.filter((e) => e.receta.id === SOPA.id)).toHaveLength(1)
  })
})
