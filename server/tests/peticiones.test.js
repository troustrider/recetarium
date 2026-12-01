import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import sql from '../src/lib/db.js'
import { arrancarServidor, api, crearSesion, crearHogar, recetaValida } from './helpers.js'

let servidor
let hogar
let cloe
let ajena
const recetasCreadas = []

beforeAll(async () => {
  servidor = await arrancarServidor()
  hogar = await crearHogar('Hogar peticiones')
  const otro = await crearHogar('Hogar ajeno')
  cloe = api(servidor.base, (await crearSesion({ rol: 'usuario', hogarId: hogar.id })).token)
  ajena = api(servidor.base, (await crearSesion({ rol: 'usuario', hogarId: otro.id })).token)
})

afterAll(async () => {
  if (recetasCreadas.length) await sql`DELETE FROM recetas WHERE id = ANY(${recetasCreadas}::uuid[])`
  await servidor.cerrar()
})

async function pedir(texto = 'Algo turco con garbanzos') {
  const res = await cloe.post('/peticiones', { texto })
  expect(res.status).toBe(201)
  return res.json()
}

async function proponer(id, lote) {
  await sql`
    UPDATE peticiones SET estado = 'propuesta', propuesta = ${JSON.stringify(lote)}::jsonb, nota = 'Con garbanzo cocido'
    WHERE id = ${id}`
}

describe('cola de peticiones al chef', () => {
  it('guarda la petición pendiente y con autor', async () => {
    const p = await pedir('  Menemen para desayunar  ')
    expect(p.estado).toBe('pendiente')
    expect(p.texto).toBe('Menemen para desayunar')
    expect(p.autor).toBe('Helper')
    expect(p.propuesta).toBeNull()

    const lista = await (await cloe.get('/peticiones')).json()
    expect(lista.map((x) => x.id)).toContain(p.id)
  })

  it('rechaza un texto vacío o demasiado largo', async () => {
    expect((await cloe.post('/peticiones', { texto: '  ' })).status).toBe(400)
    expect((await cloe.post('/peticiones', { texto: 'x'.repeat(1001) })).status).toBe(400)
    expect((await cloe.post('/peticiones', {})).status).toBe(400)
  })

  it('otro hogar ni la ve ni la toca', async () => {
    const p = await pedir()
    const lista = await (await ajena.get('/peticiones')).json()
    expect(lista.some((x) => x.id === p.id)).toBe(false)
    expect((await ajena.post(`/peticiones/${p.id}/descartar`)).status).toBe(404)
    await proponer(p.id, [recetaValida({ nombre: 'Ajena no la publica' })])
    expect((await ajena.post(`/peticiones/${p.id}/aprobar`)).status).toBe(404)
  })

  it('sin propuesta no se puede aprobar', async () => {
    const p = await pedir()
    expect((await cloe.post(`/peticiones/${p.id}/aprobar`)).status).toBe(404)
    expect((await cloe.post('/peticiones/no-uuid/aprobar')).status).toBe(404)
  })

  it('aprobar publica las recetas en el catálogo común una sola vez', async () => {
    const p = await pedir()
    await proponer(p.id, [
      recetaValida({ nombre: 'Propuesta uno' }),
      recetaValida({ nombre: 'Propuesta dos', tipo: 'desayuno' }),
    ])

    const res = await cloe.post(`/peticiones/${p.id}/aprobar`)
    expect(res.status).toBe(200)
    const aprobada = await res.json()
    recetasCreadas.push(...aprobada.recetaIds)
    expect(aprobada.estado).toBe('aprobada')
    expect(aprobada.recetaIds).toHaveLength(2)

    const receta = await (await cloe.get(`/recetas/${aprobada.recetaIds[1]}`)).json()
    expect(receta.nombre).toBe('Propuesta dos')
    expect(receta.tipo).toBe('desayuno')
    expect(receta.privada).toBe(false)

    expect((await cloe.post(`/peticiones/${p.id}/aprobar`)).status).toBe(404)
  })

  it('una propuesta inválida no deja recetas a medias y sigue pendiente de revisar', async () => {
    const p = await pedir()
    await proponer(p.id, [recetaValida({ nombre: 'Válida que no debe quedar' }), recetaValida({ nombre: 'Rota', pasos: [] })])

    const res = await cloe.post(`/peticiones/${p.id}/aprobar`)
    expect(res.status).toBe(422)

    const [fila] = await sql`SELECT estado, receta_ids FROM peticiones WHERE id = ${p.id}`
    expect(fila).toEqual({ estado: 'propuesta', receta_ids: null })
    const huerfanas = await sql`
      SELECT id FROM recetas WHERE nombre = 'Válida que no debe quedar' AND borrada_en IS NULL`
    expect(huerfanas).toHaveLength(0)
  })

  it('descartar cierra la petición y no se repite', async () => {
    const p = await pedir()
    const res = await cloe.post(`/peticiones/${p.id}/descartar`)
    expect(res.status).toBe(200)
    expect((await res.json()).estado).toBe('descartada')
    expect((await cloe.post(`/peticiones/${p.id}/descartar`)).status).toBe(404)
  })

  it('limita las pendientes por hogar', async () => {
    const lleno = await crearHogar('Hogar lleno')
    const quien = api(servidor.base, (await crearSesion({ rol: 'usuario', hogarId: lleno.id })).token)
    for (let i = 0; i < 10; i++) expect((await quien.post('/peticiones', { texto: `Petición ${i}` })).status).toBe(201)
    expect((await quien.post('/peticiones', { texto: 'Una más' })).status).toBe(429)
  })
})
