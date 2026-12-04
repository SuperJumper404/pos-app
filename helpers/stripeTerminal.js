const isTerminalMethod = (method) => {
  const value = method && typeof method === 'object'
    ? method.payment_provider || method.value || method.payment_method
    : method
  return typeof value === 'string' &&
    ['stripe_terminal', 'mollie_terminal', 'terminal', 'stripe terminal', 'mollie terminal'].includes(value.trim().toLowerCase())
}

const terminalProvider = (source) => {
  const value = source && typeof source === 'object'
    ? source.provider || source.terminal_provider || source.payment_provider
    : source
  return value === 'mollie' || value === 'mollie_terminal' ? 'mollie' : 'stripe'
}

const terminalPaymentMethod = (source) => `${terminalProvider(source)}_terminal`
const terminalPaymentReference = (id, source) =>
  terminalProvider(source) === 'mollie' ? { id, provider: 'mollie' } : id

const isTerminalPaymentPending = (payment) =>
  Boolean(payment && ['creating', 'processing'].includes(payment.status))

const terminalReaderLabel = (source = {}) =>
  [source.readerLabel, source.terminal_reader_label, source.reader_label, source.label]
    .find(value => typeof value === 'string' && value.trim())?.trim() || 'TPE'

const hasSettledTerminalAllocations = (payment) => Boolean(payment &&
  payment.status === 'succeeded' && Array.isArray(payment.orderIds) &&
  Array.isArray(payment.allocations) && payment.allocations.length > 0 &&
  payment.allocations.length === payment.orderIds.length &&
  new Set(payment.allocations.map((a) => a && a.orderId)).size === payment.orderIds.length &&
  payment.allocations.every((a) => a && Number.isSafeInteger(a.orderId) && a.orderId > 0 &&
    payment.orderIds.includes(a.orderId) && Number.isSafeInteger(a.amountCents) && a.amountCents >= 0) &&
  Number.isSafeInteger(payment.amountCents) &&
  payment.allocations.reduce((sum, a) => sum + a.amountCents, 0) === payment.amountCents)

const terminalPaymentMessage = (payment) => {
  const status = payment && payment.status
  if (status === 'failed') {
    return terminalErrorMessage(payment.failureCode) || TERMINAL_ERROR_MESSAGES.TERMINAL_PAYMENT_FAILED
  }
  const messages = {
    creating: 'Preparation du paiement sur le terminal.',
    processing: 'Paiement en cours sur le terminal.',
    succeeded: 'Paiement accepte.',
    canceled: 'Paiement annule.',
  }
  return messages[status] || 'Statut du paiement indisponible.'
}

