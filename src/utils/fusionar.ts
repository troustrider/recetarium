export function huella(valor: unknown): string {
  if (Array.isArray(valor)) return `[${valor.map(huella).join(',')}]`
  if (valor !== null && typeof valor === 'object') {
    const obj = valor as Record<string, unknown>
    const partes = Object.keys(obj)
      .filter((k) => obj[k] !== undefined)
      .sort()
      .map((k) => `${k}:${huella(obj[k])}`)
    return `{${partes.join(',')}}`
  }
  return JSON.stringify(valor) ?? 'null'
}

const igual = (a: unknown, b: unknown) => huella(a) === huella(b)

// Dos elementos con la misma clave no se funden en uno: el segundo es `clave#1`.
function indexar(lista: unknown[], clave: (x: unknown) => string): Map<string, unknown> {
  const vistas = new Map<string, number>()
  const indice = new Map<string, unknown>()
  for (const x of lista) {
    const k = clave(x)
    const n = vistas.get(k) ?? 0
    vistas.set(k, n + 1)
    indice.set(`${k}#${n}`, x)
  }
  return indice
}

function elegir(base: unknown, local: unknown, remoto: unknown): unknown {
  if (igual(local, base)) return remoto
  if (igual(remoto, base)) return local
  return local
}

/**
 * Fusión a tres bandas: lo que solo cambió en un lado se queda, y si los dos
 * tocaron el mismo elemento gana el local. Las listas se casan por `clave`,
 * los objetos por propiedad.
 */
export function fusionar<T>(base: T | null, local: T, remoto: T, clave: (x: unknown) => string = huella): T {
  if (base === null) return local
  if (Array.isArray(local) && Array.isArray(remoto) && Array.isArray(base)) {
    const B = indexar(base, clave)
    const L = indexar(local, clave)
    const R = indexar(remoto, clave)
    const orden = [...R.keys(), ...[...L.keys()].filter((k) => !R.has(k))]
    const salida: unknown[] = []
    for (const k of orden) {
      const v = elegir(B.get(k), L.get(k), R.get(k))
      if (v !== undefined) salida.push(v)
    }
    return salida as T
  }
  const esObjeto = (v: unknown): v is Record<string, unknown> =>
    v !== null && typeof v === 'object' && !Array.isArray(v)
  if (esObjeto(local) && esObjeto(remoto) && esObjeto(base)) {
    const salida: Record<string, unknown> = {}
    for (const k of new Set([...Object.keys(remoto), ...Object.keys(local)])) {
      const v = elegir(base[k], local[k], remoto[k])
      if (v !== undefined) salida[k] = v
    }
    return salida as T
  }
  return local
}
