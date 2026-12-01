import { describe, it, expect } from 'vitest'
import { escalarPaso, tieneCantidadesEscalables } from '../utils/escalarPasos'

describe('escalarPasos', () => {
  it('escala solo lo marcado y quita las llaves', () => {
    expect(escalarPaso('Sofríe {1 cebolla} y {300 g} de carne.', 2)).toBe('Sofríe 2 cebollas y 600 g de carne.')
  })

  it('no toca tiempos, temperaturas ni tamaños de utensilio', () => {
    const paso = 'Dora {300 g} de pollo en una sartén de 24 cm 8-10 min hasta 74°C.'
    expect(escalarPaso(paso, 2)).toBe('Dora 600 g de pollo en una sartén de 24 cm 8-10 min hasta 74°C.')
  })

  it('con multiplicador 1 solo limpia las llaves', () => {
    expect(escalarPaso('Añade {2 cucharadas} de soja.', 1)).toBe('Añade 2 cucharadas de soja.')
  })

  it('produce fracciones legibles al reducir', () => {
    expect(escalarPaso('Usa {1 vaso} de arroz.', 0.5)).toBe('Usa ½ vaso de arroz.')
  })

  it('entiende fracciones unicode de entrada', () => {
    expect(escalarPaso('Añade {½ cucharadita} de sal.', 2)).toBe('Añade 1 cucharadita de sal.')
  })

  it('concuerda el número de las unidades contables', () => {
    expect(escalarPaso('Pon {1 vaso} de arroz y {1 cucharada} de soja.', 2)).toBe('Pon 2 vasos de arroz y 2 cucharadas de soja.')
    expect(escalarPaso('Añade {2 cucharadas} de soja.', 0.5)).toBe('Añade 1 cucharada de soja.')
  })

  it('no pluraliza las unidades de masa o volumen', () => {
    expect(escalarPaso('Añade {300 g} de carne y {100 ml} de leche.', 2)).toBe('Añade 600 g de carne y 200 ml de leche.')
  })

  it('escala el agua de cocción junto con su sal', () => {
    const paso = 'Pon a hervir {2 litros} de agua con {20 g} de sal.'
    expect(escalarPaso(paso, 2)).toBe('Pon a hervir 4 litros de agua con 40 g de sal.')
  })

  it('escala las piezas que fabrica el propio plato', () => {
    expect(escalarPaso('Forma {12 albóndigas} del tamaño de una nuez.', 2))
      .toBe('Forma 24 albóndigas del tamaño de una nuez.')
    expect(escalarPaso('Haz {5 huecos} en la salsa.', 0.4)).toBe('Haz 2 huecos en la salsa.')
  })

  it('detecta si un paso trae cantidades escalables', () => {
    expect(tieneCantidadesEscalables(['Cuece {1 vaso} de arroz 12 min.'])).toBe(true)
    expect(tieneCantidadesEscalables(['Cuece el arroz 12 min.'])).toBe(false)
  })

  it('concuerda el número de las piezas y sus adjetivos', () => {
    expect(escalarPaso('Corta {1 pimiento rojo} y {¾ cebolla roja}.', 3)).toBe('Corta 3 pimientos rojos y 2¼ cebollas rojas.')
    expect(escalarPaso('Exprime {1 limón} y ralla {1 calabacín}.', 2)).toBe('Exprime 2 limones y ralla 2 calabacines.')
    expect(escalarPaso('Pela {1 diente de ajo}.', 3)).toBe('Pela 3 dientes de ajo.')
  })

  it('vuelve al singular al reducir', () => {
    expect(escalarPaso('Bate {2 huevos} con {2 limones}.', 0.5)).toBe('Bate 1 huevo con 1 limón.')
    expect(escalarPaso('Corta {2 pimientos verdes} y {2 tortillas de maíz}.', 0.5)).toBe('Corta 1 pimiento verde y 1 tortilla de maíz.')
    expect(escalarPaso('Calienta {2 panes de pita} y {2 sobres} de levadura.', 0.5)).toBe('Calienta 1 pan de pita y 1 sobre de levadura.')
  })

  it('no toca unidades, preposiciones ni palabras que ya concuerdan', () => {
    expect(escalarPaso('Añade {1 l} de caldo y {1 de cebolla}.', 3)).toBe('Añade 3 l de caldo y 3 de cebolla.')
    expect(escalarPaso('Añade {1 anís estrellado}.', 2)).toBe('Añade 2 anís estrellados.')
  })

  it('escribe octavos y coma decimal en vez de decimales con punto', () => {
    expect(escalarPaso('Sala con {¼ cucharadita} y corta {¾ cebolla}.', 1.5)).toBe('Sala con ⅜ cucharadita y corta 1⅛ cebollas.')
    expect(escalarPaso('Añade {1 cucharadita} de sal.', 1.2)).toBe('Añade 1,2 cucharaditas de sal.')
  })
})
