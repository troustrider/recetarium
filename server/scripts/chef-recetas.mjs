import 'dotenv/config'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { neon } from '@neondatabase/serverless'
import { norm, estimarMacros, fichaNutricional } from '../src/lib/nutricion.js'
import {
  CATALOGO,
  GUARNICION_POR_NOMBRE,
  compatibleConCocina,
  esAlmidonDeCuerpo,
  esVerdura,
} from '../src/lib/guarniciones.js'

export { estimarMacros, fichaNutricional }

const AQUI = dirname(fileURLToPath(import.meta.url))



const sql = neon(process.env.DATABASE_URL)

const SABORES = ['salado', 'dulce', 'amargo', 'umami', 'acido']
const TIPOS = ['principal', 'postre', 'desayuno', 'entrante']
const FAMILIAS = ['verduras', 'frutas', 'carnes', 'pescados', 'lácteos', 'huevos', 'cereales',
  'legumbres', 'frutos secos', 'conservas', 'especias', 'condimentos', 'salsas', 'bebidas', 'otros']
const UNIDADES = ['g', 'ml', 'ud', 'vaso', 'cucharada', 'cucharadita', 'diente', 'hoja', 'loncha',
  'rodaja', 'rebanada', 'puñado', 'pizca', 'gota', 'tira', 'lata', 'paquete']

const RE_TIEMPO = /\d+\s*(?:-\s*\d+\s*)?(?:min\b|minutos?\b|s\b|segundos?\b|h\b|horas?\b)/i
const RE_TEMP = /\d+\s*°C/
const RE_SENAL = /hasta |cuando |sin que |antes de que |al momento en que /i
const VERBOS = /\b(cuece|cuécelo|hierve|hornea|asa|ásalo|fríe|sofríe|saltea|dora|dóralo|reduce|marina|reposa|pocha|glasea|tuesta|escalda|cuaja)\b/i
const RE_VAGO = /\b(un poco de|un chorro|un chorrito|unas gotas|al gusto|algo de|un buen punado|suficiente|la cantidad necesaria|unos minutos|un rato|un vaso de agua)\b/
const PIEZAS = 'albondigas?|albóndigas?|bolas?|brochetas?|filetes?|hamburguesas?|croquetas?|tortitas?|muffins?|pinchos?|rollitos?|huecos?|bolitas?'
const RE_SIN_MARCAR = new RegExp(
  `\\b\\d+(?:[.,]\\d+)?\\s*(?:litros?|g|ml|kg|l|cucharadas?|cucharaditas?|dientes?|vasos?|rebanadas?|lonchas?|rodajas?|latas?|paquetes?|puñados?|${PIEZAS})\\b`,
  'i'
)
const sinLlaves = (p) => p.replace(/\{[^}]*\}/g, ' ')

const RE_META_CONSEJO = /versi[oó]n anterior|versión previa|antes llev|antes ten[ií]a|la anterior|del recetario|en el recetario|respecto a la versi|se iba de rango|he subido|he bajado|corregid[oa]s?\b|corrijo|la ficha (?:dec[ií]a|ten[ií]a|estaba)|ficha anterior|estaba[n]? mal|(?:macros|valores|proporci[oó]n|tiempo|lista) de arriba|en los macros|la categor[ií]a en la que|por d[oó]nde se guard/i

const RE_PRIMERA_PERSONA =
  /no lo vendo|lo vendo como|etiqueto|(?:no lo |lo )presento como|propongo|planteo|prefiero|recomiendo|considero|opino|he (?:a[ñn]adido|puesto|quitado|cambiado|ajustado|dejado|usado|preferido)|adici[oó]n m[ií]a|aportaci[oó]n m[ií]a|a mi juicio|me parece|personalmente|as[ií] lo digo|lo digo porque|reivindico/i

const RE_REGLA_PERSONAL = /tu m[ií]nimo|tus \d+ g|tu objetivo|tus macros/i

const RE_BASE_AROMATICA = /^(ajo|cebolla|cebolla roja|cebolleta|chalota|puerro|tomate triturado|tomate frito|passata|perejil|cilantro|albahaca|menta|cebollino|limon|lima|guindilla|chile jalapeno)$/
const RE_GUARNICION = /guarnici[oó]n|al lado|acompa[ñn]|de acompa|s[ií]rve(?:lo|la)? con|se (?:come|sirve|toma) (?:con|en)|va con|encima van|por encima van/i

const guarnicionesDe = (r) => (r.guarniciones ?? []).map((n) => GUARNICION_POR_NOMBRE.get(n) ?? { nombre: n, desconocida: true })
const recomendadaDe = (r) => guarnicionesDe(r).find((g) => !g.desconocida) ?? null

const SUELO_PROTEINA = { principal: 20, desayuno: 15 }
const OBJETIVO_PROTEINA = { principal: 35, desayuno: 25 }
const OBJETIVO_PROTEINA_VEGETAL = { principal: 25, desayuno: 18 }

