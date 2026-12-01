import { describe, it, expect } from 'vitest'
import { normalizar, canonNombre, canonUnidad, claveIngrediente, formatNumero, formatCantidad } from '../utils/ingredientes'

describe('normalizar', () => {
  it('quita acentos, espacios y mayúsculas', () => {
    expect(normalizar('  Brócoli  ')).toBe('brocoli')
    expect(normalizar('ATÚN')).toBe('atun')
    expect(normalizar('Jamón Serrano')).toBe('jamon serrano')
  })

  it('también quita la eñe', () => {
    expect(normalizar('piña')).toBe('pina')
    expect(normalizar('puñado')).toBe('punado')
  })

  it('no toca los espacios interiores', () => {
    expect(normalizar('aceite  de   oliva')).toBe('aceite  de   oliva')
  })
})

describe('canonUnidad', () => {
  it('unifica abreviaturas y plurales', () => {
    expect(canonUnidad('harina', 'cda')).toBe('cucharada')
    expect(canonUnidad('harina', 'cdas')).toBe('cucharada')
    expect(canonUnidad('harina', 'cucharadas')).toBe('cucharada')
    expect(canonUnidad('harina', 'gr')).toBe('g')
    expect(canonUnidad('harina', 'gramos')).toBe('g')
    expect(canonUnidad('huevo', 'unidades')).toBe('ud')
    expect(canonUnidad('ajo', 'dientes')).toBe('diente')
  })

  it('convierte a "al gusto" los condimentos básicos, sea cual sea la unidad', () => {
    expect(canonUnidad('sal', 'g')).toBe('al gusto')
    expect(canonUnidad('pimienta', 'cda')).toBe('al gusto')
    expect(canonUnidad('Sal y pimienta', 'pizca')).toBe('al gusto')
  })

  it('convierte la unidad pizca en "al gusto"', () => {
    expect(canonUnidad('orégano', 'pizca')).toBe('al gusto')
    expect(canonUnidad('orégano', 'al gusto')).toBe('al gusto')
  })

  it('pero el plural "pizcas" se queda en pizca, no en "al gusto"', () => {
    expect(canonUnidad('orégano', 'pizcas')).toBe('pizca')
  })

  it('deja pasar tal cual una unidad que no conoce', () => {
    expect(canonUnidad('masa', 'bloque')).toBe('bloque')
  })
})

describe('canonNombre', () => {
  it('unifica los nombres de la col para que la lista no la duplique', () => {
    expect(canonNombre('col blanca')).toBe('col')
    expect(canonNombre('Repollo')).toBe('col')
    expect(canonNombre('coles blancas')).toBe('col')
    expect(claveIngrediente(canonNombre('col blanca'), 'g')).toBe(claveIngrediente(canonNombre('repollo'), 'g'))
  })

  it('no toca las variedades que sí son otro producto', () => {
    expect(canonNombre('col china')).toBe('col china')
    expect(canonNombre('col rizada congelada')).toBe('col rizada congelada')
    expect(canonNombre('pechuga de pollo')).toBe('pechuga de pollo')
  })
})

describe('claveIngrediente', () => {
  it('agrupa el mismo ingrediente escrito de formas distintas', () => {
    expect(claveIngrediente('Brócoli', 'gr')).toBe(claveIngrediente('brocoli', 'gramos'))
    expect(claveIngrediente('Ajo', 'dientes')).toBe(claveIngrediente('ajo', 'diente'))
  })

  it('separa el mismo nombre con unidades de distinta naturaleza', () => {
    expect(claveIngrediente('tomate', 'ud')).not.toBe(claveIngrediente('tomate', 'g'))
  })

  it('junta sal y pimienta bajo "al gusto" venga como venga', () => {
    expect(claveIngrediente('sal', 'g')).toBe('sal__al gusto')
    expect(claveIngrediente('sal', 'cda')).toBe('sal__al gusto')
  })

  it('mantiene el formato nombre__unidad', () => {
    expect(claveIngrediente('pechuga de pollo', 'g')).toBe('pechuga de pollo__g')
  })
})

describe('formatNumero', () => {
  it('deja los enteros sin decimales', () => {
    expect(formatNumero(2)).toBe('2')
    expect(formatNumero(0)).toBe('0')
  })

  it('usa fracciones unicode en los cuartos y tercios', () => {
    expect(formatNumero(0.5)).toBe('½')
    expect(formatNumero(0.25)).toBe('¼')
    expect(formatNumero(0.75)).toBe('¾')
    expect(formatNumero(1 / 3)).toBe('⅓')
    expect(formatNumero(2 / 3)).toBe('⅔')
  })

  it('compone entero más fracción', () => {
    expect(formatNumero(1.5)).toBe('1½')
    expect(formatNumero(2.25)).toBe('2¼')
  })

  it('cae a decimal cuando la fracción no está en la tabla', () => {
    expect(formatNumero(2.4)).toBe('2,4')
    expect(formatNumero(0.1)).toBe('0,1')
  })

  it('usa octavos al escalar cuartos', () => {
    expect(formatNumero(0.375)).toBe('⅜')
    expect(formatNumero(1.125)).toBe('1⅛')
    expect(formatNumero(0.125)).toBe('⅛')
  })

  it('redondea los restos de coma flotante', () => {
    expect(formatNumero(0.1 * 3 * 10)).toBe('3')
    expect(formatNumero(1.9999)).toBe('2')
  })
})

describe('formatCantidad', () => {
  it('omite la unidad en las piezas contadas', () => {
    expect(formatCantidad(2, 'ud')).toBe('2')
    expect(formatCantidad(0.5, 'ud')).toBe('½')
  })

  it('concuerda la unidad con la cantidad', () => {
    expect(formatCantidad(3.75, 'cucharadita')).toBe('3¾ cucharaditas')
    expect(formatCantidad(1, 'cucharada')).toBe('1 cucharada')
    expect(formatCantidad(300, 'g')).toBe('300 g')
    expect(formatCantidad(2, 'diente')).toBe('2 dientes')
  })

  it('ignora la cantidad en lo que va al gusto', () => {
    expect(formatCantidad(1, 'al gusto')).toBe('al gusto')
    expect(formatCantidad(999, 'al gusto')).toBe('al gusto')
  })

  it('escribe cantidad y unidad en el resto', () => {
    expect(formatCantidad(300, 'g')).toBe('300 g')
    expect(formatCantidad(1.5, 'cucharada')).toBe('1½ cucharadas')
  })
})
