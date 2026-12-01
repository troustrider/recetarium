import { apiJson, jsonBody } from './http'

export interface RecetaPropuesta {
  nombre: string
  tipo?: string
  categoria?: string
  tiempoPreparacion: number
  porciones?: number
  calorias?: number | null
  proteinas?: number | null
  ingredientes: { nombre: string; cantidad: number; unidad: string }[]
  pasos: string[]
  consejos?: string[]
  guarniciones?: string[]
}

export type EstadoPeticion = 'pendiente' | 'propuesta' | 'aprobada' | 'descartada'

export interface Peticion {
  id: string
  texto: string
  estado: EstadoPeticion
  propuesta: RecetaPropuesta[] | null
  nota: string | null
  recetaIds: string[] | null
  creadaEn: string
  actualizadaEn: string
  autor: string | null
}

export const getPeticiones = () => apiJson<Peticion[]>('/peticiones')

export const pedirReceta = (texto: string) =>
  apiJson<Peticion>('/peticiones', { method: 'POST', ...jsonBody({ texto }) })

export const aprobarPeticion = (id: string) =>
  apiJson<Peticion>(`/peticiones/${id}/aprobar`, { method: 'POST' })

export const descartarPeticion = (id: string) =>
  apiJson<Peticion>(`/peticiones/${id}/descartar`, { method: 'POST' })
