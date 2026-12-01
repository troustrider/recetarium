import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChefHat, Clock, Send } from 'lucide-react'
import {
  aprobarPeticion,
  descartarPeticion,
  getPeticiones,
  pedirReceta,
  type Peticion,
  type RecetaPropuesta,
} from '../api/peticiones'
import { useRecetasContext } from '../context'
import LoadingSpinner from '../components/shared/LoadingSpinner'
import ErrorMessage from '../components/shared/ErrorMessage'
import useTitulo from '../hooks/useTitulo'
import { escalarPasos } from '../utils/escalarPasos'
import { canonUnidad, capitalize, formatCantidad } from '../utils/ingredientes'

const MAX = 1000

const fecha = (v: string) =>
  new Date(v).toLocaleString('es-ES', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })

const TARJETA =
  'bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl shadow-sm dark:shadow-none p-4'

function Pedido({ p }: { p: Peticion }) {
  return (
    <p className="text-sm text-gray-700 dark:text-gray-300 whitespace-pre-line break-words">
      “{p.texto}”
      <span className="block mt-1 text-xs text-gray-400 dark:text-gray-500">
        {p.autor ?? 'Alguien'} · {fecha(p.creadaEn)}
      </span>
    </p>
  )
}

function Nota({ texto }: { texto: string | null }) {
  if (!texto) return null
  return (
    <p className="mt-3 flex gap-2 text-sm text-gray-800 dark:text-gray-200 bg-orange-50 dark:bg-orange-900/20 rounded-lg px-3 py-2">
      <ChefHat className="w-4 h-4 shrink-0 mt-0.5 text-orange-500" />
      <span className="break-words">{texto}</span>
    </p>
  )
}

function FichaPropuesta({ r }: { r: RecetaPropuesta }) {
  const datos = [
    r.tipo,
    `${r.tiempoPreparacion} min`,
    r.proteinas != null ? `${Math.round(r.proteinas)} g proteína` : null,
    r.calorias != null ? `${Math.round(r.calorias)} kcal por ración` : null,
  ].filter(Boolean)

  return (
    <details className="group rounded-lg border border-gray-100 dark:border-gray-800">
      <summary className="cursor-pointer list-none px-3 py-2.5 [&::-webkit-details-marker]:hidden">
        <span className="block font-semibold text-gray-900 dark:text-gray-100">{r.nombre}</span>
        <span className="block text-xs text-gray-500 dark:text-gray-400">
{datos.join(' · ')}</span>
        <span className="block mt-1 text-xs font-medium text-orange-500 dark:text-orange-400 group-open:hidden">
          Ver receta
        </span>
      </summary>
      <div className="px-3 pb-3 space-y-3 text-sm text-gray-700 dark:text-gray-300">
        <ul className="space-y-0.5">
          {r.ingredientes.map((i, n) => (
            <li key={n}>
              <span className="tabular-nums">{formatCantidad(i.cantidad, canonUnidad(i.nombre, i.unidad))}</span> {capitalize(i.nombre)}
            </li>
          ))}
        </ul>
        <ol className="list-decimal pl-5 space-y-1.5">
          {escalarPasos(r.pasos).map((paso, n) => (
            <li key={n}>{paso}</li>
          ))}
        </ol>
        {!!r.guarniciones?.length && (
          <p className="text-xs text-gray-500 dark:text-gray-400">Con: {r.guarniciones.join(', ')}</p>
        )}
        {!!r.consejos?.length && (
          <ul className="space-y-1 text-xs text-gray-500 dark:text-gray-400">
            {r.consejos.map((c, n) => (
              <li key={n}>{c}</li>
            ))}
          </ul>
        )}
      </div>
    </details>
  )
}

