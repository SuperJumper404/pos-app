const { parsePrice, roundPrice } = require('./price-functions')

const validGrams = grams => Number.isSafeInteger(grams) && grams > 0 && grams <= 15000

function weighedAmount(pricePerKg, grams) {
  const cents = Math.round(roundPrice(pricePerKg) * 100)
  if (!validGrams(grams) || cents <= 0 || !Number.isSafeInteger(cents * grams)) return 0
  return Math.round(cents * grams / 1000) / 100
}

function weighedCartLine(product, grams) {
  const price = weighedAmount(product.price, grams)
  if (!price || product.sale_unit !== 'kg') return null
  return {
    ...product,
    price_per_kg: roundPrice(product.price),
    weight_grams: grams,
    selectedChoiceIds: [],
    selections: [],
    customizationList: [],
    qty: 1,
    price,
    subtotal: price,
  }
}

function weightLabel(item, currency = '€') {
  const grams = Number(item.weight_grams)
  if (!validGrams(grams)) return ''
  const rate = parsePrice(item.price_per_kg)
  return rate > 0
    ? `${grams} g x ${rate.toFixed(2).replace('.', ',')} ${currency}/kg`
    : `${grams} g`
}

module.exports = { validGrams, weighedAmount, weighedCartLine, weightLabel }
