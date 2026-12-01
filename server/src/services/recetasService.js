import sql from '../lib/db.js'
import { fichaNutricional } from '../lib/nutricion.js'

const CAMPOS = sql.unsafe(`
  r.id, r.nombre, r.categoria, c.name AS sabor,
  r.tiempo_preparacion AS "tiempoPreparacion",
  r.imagen, r.ingredientes, r.pasos, r.consejos,
  r.precio_por_porcion::float AS "precioPorPorcion", r.porciones,
  r.calorias, r.proteinas::float AS proteinas,
  r.carbohidratos::float AS carbohidratos, r.grasas::float AS grasas, r.tipo,
  r.hierro::float AS hierro, r.sin_gluten AS "sinGluten", r.micros, r.apto,
  (
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', g.id, 'nombre', g.nombre, 'aporta', g.aporta, 'ingredientes', g.ingredientes,
      'pasos', g.pasos,
      'calorias', g.calorias, 'proteinas', g.proteinas::float,
      'carbohidratos', g.carbohidratos::float, 'grasas', g.grasas::float,
      'hierro', g.hierro::float, 'sinGluten', g.sin_gluten,
      'micros', g.micros, 'apto', g.apto
    ) ORDER BY rg.orden), '[]'::jsonb)
    FROM receta_guarniciones rg
    JOIN guarniciones g ON g.id = rg.guarnicion_id AND g.borrada_en IS NULL
    WHERE rg.receta_id = r.id
  ) AS guarniciones,
  r.hogar_id IS NOT NULL AS privada
`)

const CAMPOS_LISTA = sql.unsafe(`
  r.id, r.nombre, r.categoria, c.name AS sabor,
  r.tiempo_preparacion AS "tiempoPreparacion",
  r.imagen, r.ingredientes,
  r.precio_por_porcion::float AS "precioPorPorcion", r.porciones,
  r.calorias, r.proteinas::float AS proteinas,
  r.carbohidratos::float AS carbohidratos, r.grasas::float AS grasas, r.tipo,
  r.hierro::float AS hierro, r.sin_gluten AS "sinGluten", r.micros, r.apto,
  (
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', g.id, 'nombre', g.nombre, 'aporta', g.aporta, 'ingredientes', g.ingredientes,
      
      'calorias', g.calorias, 'proteinas', g.proteinas::float,
      'carbohidratos', g.carbohidratos::float, 'grasas', g.grasas::float,
      'hierro', g.hierro::float, 'sinGluten', g.sin_gluten,
      'micros', g.micros, 'apto', g.apto
    ) ORDER BY rg.orden), '[]'::jsonb)
    FROM receta_guarniciones rg
    JOIN guarniciones g ON g.id = rg.guarnicion_id AND g.borrada_en IS NULL
    WHERE rg.receta_id = r.id
  ) AS guarniciones,
  r.hogar_id IS NOT NULL AS privada
`)

export async function getAll(hogarId, { categoria, sabor } = {}) {
  return sql`
    SELECT ${CAMPOS_LISTA},
           EXISTS (SELECT 1 FROM favoritas f WHERE f.receta_id = r.id AND f.hogar_id = ${hogarId}) AS favorita
    FROM recetas r INNER JOIN categories c ON r.category_id = c.id
    WHERE r.borrada_en IS NULL
      AND (r.hogar_id IS NULL OR r.hogar_id = ${hogarId})
      AND (${categoria ?? null}::text IS NULL OR r.categoria = ${categoria ?? null})
      AND (${sabor ?? null}::text IS NULL OR c.name = ${sabor ?? null})
    ORDER BY r.nombre
  `
}

export async function getById(hogarId, id) {
  const [row] = await sql`
    SELECT ${CAMPOS},
           EXISTS (SELECT 1 FROM favoritas f WHERE f.receta_id = r.id AND f.hogar_id = ${hogarId}) AS favorita
    FROM recetas r INNER JOIN categories c ON r.category_id = c.id
    WHERE r.borrada_en IS NULL
      AND r.id = ${id}
      AND (r.hogar_id IS NULL OR r.hogar_id = ${hogarId})
  `
  return row ?? null
}

export async function duenoDe(id) {
  const [row] = await sql`SELECT hogar_id AS "hogarId" FROM recetas WHERE id = ${id}`
  return row ?? null
}

/**
 * Las guarniciones llegan por nombre y salen resueltas contra el catálogo: la
 * receta no las copia, las referencia. Un nombre que no existe es un 400, no
 * una guarnición nueva inventada por el camino.
 */
async function resolverGuarniciones(hogarId, nombres) {
  if (!nombres?.length) return []
  const filas = await sql`
    SELECT id, nombre FROM guarniciones
    WHERE borrada_en IS NULL AND (hogar_id IS NULL OR hogar_id = ${hogarId})
      AND nombre = ANY(${nombres})`
  const idDe = new Map(filas.map((f) => [f.nombre, f.id]))
  const desconocidas = nombres.filter((n) => !idDe.has(n))
  if (desconocidas.length) {
    const error = new Error(`guarniciones desconocidas: ${desconocidas.join(', ')}`)
    error.status = 400
    throw error
  }
  return nombres.map((n) => idDe.get(n))
}

function consultasGuarniciones(recetaId, guarnicionIds) {
  return [
    sql`DELETE FROM receta_guarniciones WHERE receta_id = ${recetaId}`,
    sql`
      INSERT INTO receta_guarniciones (receta_id, guarnicion_id, orden)
      SELECT ${recetaId}::uuid, t.g, t.o - 1
      FROM unnest(${guarnicionIds}::uuid[]) WITH ORDINALITY AS t(g, o)
      WHERE EXISTS (SELECT 1 FROM recetas WHERE id = ${recetaId}::uuid)`,
  ]
}