const RE_PALANCA_PROTEINA =
  /(?:sube|subirla|suma|anade|anadiendo|acompan|remata|rematando|sirve|completa|completalo|cierra)[^.]{0,90}(protein|yogur|skyr|kwark|queso|huevo|hummus|legumbre|garbanzo|lenteja|alubia|judia|soja|tofu|tempeh|seitan|edamame|requeson|atun|pavo|pollo|jamon|frutos secos|semillas|cacahuete|altramuz)/

const ORIGEN_NO_VEGETARIANO = new Set(['carne', 'pescado'])

const red1 = (n) => Math.round(n * 10) / 10

function proteinaDeRacion(r) {
  if (typeof r.proteinas !== 'number') return null
  const ingredientes = recomendadaDe(r)?.ingredientes
  if (!Array.isArray(ingredientes) || !ingredientes.length) return r.proteinas
  const est = estimarMacros({ ingredientes, porciones: r.porciones })
  return r.proteinas + (Number.isFinite(est.proteinas) ? est.proteinas : 0)
}

function sinProteinaAnimal(r) {
  const ingredientes = [...(r.ingredientes ?? []), ...(recomendadaDe(r)?.ingredientes ?? [])]
  if (!ingredientes.length) return false
  const { animal } = estimarMacros({ ingredientes, porciones: r.porciones })
  return animal.cierto && !animal.fuentes.some((f) => ORIGEN_NO_VEGETARIANO.has(f.origen))
}

const declaraPalanca = (r) =>
  (r.consejos ?? []).some((c) => RE_PALANCA_PROTEINA.test(norm(c)))

const STOP = new Set(['de', 'del', 'la', 'el', 'en', 'con', 'y', 'al', 'a', 'para', 'los', 'las'])
const IMPLICITOS = new Set(['sal', 'pimienta', 'agua'])

function nucleo(nombre) {
  return norm(nombre).split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w))
}

const pct = (declarado, estimado) => Math.abs(declarado - estimado) / estimado


// ─── La puerta de la guarnición ──────────────────────────────────────────────
//
// La vieja miraba si el campo estaba relleno. Con eso, 43 principales sin una
// sola verdura la pasaban porque llevaban colgado un "Arroz blanco". Esta mira
// qué trae la guarnición, si pega con el plato y si hay de dónde elegir.

/** Contrato: nombres del catálogo, sin repetir y como mucho tres. */
function erroresDeGuarnicion(r) {
  const e = []
  const nombres = r.guarniciones ?? []
  if (!Array.isArray(nombres)) return ['guarniciones debe ser un array de nombres del catálogo']

  for (const nombre of nombres)
    if (!GUARNICION_POR_NOMBRE.has(nombre))
      e.push(`guarnición fuera del catálogo: "${nombre}" (añádela a server/src/data/guarniciones.json o usa una de las ${GUARNICION_POR_NOMBRE.size})`)
  if (new Set(nombres).size !== nombres.length) e.push('guarniciones repetidas')
  if (nombres.length > 3) e.push(`${nombres.length} guarniciones; el máximo es 3`)

  // Comida completa de verdad: el plato o alguna de sus opciones tiene que
  // poner verdura en la mesa.
  if (r.tipo === 'principal' && Array.isArray(r.ingredientes)) {
    const conocidas = guarnicionesDe(r).filter((g) => !g.desconocida)
    const verduraPropia = r.ingredientes.some(esVerdura)
    const verduraEnOpciones = conocidas.some((g) => g.aporta.includes('verdura'))
    if (!verduraPropia && !verduraEnOpciones)
      e.push('principal sin verdura: ni en el plato ni en ninguna de sus guarniciones. Añade una opción que aporte verdura')
  }
  return e
}

/** Calidad: coherencia con el plato, con la cocina y variedad de opciones. */
function avisosDeGuarnicion(r) {
  const w = []
  if (r.tipo !== 'principal') {
    if ((r.guarniciones ?? []).length) w.push(`un ${r.tipo} con guarnición: el campo es para los principales`)
    return w
  }

  const opciones = guarnicionesDe(r).filter((g) => !g.desconocida)
  if (!opciones.length) {
    w.push('sin ninguna guarnición: reparte al menos una del catálogo compatible con su cocina')
    return w
  }
  if (opciones.length === 1)
    w.push(`solo una guarnición ("${opciones[0].nombre}"): busca una segunda opción compatible para poder elegir`)

  const ingredientes = r.ingredientes ?? []
  const nucleoPlato = new Set(ingredientes.map((i) => norm(i.nombre)))
  const almidonPropio = ingredientes.filter(esAlmidonDeCuerpo).map((i) => i.nombre)

  for (const g of opciones) {
    if (almidonPropio.length && g.aporta.includes('almidon'))
      w.push(`"${g.nombre}" pone almidón sobre un plato que ya lo trae (${almidonPropio.join(', ')})`)

    const protagonista = g.ingredientes[0]?.nombre
    if (protagonista && nucleoPlato.has(norm(protagonista)))
      w.push(`"${g.nombre}" repite el ${protagonista} que ya lleva el plato`)

    if (r.categoria && !compatibleConCocina(g, r.categoria))
      w.push(`"${g.nombre}" no es de la cocina ${r.categoria}: el catálogo la da por buena en ${(g.cocinas ?? []).join(', ')}`)
  }

  // Sin gluten: si el plato lo es y ninguna opción lo es, el filtro del catálogo
  // enseña una receta limpia con pan encendido por defecto.
  const sinGlutenDe = (g) => fichaNutricional({ ingredientes: g.ingredientes, porciones: 2 }).sinGluten
  if (r.sinGluten === true && !opciones.some((g) => sinGlutenDe(g) === true))
    w.push('plato sin gluten cuyas guarniciones lo llevan todas: añade una sin gluten o el filtro del catálogo miente')

  return w
}

