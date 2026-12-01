import { Router } from 'express'
import * as c from '../controllers/peticionesController.js'
import { requireUser } from '../lib/auth.js'

const router = Router()

/**
 * @swagger
 * /peticiones:
 *   get:
 *     summary: Peticiones al chef del hogar, de la más reciente a la más antigua
 *     tags: [Peticiones]
 *     responses:
 *       200: { description: Hasta 50 peticiones con su estado y, si la hay, la propuesta }
 *       401: { description: Sesión requerida }
 *   post:
 *     summary: Pedir una receta al chef en texto libre
 *     tags: [Peticiones]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [texto]
 *             properties:
 *               texto: { type: string, minLength: 3, maxLength: 1000 }
 *     responses:
 *       201: { description: Petición en cola }
 *       400: { description: Texto vacío o demasiado largo }
 *       429: { description: Demasiadas peticiones pendientes en el hogar }
 * /peticiones/{id}/aprobar:
 *   post:
 *     summary: Publicar en el catálogo las recetas que propuso el chef
 *     tags: [Peticiones]
 *     responses:
 *       200: { description: Petición aprobada, con los ids de las recetas creadas }
 *       404: { description: No existe en este hogar o no tiene propuesta pendiente }
 *       422: { description: La propuesta no pasa la validación de recetas }
 * /peticiones/{id}/descartar:
 *   post:
 *     summary: Retirar una petición o rechazar su propuesta
 *     tags: [Peticiones]
 *     responses:
 *       200: { description: Petición descartada }
 *       404: { description: No existe en este hogar o ya estaba resuelta }
 */
router.get('/', requireUser, c.listar)
router.post('/', requireUser, c.crear)
router.post('/:id/aprobar', requireUser, c.aprobar)
router.post('/:id/descartar', requireUser, c.descartar)

export default router