function Peticiones() {
  useTitulo('Pedir al chef')
  const { cargar: recargarRecetas } = useRecetasContext()
  const [peticiones, setPeticiones] = useState<Peticion[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [texto, setTexto] = useState('')
  const [ocupada, setOcupada] = useState<string | null>(null)

  const [intento, setIntento] = useState(0)

  useEffect(() => {
    let vigente = true
    getPeticiones()
      .then((d) => vigente && setPeticiones(d))
      .catch((e: Error) => vigente && setError(e.message))
    return () => {
      vigente = false
    }
  }, [intento])

  const cargar = useCallback(() => {
    setError(null)
    setIntento((n) => n + 1)
  }, [])

  function sustituir(nueva: Peticion) {
    setPeticiones((lista) => (lista ?? []).map((p) => (p.id === nueva.id ? nueva : p)))
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault()
    const limpio = texto.trim()
    if (limpio.length < 3) return
    setOcupada('nueva')
    setAviso(null)
    try {
      const nueva = await pedirReceta(limpio)
      setPeticiones((lista) => [nueva, ...(lista ?? [])])
      setTexto('')
    } catch (err) {
      setAviso((err as Error).message)
    } finally {
      setOcupada(null)
    }
  }

  async function resolver(id: string, accion: 'aprobar' | 'descartar') {
    setOcupada(id)
    setAviso(null)
    try {
      sustituir(await (accion === 'aprobar' ? aprobarPeticion(id) : descartarPeticion(id)))
      if (accion === 'aprobar') recargarRecetas()
    } catch (err) {
      setAviso((err as Error).message)
      cargar()
    } finally {
      setOcupada(null)
    }
  }

  if (error) return <ErrorMessage message={error} onRetry={cargar} />
  if (!peticiones) return <LoadingSpinner />

  const propuestas = peticiones.filter((p) => p.estado === 'propuesta')
  const enCola = peticiones.filter((p) => p.estado === 'pendiente')
  const resueltas = peticiones.filter((p) => p.estado === 'aprobada' || p.estado === 'descartada')

  return (
    <div className="space-y-6">
      <h1 className="font-display font-bold text-2xl text-gray-900 dark:text-gray-100">Pedir al chef</h1>

      <form onSubmit={enviar} className={TARJETA}>
        <label htmlFor="peticion" className="block text-sm font-semibold text-gray-900 dark:text-gray-100">
          ¿Qué te apetece?
        </label>
        <textarea
          id="peticion"
          value={texto}
          onChange={(e) => setTexto(e.target.value.slice(0, MAX))}
          rows={3}
          placeholder="Algo turco con garbanzos para cenar en 20 minutos"
          className="mt-2 w-full resize-none rounded-lg bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 px-3 py-2 text-base text-gray-900 dark:text-gray-100 placeholder-gray-400 outline-none focus:ring-2 focus:ring-orange-400"
        />
        <div className="mt-2 flex items-center justify-between gap-3">
          <span className="text-xs text-gray-400 tabular-nums">
            {texto.length}/{MAX}
          </span>
          <button
            type="submit"
            disabled={texto.trim().length < 3 || ocupada === 'nueva'}
            className="inline-flex items-center gap-2 rounded-lg bg-orange-500 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-40 active:scale-95 transition"
          >
            <Send className="w-4 h-4" />
            Pedir
          </button>
        </div>
      </form>

      {aviso && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {aviso}
        </p>
      )}

      {propuestas.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
            Para revisar
          </h2>
          {propuestas.map((p) => (
            <article key={p.id} className={TARJETA}>
              <Pedido p={p} />
              <Nota texto={p.nota} />
              <div className="mt-3 space-y-2">
                {p.propuesta?.map((r, n) => <FichaPropuesta key={n} r={r} />)}
              </div>
              <div className="mt-4 flex gap-2">
                <button
                  onClick={() => resolver(p.id, 'aprobar')}
                  disabled={ocupada !== null}
                  className="flex-1 rounded-lg bg-orange-500 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-40 active:scale-95 transition"
                >
                  {p.propuesta && p.propuesta.length > 1 ? 'Añadirlas' : 'Añadirla'}
                </button>
                <button
                  onClick={() => resolver(p.id, 'descartar')}
                  disabled={ocupada !== null}
                  className="rounded-lg px-4 py-2.5 text-sm font-medium text-gray-600 dark:text-gray-300 bg-gray-100 dark:bg-gray-800 disabled:opacity-40 active:scale-95 transition"
                >
                  Descartar
                </button>
              </div>
            </article>
          ))}
        </section>
      )}

      {enCola.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
            En cola
          </h2>
          {enCola.map((p) => (
            <article key={p.id} className={`${TARJETA} flex items-start gap-3`}>
              <Clock className="w-4 h-4 shrink-0 mt-0.5 text-gray-400" />
              <div className="min-w-0 flex-1">
                <Pedido p={p} />
              </div>
              <button
                onClick={() => resolver(p.id, 'descartar')}
                disabled={ocupada !== null}
                className="shrink-0 text-xs font-medium text-gray-500 dark:text-gray-400 disabled:opacity-40"
              >
                Retirar
              </button>
            </article>
          ))}
        </section>
      )}

      {resueltas.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
            Resueltas
          </h2>
          {resueltas.map((p) => (
            <article key={p.id} className={TARJETA}>
              <Pedido p={p} />
              <Nota texto={p.nota} />
              {p.estado === 'aprobada' ? (
                <ul className="mt-2 flex flex-wrap gap-2">
                  {p.recetaIds?.map((id, n) => (
                    <li key={id}>
                      <Link
                        to={`/recetas/${id}`}
                        className="inline-block rounded-full bg-orange-50 dark:bg-orange-900/20 px-3 py-1 text-xs font-medium text-orange-600 dark:text-orange-400"
                      >
                        {p.propuesta?.[n]?.nombre ?? 'Ver receta'}
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-xs text-gray-400 dark:text-gray-500">Descartada</p>
              )}
            </article>
          ))}
        </section>
      )}

      {peticiones.length === 0 && (
        <p className="text-sm text-gray-500 dark:text-gray-400">Sin peticiones todavía.</p>
      )}
    </div>
  )
}

export default Peticiones
