const { ACCESS, canOperateDelivery } = require('./staffRoles')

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

const groupDeliveryMissions = missions => {
  const groups = { operational: [], unassigned: [], ongoing: [], issue: [], closed: [] }
  for (const row of missions) {
    const status = row.deliveryStatus
    if (['delivered', 'failed', 'canceled'].includes(status)) {
      groups.closed.push(row)
      continue
    }
    groups.operational.push(row)
    if (status === 'unassigned' || status === 'issue') groups[status].push(row)
    if (status === 'assigned' || status === 'in_transit') groups.ongoing.push(row)
  }
  return groups
}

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

const canEditDeliveryOrder = (user, delivery) => Boolean(delivery && canOperateDelivery(user) &&
  [ACCESS.ADMIN, ACCESS.CASHIER].includes(Number(user.access)) &&
  String(user.shopid) === String(delivery.shopId) && /^[1-9]\d*$/.test(String(delivery.activeOrderId)) &&
  delivery.paymentStatus === 'unpaid' && !delivery.paymentProvider &&
  [1, 2, 3].includes(Number(delivery.preparationStatus)) && ['unassigned', 'assigned'].includes(delivery.deliveryStatus))

module.exports = { deliveryStatus, deliveryReferenceStatus, groupDeliveryMissions, deliveryAddressLabel, deliveryPhoneLink, deliveryMoney, canEditDeliveryOrder }
