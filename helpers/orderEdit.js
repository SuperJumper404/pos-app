const {
  buildCheckoutItems,
  buildConfigurationSignature,
  getLinkedChoiceConfigurations,
  normalizeSelectedChoiceIds,
  selectedChoicesForSteps,
} = require('./customizations')
const { roundPrice } = require('./price-functions')
const { calculateDiscount } = require('./discount')

const canEditOrder = (order = {}) =>
  Number(order.status) === 1 &&
  ['unpaid', 'requires_payment'].includes(String(order.payment_status))

const canAddDuringPreparation = (order) =>
  Number(order.status) === 2 &&
  order.payment_status === 'unpaid' &&
  [null, '', 'cash', 'counter'].includes(order.payment_provider ?? null) &&
  !order.counter_checkout_hold && !order.payment_parts &&
  !order.stripe_payment_intent_id && !order.stripe_terminal_payment_id &&
  !order.pending_terminal_payment_id

const isModifiedPreparation = (order) =>
  Number(order?.status) === 2 && Boolean(order.content_modified_at)

const canStartComplementaryOrder = (order = {}) =>
  order.payment_provider === 'stripe' && order.payment_status === 'paid'

const canUseOrderEditModal = (access, order = {}) =>
  order.delivery_id != null || order.fulfillment_type === 'delivery'
    ? order.delivery_id != null && [0, 1].includes(Number(access)) &&
      [1, 2, 3].includes(Number(order.status)) && order.payment_status === 'unpaid' &&
      !order.payment_provider && ['unassigned', 'assigned'].includes(order.delivery_status)
    : Number(access) === 0 && (canEditOrder(order) || canAddDuringPreparation(order))

const deliveryOrderEditTotal = (subtotal, delivery) => {
  const discount = calculateDiscount({ subtotal, type: delivery.discountType, value: delivery.discountValue })
  return roundPrice(discount.total + delivery.feeCents / 100)
}

const selectedObjects = (product, selectedIds) =>
  selectedChoicesForSteps(product.customization_steps, selectedIds).map(({ step, choice }) => ({
    product_step_id: Number(step.product_step_id),
    product_step_choice_id: Number(choice.product_step_choice_id),
    step_name: step.name,
    choice_name: choice.choice_name || choice.name,
    extra_price: Number(choice.extra_price || 0),
    choice_type: choice.choice_type,
    linked_product_id: choice.linked_product_id || null,
  }))

const snapshotSelections = (snapshots) =>
  (snapshots || []).map((snapshot) => ({
    product_step_id: Number(snapshot.product_customization_step_id || 0),
    product_step_choice_id:
      snapshot.product_customization_step_choice_id == null
        ? null
        : Number(snapshot.product_customization_step_choice_id),
    step_name: snapshot.step_name,
    choice_name: snapshot.choice_name || snapshot.name,
    extra_price: Number(
      snapshot.unit_extra_price != null
        ? snapshot.unit_extra_price
        : snapshot.price || 0
    ),
    choice_type: snapshot.choice_type,
    linked_product_id: snapshot.linked_product_id || null,
    ...(Array.isArray(snapshot.selection_path) && { selection_path: snapshot.selection_path.slice() }),
    ...(snapshot.step_position != null && { step_position: snapshot.step_position }),
    ...(snapshot.choice_position != null && { choice_position: snapshot.choice_position }),
  }))

const getEditableOrderChoiceIds = (item) => normalizeSelectedChoiceIds(
  item.selected_product_step_choice_ids || (item.selections || []).map(
    (selection) => selection.product_customization_step_choice_id
  )
)

const editableOrderToCart = (editable = {}, products = []) =>
  (editable.items || []).map((item) => {
    const product = products.find(
      (candidate) => Number(candidate.id) === Number(item.product_id)
    )
    if (!product) {
      throw Object.assign(new Error('Produit de la commande introuvable.'), {
        code: 'PRODUCT_NOT_FOUND',
        product_id: item.product_id,
      })
    }

    const selectedChoiceIds = getEditableOrderChoiceIds(item)
    const linkedChoiceConfigurations = getLinkedChoiceConfigurations(item)
    const configuredProduct = item.customization_steps
      ? { ...product, customization_steps: item.customization_steps }
      : product
    const currentSelections = selectedObjects(configuredProduct, selectedChoiceIds)
    const selections =
      currentSelections.length === selectedChoiceIds.length &&
      item.requires_reconfiguration !== true &&
      !(linkedChoiceConfigurations.length && item.historical_customizations?.length)
        ? currentSelections
        : snapshotSelections(item.historical_customizations)

    return {
      ...configuredProduct,
      basePrice: product.price,
      ...(item.customization_steps && { usesOrderCustomizationSteps: true }),
      selectedChoiceIds,
      ...(linkedChoiceConfigurations.length && { linkedChoiceConfigurations }),
      selections,
      customizationList: selections.map((selection) => ({
        ...selection,
        name: selection.choice_name,
        price: selection.extra_price,
      })),
      configurationSignature: buildConfigurationSignature(
        product.id,
        selectedChoiceIds,
        linkedChoiceConfigurations
      ),
      qty: Number(item.quantity),
      price: roundPrice(item.unit_price),
      subtotal: editable.order?.delivery_id == null ? roundPrice(item.total) : roundPrice(item.unit_price * item.quantity),
      requiresReconfiguration: item.requires_reconfiguration === true,
    }
  })

const cartToOrderEditPayload = ({
  contentRevision,
  expectedTotal,
  isTakeaway,
  cart,
} = {}) => ({
  content_revision: contentRevision,
  expected_total: roundPrice(expectedTotal),
  is_takeaway: isTakeaway === true,
  items: buildCheckoutItems(cart),
})

const canonicalCart = (cart) => JSON.stringify(buildCheckoutItems(cart || []))
const isOrderEditDirty = (originalCart, currentCart) =>
  canonicalCart(originalCart) !== canonicalCart(currentCart)

module.exports = {
  canEditOrder,
  canStartComplementaryOrder,
  canUseOrderEditModal,
  isModifiedPreparation,
  deliveryOrderEditTotal,
  getEditableOrderChoiceIds,
  editableOrderToCart,
  cartToOrderEditPayload,
  isOrderEditDirty,
}
