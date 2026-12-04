const PAYMENT_METHOD_OPTIONS = [
  {
    text: 'Carte bancaire',
    value: 'Carte bancaire',
    icon: 'mdi-credit-card',
    tone: 'card',
    aliases: ['Carte', 'Carte Bleu', 'Carte Bleu ', 'CB'],
  },
  {
    text: 'Espèces',
    value: 'Espèces',
    icon: 'mdi-cash-multiple',
    tone: 'cash',
    aliases: ['Espèce', 'Espèces '],
  },
  {
    text: 'Ticket restaurant',
    value: 'Ticket restaurant',
    icon: 'mdi-ticket-confirmation',
    tone: 'voucher',
    aliases: ['Ticket resto', 'Ticket Restaurant', 'Tickets Restaurants'],
  },
  {
    text: 'Chèque',
    value: 'Chèque',
    icon: 'mdi-checkbook',
    tone: 'cheque',
    aliases: ['Cheque', 'Cheques', 'Chèques'],
  },
]

const normalizeText = (value) =>
  String(value || '')
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036F]/g, '')
    .toLowerCase()

const findPaymentMethodOption = (method) => {
  const normalized = normalizeText(method)
  return PAYMENT_METHOD_OPTIONS.find((option) => {
    const names = [option.text, option.value, ...(option.aliases || [])]
    return names.some((name) => normalizeText(name) === normalized)
  })
}

const getPaymentMethodTone = (method) => {
  if (['stripe_terminal', 'mollie_terminal'].includes(method)) return 'terminal'
  const option = findPaymentMethodOption(method)
  return option ? option.tone : 'card'
}

const normalizePaymentMethod = (method, provider) => {
  const candidate = method && typeof method === 'object'
    ? method.value || method.text || method.name
    : method
  if (['mollie_terminal', 'mollie terminal'].includes(normalizeText(provider)) ||
    ['mollie_terminal', 'mollie terminal'].includes(normalizeText(candidate)) ||
    normalizeText(candidate).includes('tpe mollie')) return 'TPE Mollie'
  if (normalizeText(provider) === 'mollie' || normalizeText(candidate) === 'mollie') return 'Mollie'
  if (['stripe_terminal', 'stripe terminal'].includes(normalizeText(provider)) ||
    normalizeText(candidate).includes('tpe stripe') || normalizeText(candidate).includes('stripe terminal')) return 'TPE Stripe'
  if (normalizeText(provider).includes('stripe')) return 'Stripe'
  if (normalizeText(candidate).includes('stripe')) return 'Stripe'
  if (normalizeText(candidate) === 'autre') return 'Carte bancaire'
  if (normalizeText(candidate) === 'mixte') return 'Mixte'
  const option = findPaymentMethodOption(candidate)
  return option ? option.value : (String(candidate || '').trim() ? 'Carte bancaire' : '')
}

const normalizePaymentMethods = (methods) => {
  const source = Array.isArray(methods) ? methods : []
  const normalized = source.map(normalizePaymentMethod).filter(Boolean)
  return [...new Set(normalized)]
}

const normalizePaymentSummary = (rows) => {
  const source = Array.isArray(rows) ? rows : []
  const grouped = new Map()

  source.forEach((row) => {
    const payment = normalizePaymentMethod(
      row && row.payment,
      row && row.payment_provider
    )
    if (!payment) return

    const key = normalizeText(payment)
    const hasOrderCount =
      Object.prototype.hasOwnProperty.call(row || {}, 'orders_count')
    const existing = grouped.get(key) || {
      ...row,
      payment,
      total: 0,
      ...(hasOrderCount ? { orders_count: 0 } : {}),
    }
    const next = {
      ...existing,
      payment,
      total:
        Math.round(
          ((Number(existing.total) || 0) + (Number(row.total) || 0)) * 100
        ) / 100,
    }

    if (
      hasOrderCount ||
      Object.prototype.hasOwnProperty.call(existing, 'orders_count')
    ) {
      next.orders_count =
        (Number(existing.orders_count) || 0) +
        (Number(row && row.orders_count) || 0)
    }

    grouped.set(key, next)
  })

  return Array.from(grouped.values())
}

const getPaymentMethodOptions = (methods, reader = null) => {
  const normalized = normalizePaymentMethods(methods)
  const active = normalized.length
    ? normalized
    : PAYMENT_METHOD_OPTIONS.map((option) => option.value)
  const options = active
    .map((method) => findPaymentMethodOption(method))
    .filter(Boolean)
  if (reader && reader.isActive) options.push({
    text: require('./stripeTerminal').terminalReaderLabel(reader),
    value: require('./stripeTerminal').terminalPaymentMethod(reader), icon: 'mdi-contactless-payment', tone: 'terminal',
  })
  return options
}

module.exports = {
  PAYMENT_METHOD_OPTIONS,
  getPaymentMethodOptions,
  getPaymentMethodTone,
  normalizePaymentMethod,
  normalizePaymentMethods,
  normalizePaymentSummary,
}