/**
 * Audita el propio catálogo. Un fallo aquí sale en decenas de recetas a la vez,
 * así que se mira aparte y antes.
 */
export function validarCatalogo() {
  const problemas = []
  const CITABLES = ['aceite de oliva', 'aceite de sésamo', 'vinagre de arroz', 'vinagre', 'limón', 'lima',
    'azúcar', 'salsa de soja', 'sésamo', 'yogur griego', 'mostaza', 'mantequilla', 'orégano', 'eneldo',
    'comino', 'cúrcuma', 'ajo', 'nueces', 'aceitunas', 'menta', 'albahaca', 'perejil', 'cilantro']

  for (const g of CATALOGO.guarniciones) {
    const p = []
    if (!g.aporta?.length) p.push('sin `aporta`')
    if (!g.cocinas?.length) p.push('sin `cocinas`')
    if (!g.ingredientes?.length) p.push('sin ingredientes')
    if (!g.pasos?.length) p.push('sin pasos')

    for (const i of g.ingredientes ?? []) {
      if (!UNIDADES.includes(i.unidad)) p.push(`unidad "${i.unidad}" no canónica en ${i.nombre}`)
      if (!FAMILIAS.includes(i.familia)) p.push(`familia "${i.familia}" no válida en ${i.nombre}`)
      if (!(i.cantidad > 0)) p.push(`cantidad inválida en ${i.nombre}`)
    }

    const texto = norm((g.pasos ?? []).join(' '))
    const listados = (g.ingredientes ?? []).map((i) => norm(i.nombre))
    // El fallo que traía la BD vieja: el paso pedía aceite y vinagre, la lista no
    // los tenía, y no entraban ni en la compra ni en los macros.
    for (const citable of CITABLES) {
      const c = norm(citable)
      if (!new RegExp(`\b${c.replace(/ /g, '\s')}\b`).test(texto)) continue
      if (!listados.some((l) => l.includes(c) || c.includes(l)))
        p.push(`los pasos usan ${citable} y no está en la lista de ingredientes`)
    }

    for (const [n, paso] of (g.pasos ?? []).entries()) {
      const cuerpo = paso.replace(/mientras[^,.]*[,.]/gi, ' ')
      if (VERBOS.test(cuerpo) && !RE_TIEMPO.test(paso) && !RE_SENAL.test(paso))
        p.push(`paso ${n + 1}: cocción sin duración ni señal de punto`)
      const suelta = sinLlaves(paso).match(RE_SIN_MARCAR)
      if (suelta) p.push(`paso ${n + 1}: cantidad "${suelta[0].trim()}" sin marcar entre llaves`)
      if (/horno|hornea|asa|ásalos|ásala/i.test(paso) && /horno|°C/i.test(paso) && !RE_TEMP.test(paso))
        p.push(`paso ${n + 1}: usa el horno sin °C`)
    }

    if (p.length) problemas.push({ nombre: g.nombre, problemas: p })
  }
  return problemas
}

