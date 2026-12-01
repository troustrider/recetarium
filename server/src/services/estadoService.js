import sql from '../lib/db.js'

const CAMPOS = ['plan', 'despensa', 'extras', 'pendientes', 'preferencias']

// Los cuatro primeros son listas; las preferencias son un objeto. Sin esto, un
// hogar que nunca las ha tocado recibiría [] y el front tendría que adivinar.
const VACIO = { preferencias: {} }

function columna(campo) {
  if (!CAMPOS.includes(campo)) throw new Error(`Campo de estado no permitido: ${campo}`)
  return sql.unsafe(campo)
}

function vacio(campo) {
  return JSON.stringify(VACIO[campo] ?? [])
}

// La versión es la huella del valor guardado: no pide columna nueva y cambia
// exactamente cuando cambia el campo, no cuando cambia otro del mismo hogar.
export async function getCampo(hogarId, campo) {
  const col = columna(campo)
  const [row] = await sql`
    SELECT v.valor, md5(v.valor::text) AS version
    FROM (SELECT COALESCE(
      (SELECT ${col} FROM app_estado WHERE hogar_id = ${hogarId}),
      ${vacio(campo)}::jsonb
    ) AS valor) v
  `
  return { valor: row.valor, version: row.version }
}

/** Con `version`, solo escribe si el campo sigue como se leyó; si no, devuelve `null`. */
export async function setCampo(hogarId, campo, valor, version = null) {
  const col = columna(campo)
  const [row] = await sql`
    INSERT INTO app_estado (hogar_id, ${col}, updated_at)
    VALUES (${hogarId}, ${JSON.stringify(valor)}, now())
    ON CONFLICT (hogar_id) DO UPDATE SET ${col} = EXCLUDED.${col}, updated_at = now()
    WHERE ${version}::text IS NULL
       OR md5(COALESCE(app_estado.${col}, ${vacio(campo)}::jsonb)::text) = ${version}
    RETURNING ${col} AS valor, md5(${col}::text) AS version
  `
  return row ? { valor: row.valor, version: row.version } : null
}
