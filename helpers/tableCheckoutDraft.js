const { tableIdentity, tableSessionIdentity, readStoredTable, sameTable } = require('./qrSessionBootstrap')
const { parsePersistedState, serializePersistedState } = require('./persistedState')

const tableCheckoutDraftFields = ['dataCart', 'indexCart', 'totalCart', 'clientOrderToken', 'clientOrderSignature',
  'clientOrderPayload', 'clientOrderOrderId', 'clientOrderStatus', 'tableCheckoutReceipt']
const draftMutations = new Set([...tableCheckoutDraftFields.flatMap(field => [`cart/${field}`, `cart/-${field}`]),
  'cart/FINALIZE_TABLE_CHECKOUT'])
const draftKey = ({ shopId, servicePointId }) => `smarteat:table-draft:${shopId}:${servicePointId}`

function loadTableCheckoutDraft(storage, scope) {
  const table = tableIdentity(scope)
  if (!storage || !table) return null
  try {
    return parsePersistedState(storage.getItem(draftKey(table)))?.cart || null
  } catch (_) {
    return null
  }
}

function saveTableCheckoutDraft(storage, mutation, state) {
  if (!storage || !draftMutations.has(mutation.type)) return
  const cart = state.cart
  const scope = tableIdentity(cart?.tableCheckoutScope)
  if (!sameTable(scope, tableSessionIdentity(state.users?.user)) || cart.clientOrderPayload?.fulfillment_type === 'delivery') return
  try {
    const fields = Object.fromEntries(tableCheckoutDraftFields.map(field => [field, cart[field]]))
    storage.setItem(draftKey(scope), serializePersistedState({ cart: fields }))
  } catch (_) {
    // The normal Vuex snapshot remains available if dedicated storage is full.
  }
}

function restoreTableCheckoutDraft(storage, state) {
  const scope = tableSessionIdentity(state?.users?.user) || (!state?.authenticated && readStoredTable(storage))
  const draft = loadTableCheckoutDraft(storage, scope)
  if (!draft) return state
  return { ...state, cart: { ...state?.cart, ...draft, tableCheckoutScope: scope } }
}

module.exports = { tableCheckoutDraftFields, loadTableCheckoutDraft, saveTableCheckoutDraft, restoreTableCheckoutDraft }
