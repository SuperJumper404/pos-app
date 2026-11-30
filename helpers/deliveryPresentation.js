const status = {
  unassigned: { label: 'À attribuer', tone: 'attention' },
  assigned: { label: 'Attribuée', tone: 'active' },
  in_transit: { label: 'En cours de livraison', tone: 'active' },
  issue: { label: 'À résoudre', tone: 'attention' },
  delivered: { label: 'Livrée', tone: 'success' },
  failed: { label: 'Échec', tone: 'error' },
  canceled: { label: 'Annulée', tone: 'neutral' },
}

const deliveryStatus = (value, courier = false) => courier && value === 'assigned'
  ? { ...status.assigned, label: 'À récupérer' }
  : Object.hasOwn(status, value) ? status[value] : { label: 'Non renseigné', tone: 'neutral' }

const deliveryReferenceStatus = value => {
  if (value === 'delivered') return status.delivered
  if (value === 'in_transit') return { ...status.in_transit, label: 'En route' }
  return { label: 'Livraison', tone: 'attention' }
}

const deliveryPreparation = value => ({ 0: 'Reçue', 1: 'Reçue', 2: 'En préparation', 3: 'Prête' }[value] || 'Non renseignée')
const deliveryPayment = value => ({
  paid: 'Payée', refunded: 'Remboursée', unpaid: 'Non réglée', canceled: 'Annulé',
  requires_payment: 'Paiement en attente', pending: 'Paiement en attente',
}[value] || 'Non renseigné')

const deliveryAddressLabel = ({ street, line1, postalCode, city } = {}) => (
  [street || line1, [postalCode, city].filter(Boolean).join(' ')].filter(Boolean).join(', ')
)

const deliveryPhoneLink = raw => {
  if (typeof raw !== 'string' || !/^\+?[\d\s().-]{6,30}$/.test(raw)) return null
  const phone = raw.replace(/[\s().-]/g, '')
  return /^\+?\d{6,15}$/.test(phone) ? `tel:${encodeURIComponent(phone)}` : null
}

const deliveryMoney = cents => Number.isSafeInteger(cents)
  ? new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(cents / 100)
  : 'Indisponible'

module.exports = { deliveryStatus, deliveryReferenceStatus, deliveryPreparation, deliveryPayment, deliveryAddressLabel, deliveryPhoneLink, deliveryMoney }
