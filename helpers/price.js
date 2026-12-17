const { parsePrice, roundPrice, formatPrice } = require('./price-functions')

const { weightLabel } = require('./weightedProduct')

const price = {
  methods: {
    weightLabel,
    parsePrice,
    roundPrice,
    formatPrice,
    formatCurrency(value) {
      return `${formatPrice(value)} €`
    },
    conversiRp(value) {
      return formatPrice(value)
    },
  },
}

export { parsePrice, roundPrice, formatPrice }
export default price
