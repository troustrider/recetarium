// Concordancia de número para las cantidades escaladas ("1 pimiento rojo" → "3 pimientos rojos").
// Trabaja sobre el sintagma que sigue a la cifra: cambia el sustantivo y sus adjetivos
// hasta la primera preposición ("dientes de ajo", "tortillas de maíz") y deja intacto el resto.

// Unidades de medida y abreviaturas: nunca cambian de número.
const INVARIABLES = new Set([
  'g', 'kg', 'mg', 'ml', 'cl', 'dl', 'l', 'cm', 'mm', 'min', 's', 'h', 'ud', 'uds', 'oz', 'cc',
  '°c', 'ºc', 'al', 'gusto',
  // Palabras sin plural natural en el recetario o tomadas tal cual de otra lengua
  'canela', 'pak', 'choi', 'köfte', 'paximadi', 'mantı', 'soutzoukakia', 'koupepia', 'dolmas',
  'sarmas', 'poffertjes', 'macho', 'bimi', 'tofu', 'kimchi', 'pita',
])

const PREPOSICIONES = new Set(['de', 'del', 'en', 'con', 'para', 'por', 'a', 'al', 'sin', 'y', 'o'])

// Plurales que las reglas generales no resuelven bien al volver al singular.
const SINGULARES_IRREGULARES: Record<string, string> = {
  papeles: 'papel', coles: 'col', flores: 'flor', panes: 'pan', nueces: 'nuez',
  anises: 'anís', cereales: 'cereal', tamales: 'tamal', alemanes: 'alemán',
}

const QUITAR_TILDE: Record<string, string> = { á: 'a', é: 'e', í: 'i', ó: 'o', ú: 'u' }
const PONER_TILDE: Record<string, string> = { a: 'á', e: 'é', i: 'í', o: 'ó', u: 'ú' }

function esPalabra(w: string): boolean {
  return /^[a-záéíóúüñı]+$/i.test(w)
}

// "anís", "ananás", "inglés": agudas en -s, ya son singulares.
function esSingularEnS(w: string): boolean {
  return /[áéíóú][^aeiouáéíóú]*s$/i.test(w)
}

function estaEnPlural(w: string): boolean {
  return /s$/i.test(w) && !esSingularEnS(w)
}

export function pluralizarPalabra(w: string): string {
  const lower = w.toLowerCase()
  if (INVARIABLES.has(lower) || !esPalabra(w)) return w
  if (/[sx]$/i.test(w)) return w
  if (/[aeiouáéíóú]$/i.test(w)) return `${w}s`
  if (/z$/i.test(w)) return `${w.slice(0, -1)}ces`
  if (/[lrndj]$/i.test(w)) {
    // "limón" → "limones", "calabacín" → "calabacines": la aguda pierde la tilde al ganar sílaba.
    const sinTilde = w.replace(/([áéíóú])([^aeiouáéíóú]*)$/i, (_, v: string, cola: string) => (QUITAR_TILDE[v] ?? v) + cola)
    return `${sinTilde}es`
  }
  return w
}

export function singularizarPalabra(w: string): string {
  const lower = w.toLowerCase()
  if (INVARIABLES.has(lower) || !esPalabra(w) || !estaEnPlural(w)) return w
  if (SINGULARES_IRREGULARES[lower]) return SINGULARES_IRREGULARES[lower]
  // "limones" → "limón", "calabacines" → "calabacín", "porciones" → "porción"
  const aguda = w.match(/^(.+)([oi])nes$/i)
  if (aguda) return `${aguda[1]}${PONER_TILDE[aguda[2].toLowerCase()]}n`
  if (/ces$/i.test(w)) return `${w.slice(0, -3)}z`
  // "sobres", "dientes", "verdes": el singular acaba en vocal y basta con quitar la -s.
  return w.slice(0, -1)
}

// Aplica la transformación al núcleo del sintagma: desde el principio hasta la primera
// preposición o el primer token que no es una palabra.
function transformarNucleo(frase: string, fn: (w: string) => string): string {
  const tokens = frase.split(' ')
  let i = 0
  while (i < tokens.length) {
    const t = tokens[i]
    if (PREPOSICIONES.has(t.toLowerCase()) || !esPalabra(t)) break
    tokens[i] = fn(t)
    i++
  }
  return tokens.join(' ')
}

/** Pone el sintagma en el número que pide la cantidad: plural por encima de 1, singular hasta 1. */
export function concordar(frase: string, cantidad: number): string {
  const primera = frase.split(' ')[0] ?? ''
  if (!primera || PREPOSICIONES.has(primera.toLowerCase()) || INVARIABLES.has(primera.toLowerCase())) return frase
  if (cantidad > 1) return estaEnPlural(primera) ? frase : transformarNucleo(frase, pluralizarPalabra)
  return estaEnPlural(primera) ? transformarNucleo(frase, singularizarPalabra) : frase
}
