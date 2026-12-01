import { apiFetch, jsonBody } from './http'
import type { Ingrediente } from '../types/receta'
import type { Preferencias } from '../types/preferencias'
import type { Momento } from '../utils/momentos'

export interface EntradaPlanDTO {
  dia: string
  recetaId: string
  raciones: number
  cocinada?: boolean
  /** Lo puso la auto-semana y nadie lo ha fijado: volver a pulsar lo sustituye. */
  auto?: boolean
  /** Guarnición encendida en ese hueco. */
  guarnicionId?: string
  /** Planes anteriores al catálogo: sí o no, sin decir cuál. Se lee como "la recomendada". */
  conGuarnicion?: boolean
  /** Desayuno, comida o cena. Falta en los planes anteriores a los tres huecos. */
  momento?: Momento
}

export interface IngredienteDespensaDTO {
  nombre: string
  familia: string
  estado: 'lleno' | 'poco'
  caducidad?: string
  abierto?: string
  cantidad?: number
  unidad?: string
}

export interface PendientePlanDTO {
  recetaId: string
  raciones: number
}

export interface Versionado<T> {
  valor: T
  version: string | null
}

/** El campo cambió en el servidor desde que se leyó; trae lo que hay ahora. */
export class Conflicto<T = unknown> extends Error {
  remoto: Versionado<T>
  constructor(remoto: Versionado<T>) {
    super('Ha cambiado desde otro dispositivo')
    this.remoto = remoto
  }
}

const CABECERA = 'X-Version'

async function errorDe(res: Response): Promise<Error> {
  const body = await res.json().catch(() => ({}) as { error?: string })
  return new Error(body.error ?? `Error ${res.status}`)
}

async function leer<T>(ruta: string): Promise<Versionado<T>> {
  const res = await apiFetch(ruta)
  if (!res.ok) throw await errorDe(res)
  return { valor: (await res.json()) as T, version: res.headers.get(CABECERA) }
}

// keepalive para que el PUT sobreviva a que el móvil cierre la app justo después.
async function guardar<T>(ruta: string, datos: T, version: string | null): Promise<string | null> {
  const cuerpo = jsonBody(datos)
  const res = await apiFetch(ruta, {
    method: 'PUT',
    keepalive: true,
    ...cuerpo,
    headers: { ...cuerpo.headers, ...(version ? { [CABECERA]: version } : {}) },
  })
  if (res.status === 409) {
    const { valor, version: actual } = (await res.json()) as { valor: T; version: string }
    throw new Conflicto<T>({ valor, version: actual })
  }
  if (!res.ok) throw await errorDe(res)
  return res.headers.get(CABECERA)
}

export const getPlan = () => leer<EntradaPlanDTO[]>('/plan')
export const savePlan = (plan: EntradaPlanDTO[], version: string | null = null) => guardar('/plan', plan, version)

export const getPendientes = () => leer<PendientePlanDTO[]>('/pendientes')
export const savePendientes = (p: PendientePlanDTO[], version: string | null = null) => guardar('/pendientes', p, version)

export const getDespensa = () => leer<IngredienteDespensaDTO[]>('/despensa')
export const saveDespensa = (d: IngredienteDespensaDTO[], version: string | null = null) => guardar('/despensa', d, version)

export const getExtras = () => leer<Ingrediente[]>('/extras')
export const saveExtras = (e: Ingrediente[], version: string | null = null) => guardar('/extras', e, version)

// El hogar que nunca las ha tocado recibe {}, no las de por defecto: quién
// decide el valor de partida es el front, en un solo sitio.
export const getPreferencias = () => leer<Partial<Preferencias>>('/preferencias')
export const savePreferencias = (p: Preferencias, version: string | null = null) => guardar('/preferencias', p, version)