export function validar(r, { estricto = true } = {}) {
  const e = []
  const w = []

  if (!r.nombre?.trim()) e.push('nombre vacío')
  if (!SABORES.includes(r.sabor)) e.push(`sabor inválido: ${r.sabor}`)
  if (r.tipo && !TIPOS.includes(r.tipo)) e.push(`tipo inválido: ${r.tipo}`)
  if (r.categoria && r.categoria !== norm(r.categoria)) e.push(`categoria con mayúsculas o acentos: ${r.categoria}`)
  if (!(r.tiempoPreparacion > 0)) e.push('tiempoPreparacion debe ser > 0')
  if (!(r.precioPorPorcion > 0)) e.push('precioPorPorcion debe ser > 0')
  if (!(r.porciones > 0)) e.push('porciones debe ser > 0')
  if (estricto && r.porciones !== 2)
    e.push(`porciones = ${r.porciones}; el estándar es 2 y la app escala desde ahí`)

  if (!Array.isArray(r.ingredientes) || !r.ingredientes.length) e.push('sin ingredientes')
  else
    r.ingredientes.forEach((i, n) => {
      if (!i.nombre?.trim()) e.push(`ingrediente ${n}: sin nombre`)
      if (!(i.cantidad > 0)) e.push(`ingrediente ${n} (${i.nombre}): cantidad inválida`)
      if (!UNIDADES.includes(i.unidad)) e.push(`ingrediente ${n} (${i.nombre}): unidad "${i.unidad}" no canónica`)
      if (!FAMILIAS.includes(i.familia)) e.push(`ingrediente ${n} (${i.nombre}): familia "${i.familia}" no válida`)
      if (i.nombre !== i.nombre?.toLowerCase()) w.push(`ingrediente "${i.nombre}" no está en minúsculas`)
    })

  if (!Array.isArray(r.pasos) || !r.pasos.length) e.push('sin pasos')

  if (Array.isArray(r.pasos) && r.pasos.length) {
    const minPasos = r.tipo === 'principal' ? 5 : 4
    if (r.pasos.length < minPasos) e.push(`solo ${r.pasos.length} pasos (mínimo ${minPasos} para ${r.tipo ?? 'principal'})`)

    const cocinados = r.pasos.filter((p) => VERBOS.test(p.replace(/mientras[^,.]*[,.]/gi, ' '))).length
    const minTiempos = cocinados >= 2 ? 3 : 2
    const conTiempo = r.pasos.filter((p) => RE_TIEMPO.test(p)).length
    if (conTiempo < minTiempos) e.push(`solo ${conTiempo} paso(s) con duración parseable (mínimo ${minTiempos})`)

    r.pasos.forEach((p, n) => {
      const cuerpo = p.replace(/mientras[^,.]*[,.]/gi, ' ')
      if (VERBOS.test(cuerpo) && !RE_TIEMPO.test(p) && !RE_SENAL.test(p))
        e.push(`paso ${n + 1}: cocción sin duración ni señal de punto`)
      if (/segun el paquete/i.test(norm(p)) && !RE_TIEMPO.test(p))
        e.push(`paso ${n + 1}: "según el paquete" sin rango entre paréntesis`)
      const vago = norm(p).match(RE_VAGO)
      if (vago) e.push(`paso ${n + 1}: cuantificador vago "${vago[0].trim()}"`)
      const suelta = sinLlaves(p).match(RE_SIN_MARCAR)
      if (suelta) e.push(`paso ${n + 1}: cantidad "${suelta[0].trim()}" sin marcar entre llaves para escalado`)
      if (p.length < 40) e.push(`paso ${n + 1}: demasiado corto (${p.length} caracteres, mínimo 40)`)
      if (p.length > 400) w.push(`paso ${n + 1}: largo (${p.length} caracteres)`)
    })

    const texto = r.pasos.join(' ')
    if (/horno|hornea/i.test(texto) && !RE_TEMP.test(texto))
      e.push('usa el horno sin indicar temperatura en °C')

    const RE_PUNTO_CARNE = /jugo salga transparente|(?:sin|no qued[ae]n?) (?:zonas? )?ro(?:sas?|jas?|sad[oa]s?)|sin que quede ro|se desha[gc]a al|se deshilache|se deshebre/i
    const CURADOS = /jam[oó]n|spek|bacon|chorizo|panceta|pancetta|guanciale|salchich[oó]n|sobrasada|rookworst|lomo embuchado|cecina|salami|fuet|rookvlees|mortadela|pastrami|corned beef|en lonchas/i
    const carne = (r.ingredientes ?? []).some((i) => i.familia === 'carnes' && !CURADOS.test(i.nombre))
    if (carne && !RE_TEMP.test(texto) && !RE_PUNTO_CARNE.test(texto))
      e.push('lleva carne y ningún paso da temperatura interna ni su señal equivalente')

    const ultimo = norm(r.pasos[r.pasos.length - 1])
    if (r.sabor !== 'dulce' && !/prueba|ajusta|rectifica/.test(ultimo))
      e.push('el último paso no manda probar y ajustar')
  }

  const nc = Array.isArray(r.consejos) ? r.consejos.length : 0
  if (nc < 3) e.push(`solo ${nc} consejo(s) (mínimo 3)`)
  if (nc > 5) w.push(`${nc} consejos (máximo recomendado 5)`)
  if (Array.isArray(r.consejos))
    r.consejos.forEach((con, n) => {
      const meta = con.match(RE_META_CONSEJO)
      if (meta) e.push(`consejo ${n + 1}: metacomentario de autoría ("${meta[0]}")`)
      const yo = con.match(RE_PRIMERA_PERSONA)
      if (yo) e.push(`consejo ${n + 1}: primera persona ("${yo[0]}")`)
      const regla = con.match(RE_REGLA_PERSONAL)
      if (regla) e.push(`consejo ${n + 1}: regla personal de macros ("${regla[0]}")`)
    })

  e.push(...erroresDeGuarnicion(r))
  if (estricto) w.push(...avisosDeGuarnicion(r))

  if (Array.isArray(r.ingredientes) && Array.isArray(r.pasos)) {
    const texto = norm(r.pasos.join(' ') + ' ' + (r.consejos || []).join(' '))
    for (const i of r.ingredientes) {
      if (IMPLICITOS.has(norm(i.nombre))) continue
      const palabras = nucleo(i.nombre)
      if (palabras.length && !palabras.some((p) => texto.includes(p.replace(/s$/, ''))))
        e.push(`"${i.nombre}" está en la lista pero no aparece en ningún paso`)
    }
  }

  const { calorias: kcal, proteinas: p, carbohidratos: c, grasas: g } = r
  if ([kcal, p, c, g].every((x) => typeof x === 'number')) {
    const calc = p * 4 + c * 4 + g * 9
    const desvio = Math.abs(calc - kcal) / kcal
    if (desvio > 0.1) e.push(`macros incoherentes: ${p}P/${c}C/${g}G = ${Math.round(calc)} kcal, pero la ficha dice ${kcal}`)
  }
  if (Array.isArray(r.ingredientes) && r.ingredientes.length) {
    const est = estimarMacros(r)
    if (est.desconocidos.length) {
      w.push(`macros sin contrastar, falta ficha en nutrientes.json de: ${est.desconocidos.join(', ')}`)
    } else {
      if (typeof p === 'number' && est.proteinas >= 5 && pct(p, est.proteinas) > 0.2)
        e.push(`proteína declarada ${p} g/ración, los ingredientes dan ${est.proteinas.toFixed(1)} g`)
      if (typeof c === 'number' && est.carbohidratos >= 10 && pct(c, est.carbohidratos) > 0.25)
        e.push(`carbohidratos declarados ${c} g/ración, los ingredientes dan ${est.carbohidratos.toFixed(1)} g`)
      if (typeof g === 'number' && est.grasas >= 8 && pct(g, est.grasas) > 0.35)
        w.push(`grasas declaradas ${g} g/ración, los ingredientes dan ${est.grasas.toFixed(1)} g`)
    }
  }

  if (estricto && (r.tipo === 'principal' || r.tipo === 'desayuno')) {
    const total = proteinaDeRacion(r)
    if (total !== null) {
      const objetivos = sinProteinaAnimal(r) ? OBJETIVO_PROTEINA_VEGETAL : OBJETIVO_PROTEINA
      const suelo = SUELO_PROTEINA[r.tipo]
      const objetivo = objetivos[r.tipo]
      const conGuarnicion = total > p ? ` (${p} g el plato y ${red1(total - p)} g su guarnición)` : ''
      if (total < suelo)
        w.push(`${r.tipo} con ${red1(total)} g de proteína${conGuarnicion}: por debajo del suelo de ${suelo} g no sostiene la comida`)
      else if (total < objetivo && !declaraPalanca(r))
        w.push(`${r.tipo} con ${red1(total)} g de proteína${conGuarnicion}, por debajo de ${objetivo}: sube lo que dé el plato sin romper el canon, y di en consejos con qué se completa`)
    }
  }

  if (r.precioPorPorcion > 4.5 || r.precioPorPorcion < 0.8)
    w.push(`precio ${r.precioPorPorcion} €/ración fuera del rango habitual 0,80-4,50`)

  return { errores: e, avisos: w }
}