const TERMINAL_ERROR_MESSAGES = {
  LOYALTY_REQUOTE_REQUIRED: 'Confirmez à nouveau la récompense et son coût en points.',
  LOYALTY_INSUFFICIENT_POINTS: 'Votre solde disponible a changé. Retrouvez votre carte.',
  LOYALTY_REWARD_UNAVAILABLE: 'Cette récompense n’est plus disponible.',
  LOYALTY_REWARD_CONDITIONS: 'La commande ne remplit plus les conditions de cette récompense.',
  LOYALTY_NOT_STACKABLE: 'Cette récompense ne peut pas être cumulée avec cette remise.',
  LOYALTY_DISABLED: 'Le programme de fidélité est suspendu.',
  LOYALTY_NOT_FOUND: 'Cette carte de fidélité est introuvable.',
  LOYALTY_UNAVAILABLE: 'La fidélité est momentanément indisponible.',
  LOYALTY_COUNTER_PAYMENT_REQUIRED: 'Ce montant doit être réglé au comptoir.',
  LOYALTY_FORBIDDEN: 'Cette carte ne peut pas être utilisée pour cette commande.',
  LOYALTY_PAYMENT_ACTIVE: 'Un paiement est déjà en cours.',
  LOYALTY_ALREADY_RESERVED: 'Une récompense est déjà réservée.',
  LOYALTY_ORDER_ASSIGNED: 'Cette commande est associée à une autre carte.',
  LOYALTY_INVALID: 'Vérifiez la sélection de fidélité.',
  LOYALTY_CONFIRMATION_REQUIRED: 'Confirmez l’utilisation de vos points.',
  TERMINAL_INVALID_INPUT: 'Parametres du terminal invalides.',
  TERMINAL_FORBIDDEN: 'Acces au terminal refuse.',
  TERMINAL_INVALID_ASSIGNEE: 'Le compte assigne doit etre un employe actif du restaurant.',
  TERMINAL_ASSIGNMENT_CONFLICT: 'Cette affectation de terminal est deja utilisee.',
  TERMINAL_READER_NOT_FOUND: 'Terminal introuvable.',
  TERMINAL_READER_INACTIVE: 'Ce terminal est desactive.',
  TERMINAL_REGISTRATION_BUSY: 'Une connexion de terminal est deja en cours.',
  TERMINAL_INVALID_ORDERS: 'Ces commandes ne peuvent pas etre encaissees sur le terminal.',
  TERMINAL_ORDER_BUSY: 'Une commande a deja un paiement sur un autre terminal.',
  TERMINAL_NO_READER: 'Aucun terminal actif ne vous est assigne.',
  TERMINAL_READER_OFFLINE: 'Le terminal est hors ligne.',
  TERMINAL_READER_BUSY: 'Le terminal est occupe.',
  TERMINAL_CONNECT_NOT_READY: 'Le compte Stripe du restaurant ne permet pas les paiements.',
  TERMINAL_PAYMENT_NOT_FOUND: 'Paiement terminal introuvable.',
  TERMINAL_PAYMENT_CREATING: 'La preparation du paiement est en cours.',
  TERMINAL_RECOVERY_REQUIRED: 'Ce paiement doit etre verifie avant une nouvelle tentative.',
  TERMINAL_PAYMENT_FAILED: 'Le paiement sur le terminal a echoue.',
  TERMINAL_STRIPE_ERROR: 'Le service Stripe est indisponible.',
  TERMINAL_MOLLIE_NOT_READY: 'Le compte Mollie du restaurant ne permet pas les paiements.',
  MOLLIE_REAUTHORIZE: 'Relancez la connexion Mollie de cet établissement.',
  MOLLIE_UNAVAILABLE: 'Le service Mollie est indisponible.',
  MOLLIE_UNREACHABLE: 'Mollie ne répond pas. Vérifiez le dernier état du paiement.',
  MOLLIE_REFRESH_FAILED: 'Impossible de renouveler la connexion Mollie.',
  MOLLIE_RESPONSE_INVALID: 'La réponse de Mollie est invalide.',
  MOLLIE_API_ERROR: 'Mollie a refusé la demande. Vérifiez le paiement avant de réessayer.',
  PAYMENT_PROVIDER_CHANGED: 'Le prestataire de paiement a changé. Actualisez cette page.',
  TERMINAL_CLEANUP_FAILED: 'Une verification du terminal est necessaire.',
  TERMINAL_INTERNAL_ERROR: 'Impossible de gerer le terminal.',
  TERMINAL_INVALID_RESPONSE: 'Reponse du terminal invalide.',
  TERMINAL_REQUEST_FAILED: 'Impossible de contacter le terminal.',
}

const terminalErrorMessage = (code) =>
  typeof code === 'string' && Object.prototype.hasOwnProperty.call(TERMINAL_ERROR_MESSAGES, code)
    ? TERMINAL_ERROR_MESSAGES[code]
    : null

module.exports = {
  terminalReaderLabel,
  terminalProvider,
  terminalPaymentMethod,
  terminalPaymentReference,
  terminalErrorMessage,
  isTerminalMethod,
  isTerminalPaymentPending,
  hasSettledTerminalAllocations,
  terminalPaymentMessage,
}
