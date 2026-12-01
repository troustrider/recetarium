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
  const [peticion] = await sql`
    SELECT propuesta FROM peticiones
    WHERE id = ${id} AND hogar_id = ${hogarId} AND estado = 'propuesta'
  `
  if (!peticion) return null

  for (const receta of peticion.propuesta) {
    const errores = validar(receta)
    if (errores.length) {
      const error = new Error(`propuesta inválida: ${errores.join('; ')}`)
      error.status = 422
      throw error
    }
  }
  const preparadas = []
  for (const receta of peticion.propuesta)
    preparadas.push(await recetasService.prepararCreacion(hogarId, null, receta, id))
  const ids = preparadas.map((p) => p.id)

  // Si otra aprobación gana la carrera, el UPDATE no reserva nada y las
  // inserciones, condicionadas a la reserva, tampoco escriben.
  const [reservada] = await sql.transaction([
    sql`
      UPDATE peticiones SET estado = 'aprobada', receta_ids = ${ids}::uuid[], actualizada_en = now()
      WHERE id = ${id} AND hogar_id = ${hogarId} AND estado = 'propuesta'
      RETURNING id
    `,
    ...preparadas.flatMap((p) => p.consultas),
  ])
  if (reservada.length === 0) return null
  return una(hogarId, id)
}
