import * as peticionesService from '../services/peticionesService.js'
import { validar as validarReceta } from './recetasController.js'
import { hogarDe } from '../lib/hogar.js'

const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const noEncontrada = (res) => res.status(404).json({ error: 'Petición no encontrada o ya resuelta' })

export async function listar(req, res) {
  res.json(await peticionesService.listar(hogarDe(req)))
}

export async function crear(req, res) {
  const texto = typeof req.body?.texto === 'string' ? req.body.texto.trim() : ''
  if (texto.length < 3 || texto.length > 1000)
    return res.status(400).json({ error: 'Describe la receta en 3 a 1000 caracteres' })
  const hogarId = hogarDe(req)
  if ((await peticionesService.pendientesDe(hogarId)) >= peticionesService.MAX_PENDIENTES)
    return res.status(429).json({ error: 'Hay demasiadas peticiones sin atender todavía' })
  res.status(201).json(await peticionesService.crear(hogarId, req.usuario.id, texto))
}

export async function aprobar(req, res) {
  if (!RE_UUID.test(req.params.id)) return noEncontrada(res)
  const peticion = await peticionesService.aprobar(hogarDe(req), req.params.id, validarReceta)
  if (!peticion) return noEncontrada(res)
  res.json(peticion)
}

export async function descartar(req, res) {
  if (!RE_UUID.test(req.params.id)) return noEncontrada(res)
  const peticion = await peticionesService.descartar(hogarDe(req), req.params.id)
  if (!peticion) return noEncontrada(res)
  res.json(peticion)
}