async function categoryId(sabor) {
  const [row] = await sql`SELECT id FROM categories WHERE name = ${sabor}`
  if (!row) throw new Error(`sabor desconocido: ${sabor}`)
  return row.id
}

async function leerTodas() {
  return sql`
    SELECT r.id, r.nombre, r.categoria, c.name AS sabor, r.tiempo_preparacion AS "tiempoPreparacion",
           r.ingredientes, r.pasos, r.consejos, r.porciones, r.tipo,
           r.precio_por_porcion::float AS "precioPorPorcion", r.calorias,
           r.proteinas::float AS proteinas, r.carbohidratos::float AS carbohidratos, r.grasas::float AS grasas,
           COALESCE((
             SELECT array_agg(g.nombre ORDER BY rg.orden)
             FROM receta_guarniciones rg
             JOIN guarniciones g ON g.id = rg.guarnicion_id AND g.borrada_en IS NULL
             WHERE rg.receta_id = r.id
           ), '{}') AS guarniciones
    FROM recetas r JOIN categories c ON r.category_id = c.id
    WHERE r.borrada_en IS NULL ORDER BY r.nombre`
}

/**
 * La receta apunta al catálogo; no copia la guarnición. `apply` reescribe el
 * reparto entero, así que un lote que omita `guarniciones` las quita.
 */
