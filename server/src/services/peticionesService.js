import sql from '../lib/db.js'
import * as recetasService from './recetasService.js'

export const MAX_PENDIENTES = 10

const CAMPOS = sql.unsafe(`
  p.id, p.texto, p.estado, p.propuesta, p.nota,
  p.receta_ids AS "recetaIds", p.creada_en AS "creadaEn",
  p.actualizada_en AS "actualizadaEn", u.nombre AS autor
`)

export async function listar(hogarId) {
  return sql`
    SELECT ${CAMPOS}
    FROM peticiones p LEFT JOIN usuarios u ON u.id = p.usuario_id
    WHERE p.hogar_id = ${hogarId}
    ORDER BY p.creada_en DESC
    LIMIT 50
  `
}

async function una(hogarId, id) {
  const [fila] = await sql`
    SELECT ${CAMPOS}
    FROM peticiones p LEFT JOIN usuarios u ON u.id = p.usuario_id
    WHERE p.id = ${id} AND p.hogar_id = ${hogarId}
  `
  return fila ?? null
}

export async function pendientesDe(hogarId) {
  const [{ n }] = await sql`
    SELECT count(*)::int AS n FROM peticiones WHERE hogar_id = ${hogarId} AND estado = 'pendiente'
  `
  return n
}

export async function crear(hogarId, usuarioId, texto) {
  const [fila] = await sql`
    INSERT INTO peticiones (hogar_id, usuario_id, texto)
    VALUES (${hogarId}, ${usuarioId}, ${texto})
    RETURNING id
  `
  return una(hogarId, fila.id)
}

export async function descartar(hogarId, id) {
  const filas = await sql`
    UPDATE peticiones SET estado = 'descartada', actualizada_en = now()
    WHERE id = ${id} AND hogar_id = ${hogarId} AND estado IN ('pendiente', 'propuesta')
    RETURNING id
  `
  return filas.length ? una(hogarId, id) : null
}

export async function aprobar(hogarId, id, validar) {
  const [reservada] = await sql`
    UPDATE peticiones SET estado = 'aprobada', actualizada_en = now()
    WHERE id = ${id} AND hogar_id = ${hogarId} AND estado = 'propuesta'
    RETURNING propuesta
  `
  if (!reservada) return null

  const creadas = []
  try {
    for (const receta of reservada.propuesta) {
      const errores = validar(receta)
      if (errores.length) {
        const error = new Error(`propuesta inválida: ${errores.join('; ')}`)
        error.status = 422
        throw error
      }
      const nueva = await recetasService.create(hogarId, null, receta)
      creadas.push(nueva.id)
    }
  } catch (err) {
    for (const recetaId of creadas) await recetasService.remove(recetaId)
    await sql`
      UPDATE peticiones SET estado = 'propuesta', actualizada_en = now() WHERE id = ${id}
    `
    throw err
  }

  await sql`UPDATE peticiones SET receta_ids = ${creadas}::uuid[] WHERE id = ${id}`
  return una(hogarId, id)
}
