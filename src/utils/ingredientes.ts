import type { Ingrediente, RecetaListada } from '../types/receta'
import { ALIAS_NOMBRES } from './alias'
import { concordar } from './plural'

type ConGuarniciones = Pick<RecetaListada, 'ingredientes' | 'guarniciones'>

/** Las opciones de la receta, o ninguna si viene de una respuesta anterior al catálogo. */
export function guarnicionesDe<G>(receta: { guarniciones?: G[] }): G[] {
  return receta.guarniciones ?? []
}

/** La guarnición que está encendida en el plan, o null si no hay ninguna. */
export function guarnicionElegida<G extends { id: string }>(
  receta: { guarniciones?: G[] },
  guarnicionId?: string
): G | null {
  if (!guarnicionId) return null
  return guarnicionesDe(receta).find((g) => g.id === guarnicionId) ?? null
}

/** La recomendada: la primera del reparto. Es la que enciende la auto-semana. */
export function guarnicionRecomendada<G>(receta: { guarniciones?: G[] }): G | null {
  return guarnicionesDe(receta)[0] ?? null
}

export function ingredientesDe(receta: ConGuarniciones, guarnicionId?: string): Ingrediente[] {
  const guarnicion = guarnicionElegida(receta, guarnicionId)
  if (!guarnicion) return receta.ingredientes
  return [...receta.ingredientes, ...guarnicion.ingredientes]
}

export function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

export function normalizar(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase()
}

export function canonNombre(nombre: string): string {
  return ALIAS_NOMBRES[normalizar(nombre)] ?? nombre
}

const UNIDAD_CANON: Record<string, string> = {
  cda: 'cucharada', cdas: 'cucharada', cucharadas: 'cucharada',
  cdta: 'cucharadita', cdtas: 'cucharadita', cucharaditas: 'cucharadita',
  dientes: 'diente', hojas: 'hoja', lonchas: 'loncha', rodajas: 'rodaja',
  rebanadas: 'rebanada', unidad: 'ud', unidades: 'ud', uds: 'ud',
  gr: 'g', grs: 'g', gramos: 'g', mililitros: 'ml',
  punado: 'puñado', punados: 'puñado',
  pizcas: 'pizca', gotas: 'gota', tiras: 'tira', latas: 'lata', paquetes: 'paquete',
  vasos: 'vaso',
}

const AL_GUSTO = new Set(['sal', 'pimienta', 'sal y pimienta', 'sal y pimienta al gusto'])

export function canonUnidad(nombre: string, unidad: string): string {
  if (AL_GUSTO.has(normalizar(nombre))) return 'al gusto'
  const k = normalizar(unidad)
  if (k === 'pizca' || k === 'al gusto') return 'al gusto'
  return UNIDAD_CANON[k] ?? k
}

export function claveIngrediente(nombre: string, unidad: string): string {
  return `${normalizar(nombre)}__${canonUnidad(nombre, unidad)}`
}

export function claveNombre(nombre: string): string {
  return normalizar(canonNombre(nombre))
}

const PIEZAS = new Set(['ud', 'lata', 'paquete'])

export function cantidadDeCompra(cantidad: number, unidad: string): number {
  return PIEZAS.has(unidad) ? Math.ceil(cantidad) : cantidad
}

// Fracciones de cocina: cuartos, tercios y octavos (los octavos salen al escalar ¾ o ¼ por 1,5).
const FRACCIONES: [number, string][] = [
  [1 / 8, '⅛'], [1 / 4, '¼'], [1 / 3, '⅓'], [3 / 8, '⅜'], [1 / 2, '½'],
  [5 / 8, '⅝'], [2 / 3, '⅔'], [3 / 4, '¾'], [7 / 8, '⅞'],
]

export function formatNumero(n: number): string {
  const r = Math.round(n * 1000) / 1000
  const entero = Math.floor(r)
  const dec = r - entero
  if (dec < 0.005) return String(entero)
  if (dec > 0.995) return String(entero + 1)
  const frac = FRACCIONES.find(([v]) => Math.abs(dec - v) < 0.006)?.[1]
  if (frac) return entero > 0 ? `${entero}${frac}` : frac
  return String(+r.toFixed(2)).replace('.', ',')
}

export function formatCantidad(cantidad: number, unidad: string): string {
  if (unidad === 'al gusto') return 'al gusto'
  if (unidad === 'ud') return formatNumero(cantidad)
  return `${formatNumero(cantidad)} ${concordar(unidad, cantidad)}`
}