async function fijarGuarniciones(recetaId, nombres = []) {
  await sql`DELETE FROM receta_guarniciones WHERE receta_id = ${recetaId}`
  for (const [orden, nombre] of nombres.entries()) {
    const [fila] = await sql`
      SELECT id FROM guarniciones WHERE nombre = ${nombre} AND hogar_id IS NULL AND borrada_en IS NULL`
    if (!fila) throw new Error(`guarnición fuera del catálogo: ${nombre}`)
    await sql`
      INSERT INTO receta_guarniciones (receta_id, guarnicion_id, orden)
      VALUES (${recetaId}, ${fila.id}, ${orden})`
  }
}

async function guardar(r) {
  const cid = await categoryId(r.sabor)
  const ing = JSON.stringify(r.ingredientes)
  const pas = JSON.stringify(r.pasos)
  const con = JSON.stringify(r.consejos ?? [])
  const f = fichaNutricional(r)
  const mic = JSON.stringify(f.micros)
  const apt = JSON.stringify(f.apto)
  if (r.id) {
    const [row] = await sql`
      UPDATE recetas SET nombre = ${r.nombre}, categoria = ${r.categoria ?? null},
        tiempo_preparacion = ${r.tiempoPreparacion}, ingredientes = ${ing}, pasos = ${pas},
        consejos = ${con}, category_id = ${cid}, precio_por_porcion = ${r.precioPorPorcion},
        porciones = ${r.porciones}, calorias = ${r.calorias ?? null}, proteinas = ${r.proteinas ?? null},
        carbohidratos = ${r.carbohidratos ?? null}, grasas = ${r.grasas ?? null}, tipo = ${r.tipo ?? 'principal'},
        hierro = ${f.hierro}, sin_gluten = ${f.sinGluten}, micros = ${mic}, apto = ${apt}
      WHERE id = ${r.id} RETURNING id, nombre`
    if (!row) throw new Error(`id no encontrado: ${r.id}`)
    await fijarGuarniciones(row.id, r.guarniciones)
    return { accion: 'UPDATE', ...row }
  }
  const [row] = await sql`
    INSERT INTO recetas (nombre, categoria, tiempo_preparacion, ingredientes, pasos, consejos,
      precio_por_porcion, porciones, category_id, calorias, proteinas, carbohidratos, grasas, tipo,
      hierro, sin_gluten, micros, apto)
    VALUES (${r.nombre}, ${r.categoria ?? null}, ${r.tiempoPreparacion}, ${ing}, ${pas}, ${con},
      ${r.precioPorPorcion}, ${r.porciones}, ${cid}, ${r.calorias ?? null}, ${r.proteinas ?? null},
      ${r.carbohidratos ?? null}, ${r.grasas ?? null}, ${r.tipo ?? 'principal'},
      ${f.hierro}, ${f.sinGluten}, ${mic}, ${apt})
    RETURNING id, nombre`
  await fijarGuarniciones(row.id, r.guarniciones)
  return { accion: 'INSERT', ...row }
}

const NUM = '(?:\\d+(?:[.,]\\d+)?|[½¼¾⅓⅔]|\\d+[½¼¾⅓⅔])'
const UNID = `litros?|g|ml|kg|l|cucharadas?|cucharaditas?|dientes?|vasos?|rebanadas?|lonchas?|rodajas?|latas?|paquetes?|puñados?|${PIEZAS}`

function fueraDeLlaves(texto, fn) {
  return texto
    .split(/(\{[^}]*\})/g)
    .map((trozo) => (trozo.startsWith('{') ? trozo : fn(trozo)))
    .join('')
}

function migrar(lote) {
  for (const r of lote) {
    const contables = [
      ...new Set(
        r.ingredientes
          .filter((i) => i.unidad === 'ud')
          .map((i) => i.nombre.split(/\s+/)[0].replace(/e?s$/, ''))
          .filter((w) => w.length > 2)
      ),
    ]
    const reContable = contables.length
      ? new RegExp(`(?<![\\w½¼¾⅓⅔])(${NUM})\\s+((?:${contables.join('|')})\\w{0,3})\\b`, 'gi')
      : null

    r.pasos = r.pasos.map((p) =>
      fueraDeLlaves(p, (t) => {
        let out = t.replace(new RegExp(`(?<![\\w½¼¾⅓⅔])(${NUM})\\s+(${UNID})\\b`, 'gi'), '{$1 $2}')
        if (reContable) out = fueraDeLlaves(out, (u) => u.replace(reContable, '{$1 $2}'))
        return out
      })
    )

    if (r.porciones !== 2) {
      const f = 2 / r.porciones
      r.ingredientes = r.ingredientes.map((i) => ({ ...i, cantidad: +(i.cantidad * f).toFixed(2) }))
      r.pasos = r.pasos.map((p) =>
        p.replace(new RegExp(`\\{(${NUM})\\s*([^}]*)\\}`, 'g'), (_, n, resto) => {
          const v = /^[½¼¾⅓⅔]$/.test(n)
            ? { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3 }[n]
            : Number(String(n).replace(',', '.'))
          return `{${+(v * f).toFixed(2)} ${resto}}`.replace(/\s+\}/, '}')
        })
      )
      r.porciones = 2
    }
  }
  return lote
}