async function getCategoryId(sabor) {
  const [cat] = await sql`SELECT id FROM categories WHERE name = ${sabor}`
  if (!cat) throw new Error(`Sabor desconocido: ${sabor}`)
  return cat.id
}

/**
 * Hace las lecturas y validaciones y devuelve las escrituras sin ejecutar, para
 * que el llamante las meta en una transacción. Con `peticionId`, la receta solo
 * se inserta si esa petición la tiene reservada en `receta_ids`.
 */
export async function prepararCreacion(hogarId, hogarDueno, data, peticionId = null) {
  const { nombre, sabor, categoria, tiempoPreparacion, imagen, ingredientes, pasos, consejos, precioPorPorcion, porciones, calorias, proteinas, carbohidratos, grasas, tipo } = data
  const categoryId = await getCategoryId(sabor)
  const guarnicionIds = await resolverGuarniciones(hogarId, data.guarniciones)
  const ficha = fichaNutricional({ ingredientes, porciones: porciones ?? 1 })
  const id = crypto.randomUUID()
  const insertar = sql`
    INSERT INTO recetas (id, nombre, categoria, tiempo_preparacion, imagen, ingredientes, pasos, consejos, precio_por_porcion, porciones, category_id, calorias, proteinas, carbohidratos, grasas, tipo, hierro, sin_gluten, micros, apto, hogar_id)
    SELECT
      ${id}::uuid, ${nombre}::text, ${categoria ?? null}::text, ${tiempoPreparacion}::int,
      ${imagen ?? null}::text, ${JSON.stringify(ingredientes)}::jsonb, ${JSON.stringify(pasos)}::jsonb, ${JSON.stringify(consejos ?? [])}::jsonb,
      ${precioPorPorcion ?? 1}::numeric, ${porciones ?? 1}::int, ${categoryId}::uuid,
      ${calorias ?? null}::int, ${proteinas ?? null}::numeric, ${carbohidratos ?? null}::numeric, ${grasas ?? null}::numeric, ${tipo ?? 'principal'}::text,
      ${ficha.hierro}::numeric, ${ficha.sinGluten}::boolean, ${JSON.stringify(ficha.micros)}::jsonb, ${JSON.stringify(ficha.apto)}::jsonb,
      ${hogarDueno}::uuid
    WHERE ${peticionId}::uuid IS NULL
       OR EXISTS (SELECT 1 FROM peticiones WHERE id = ${peticionId}::uuid AND ${id}::uuid = ANY(receta_ids))
  `
  return { id, consultas: [insertar, ...consultasGuarniciones(id, guarnicionIds).slice(1)] }
}

export async function create(hogarId, hogarDueno, data) {
  const { id, consultas } = await prepararCreacion(hogarId, hogarDueno, data)
  await sql.transaction(consultas)
  return getById(hogarId, id)
}

export async function update(hogarId, id, data) {
  const { nombre, sabor, categoria, tiempoPreparacion, imagen, ingredientes, pasos, consejos, precioPorPorcion, porciones, calorias, proteinas, carbohidratos, grasas, tipo } = data
  const categoryId = await getCategoryId(sabor)
  const guarnicionIds = await resolverGuarniciones(hogarId, data.guarniciones)
  const raciones = porciones ?? (await getById(hogarId, id))?.porciones ?? 1
  const ficha = fichaNutricional({ ingredientes, porciones: raciones })
  const [result] = await sql.transaction([
    sql`
      UPDATE recetas SET
        nombre = ${nombre},
        categoria = ${categoria ?? null},
        tiempo_preparacion = ${tiempoPreparacion},
        imagen = ${imagen ?? null},
        ingredientes = ${JSON.stringify(ingredientes)},
        pasos = ${JSON.stringify(pasos)},
        consejos = ${JSON.stringify(consejos ?? [])},
        category_id = ${categoryId},
        precio_por_porcion = COALESCE(${precioPorPorcion ?? null}, precio_por_porcion),
        porciones = COALESCE(${porciones ?? null}, porciones),
        calorias = COALESCE(${calorias ?? null}, calorias),
        proteinas = COALESCE(${proteinas ?? null}, proteinas),
        carbohidratos = COALESCE(${carbohidratos ?? null}, carbohidratos),
        grasas = COALESCE(${grasas ?? null}, grasas),
        tipo = COALESCE(${tipo ?? null}, tipo),
        hierro = ${ficha.hierro},
        sin_gluten = ${ficha.sinGluten},
        micros = ${JSON.stringify(ficha.micros)},
        apto = ${JSON.stringify(ficha.apto)}
      WHERE id = ${id}
      RETURNING id
    `,
    ...consultasGuarniciones(id, guarnicionIds),
  ])
  if (result.length === 0) return null
  return getById(hogarId, id)
}

export async function toggleFavorita(hogarId, id) {
  const receta = await getById(hogarId, id)
  if (!receta) return null
  if (receta.favorita) {
    await sql`DELETE FROM favoritas WHERE hogar_id = ${hogarId} AND receta_id = ${id}`
  } else {
    await sql`
      INSERT INTO favoritas (hogar_id, receta_id) VALUES (${hogarId}, ${id})
      ON CONFLICT DO NOTHING
    `
  }
  return getById(hogarId, id)
}

export async function remove(id) {
  const result = await sql`
    UPDATE recetas SET borrada_en = now()
    WHERE id = ${id} AND borrada_en IS NULL
    RETURNING id
  `
  return result.length > 0
}

export async function restore(id) {
  const result = await sql`
    UPDATE recetas SET borrada_en = NULL
    WHERE id = ${id} AND borrada_en IS NOT NULL
    RETURNING id
  `
  return result.length > 0
}
