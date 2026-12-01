import { formatNumero } from './ingredientes'
import { concordar } from './plural'

const MARCA = /\{\s*([0-9]+(?:[.,][0-9]+)?|[½¼¾⅓⅔⅛⅜⅝⅞]|[0-9]+[½¼¾⅓⅔⅛⅜⅝⅞])\s*([^}]*?)\s*\}/g

const UNICODE_FRAC: Record<string, number> = {
  '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125, '⅜': 0.375, '⅝': 0.625, '⅞': 0.875,
}

function parseCantidad(s: string): number {
  if (UNICODE_FRAC[s] !== undefined) return UNICODE_FRAC[s]
  const mixto = s.match(/^([0-9]+)([½¼¾⅓⅔⅛⅜⅝⅞])$/)
  if (mixto) return Number(mixto[1]) + UNICODE_FRAC[mixto[2]]
  return Number(s.replace(',', '.'))
}

export function tieneCantidadesEscalables(pasos: string[]): boolean {
  return pasos.some((p) => new RegExp(MARCA.source).test(p))
}

export function escalarPaso(texto: string, multiplicador = 1): string {
  return texto.replace(MARCA, (_, num: string, resto: string) => {
    const cantidad = parseCantidad(num)
    if (!Number.isFinite(cantidad)) return resto ? `${num} ${resto}` : num
    const escalada = cantidad * multiplicador
    const texto = formatNumero(escalada)
    return resto ? `${texto} ${concordar(resto, escalada)}` : texto
  })
}

export function escalarPasos(pasos: string[], multiplicador = 1): string[] {
  return pasos.map((p) => escalarPaso(p, multiplicador))
}