const [cmd, fichero] = process.argv.slice(2)

const comoCli = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (!comoCli) {
} else if (cmd === 'audit') {
  const todas = await leerTodas()
  let limpias = 0
  const porFallo = new Map()
  for (const r of todas) {
    const { errores, avisos } = validar(r)
    if (!errores.length && !avisos.length) { limpias++; continue }
    console.log(`\n## ${r.nombre}  [${r.id}]  ${r.categoria}/${r.tipo}`)
    errores.forEach((x) => { console.log(`   ERROR  ${x}`); porFallo.set(x.split(':')[0], (porFallo.get(x.split(':')[0]) ?? 0) + 1) })
    avisos.forEach((x) => console.log(`   aviso  ${x}`))
  }
  console.log(`\n=== ${todas.length} recetas | ${limpias} sin nada que corregir | ${todas.length - limpias} con hallazgos ===`)
} else if (cmd === 'remarcar') {
  const seco = fichero === '--dry'
  const todas = (await leerTodas()).filter((r) => r.porciones === 2)
  let tocadas = 0
  for (const r of todas) {
    const [m] = migrar([{ ...r, pasos: [...r.pasos] }])
    const cambios = r.pasos.map((p, i) => [p, m.pasos[i]]).filter(([a, b]) => a !== b)
    if (!cambios.length) continue
    tocadas++
    if (seco) {
      console.log(`\n## ${r.nombre}`)
      cambios.forEach(([, b]) => console.log(`   ${b}`))
    } else {
      await sql`UPDATE recetas SET pasos = ${JSON.stringify(m.pasos)} WHERE id = ${r.id}`
      console.log(`marcada  ${r.nombre}`)
    }
  }
  console.log(`\n${tocadas} de ${todas.length} recetas ${seco ? 'cambiarían' : 'actualizadas'}`)
} else if (cmd === 'nutricion') {
  const seco = fichero === '--dry'
  const todas = await leerTodas()
  const sinFicha = new Map()
  let conGluten = 0, dudosas = 0, parciales = 0
  for (const r of todas) {
    const f = fichaNutricional(r)
    estimarMacros(r).sinFicha.forEach((n) => sinFicha.set(n, (sinFicha.get(n) ?? 0) + 1))
    if (f.sinGluten === false) conGluten++
    if (f.sinGluten === null) dudosas++
    if (f.micros.estimadoDe === 'parcial') parciales++
    if (!seco)
      await sql`UPDATE recetas SET hierro = ${f.hierro}, sin_gluten = ${f.sinGluten},
                micros = ${JSON.stringify(f.micros)} WHERE id = ${r.id}`
  }
  console.log(`${todas.length} recetas ${seco ? 'se recalcularían' : 'actualizadas'}`)
  console.log(`  con gluten: ${conGluten} | sin gluten: ${todas.length - conGluten - dudosas} | no afirmable: ${dudosas}`)
  console.log(`  ficha parcial (alguna cantidad sin convertir a gramos): ${parciales}`)
  if (sinFicha.size) {
    console.log(`\ningredientes sin ficha en nutrientes.json (${sinFicha.size}):`)
    ;[...sinFicha].sort((a, b) => b[1] - a[1]).forEach(([n, c]) => console.log(`   ${c}x  ${n}`))
  }
} else if (cmd === 'marcar') {
  const lote = migrar(JSON.parse(readFileSync(fichero, 'utf8')))
  writeFileSync(fichero, JSON.stringify(lote, null, 2) + '\n', 'utf8')
  console.log(`migradas ${lote.length} recetas en ${fichero}`)
} else if (cmd === 'check-doc') {
  const REFS = resolve(AQUI, '../../.claude/skills/chef-recetarium/references')
  const docs = ['contrato-receta.md']
  let fallos = 0
  for (const doc of docs) {
    const md = readFileSync(resolve(REFS, doc), 'utf8')
    const bloques = [...md.matchAll(/```json\r?\n([\s\S]*?)```/g)]
      .map((m) => m[1])
      .filter((b) => !b.trimStart().startsWith('"'))
    if (!bloques.length) { console.log(`${doc}: sin bloques json`); continue }
    bloques.forEach((bloque, n) => {
      let receta
      try { receta = JSON.parse(bloque) } catch (err) {
        fallos++; console.log(`X ${doc} bloque ${n + 1}: JSON inválido — ${err.message}`); return
      }
      for (const r of [receta].flat()) {
        const { errores, avisos } = validar(r)
        if (errores.length) {
          fallos++
          console.log(`\nX ${doc} · ${r.nombre}`)
          errores.forEach((x) => console.log(`   ERROR  ${x}`))
        } else {
          console.log(`ok ${doc} · ${r.nombre}${avisos.length ? '  (' + avisos.join('; ') + ')' : ''}`)
        }
      }
    })
  }
  if (fallos) { console.log(`\n${fallos} ejemplo(s) de la documentación con errores.`); process.exit(1) }
} else if (cmd === 'check' || cmd === 'apply') {
  const lote = JSON.parse(readFileSync(fichero, 'utf8'))
  let fallos = 0
  for (const r of lote) {
    const { errores, avisos } = validar(r)
    if (errores.length) { fallos++; console.log(`\nX ${r.nombre}`); errores.forEach((x) => console.log(`   ERROR  ${x}`)) }
    else console.log(`ok ${r.nombre}${avisos.length ? '  (' + avisos.join('; ') + ')' : ''}`)
  }
  if (fallos) { console.log(`\n${fallos} receta(s) con errores. No se escribe nada.`); process.exit(1) }
  if (cmd === 'apply') {
    console.log('')
    for (const r of lote) {
      const res = await guardar(r)
      console.log(`${res.accion}  ${res.nombre}  ${res.id}`)
    }
  }
} else if (cmd === 'cola') {
  const filas = await sql`
    SELECT p.id, p.texto, p.creada_en AS "creadaEn", u.nombre AS autor
    FROM peticiones p LEFT JOIN usuarios u ON u.id = p.usuario_id
    WHERE p.estado = 'pendiente' ORDER BY p.creada_en`
  if (!filas.length) console.log('cola vacía')
  for (const p of filas) {
    console.log(`\n## ${p.id}  ${p.autor ?? '?'}  ${new Date(p.creadaEn).toISOString().slice(0, 16)}`)
    console.log('<<<PETICION')
    console.log(p.texto)
    console.log('PETICION>>>')
  }
} else if (cmd === 'proponer' || cmd === 'responder') {
  const [, peticionId, arg, ...resto] = process.argv.slice(2)
  if (!/^[0-9a-f-]{36}$/i.test(peticionId ?? '')) {
    console.log(`uso: chef-recetas.mjs ${cmd} <peticionId> ${cmd === 'proponer' ? '<json> [nota]' : '<nota>'}`)
    process.exit(1)
  }
  let lote = null
  let nota
  if (cmd === 'proponer') {
    lote = JSON.parse(readFileSync(arg, 'utf8'))
    nota = resto.join(' ').trim() || null
    if (!Array.isArray(lote) || !lote.length) { console.log('el lote tiene que ser un array con recetas'); process.exit(1) }
    if (lote.some((r) => r.id)) { console.log('una propuesta solo lleva recetas nuevas, sin id'); process.exit(1) }
    let fallos = 0
    for (const r of lote) {
      const { errores, avisos } = validar(r)
      if (errores.length) { fallos++; console.log(`\nX ${r.nombre}`); errores.forEach((x) => console.log(`   ERROR  ${x}`)) }
      else console.log(`ok ${r.nombre}${avisos.length ? '  (' + avisos.join('; ') + ')' : ''}`)
    }
    if (fallos) { console.log(`\n${fallos} receta(s) con errores. No se propone nada.`); process.exit(1) }
  } else {
    nota = [arg, ...resto].join(' ').trim()
    if (!nota) { console.log('responder necesita una nota para quien pidió la receta'); process.exit(1) }
  }
  const [fila] = await sql`
    UPDATE peticiones
    SET estado = ${lote ? 'propuesta' : 'descartada'}, propuesta = ${lote ? JSON.stringify(lote) : null}::jsonb,
        nota = ${nota}, actualizada_en = now()
    WHERE id = ${peticionId} AND estado = 'pendiente'
    RETURNING id`
  if (!fila) { console.log('esa petición no existe o ya no está pendiente'); process.exit(1) }
  console.log(lote ? `\npropuestas ${lote.length} receta(s); quedan a la espera de aprobación en la app` : '\nrespondida y cerrada')
} else if (cmd === 'guarniciones') {
  // El catálogo antes que las recetas: un fallo aquí sale en decenas a la vez.
  const problemas = validarCatalogo()
  console.log(`catálogo: ${CATALOGO.guarniciones.length} guarniciones`)
  for (const { nombre, problemas: ps } of problemas) {
    console.log(`
X ${nombre}`)
    ps.forEach((x) => console.log(`   ${x}`))
  }
  if (problemas.length) { console.log(`
${problemas.length} guarnición(es) con problemas.`); process.exit(1) }
  console.log('sin problemas')
} else {
  console.log('uso: chef-recetas.mjs audit | guarniciones | check <json> | check-doc | apply <json> | marcar <json> | remarcar | cola | proponer <id> <json> [nota] | responder <id> <nota>')
  process.exit(1)
}
