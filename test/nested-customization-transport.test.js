const assert = require('node:assert/strict')
const { test } = require('node:test')
const {
  applyServerQuoteToCart,
  buildCheckoutItems,
  buildCheckoutPayloadSignature,
  buildConfigurationSignature,
  findCartTargetForCheckoutError,
  groupCustomizationSelections,
  mergeConfiguredCartLine,
} = require('../helpers/customizations')
const { buildKioskCartLine, buildKioskCheckoutPayload } = require('../helpers/kioskCheckout')
const { editableOrderToCart, cartToOrderEditPayload, isOrderEditDirty } = require('../helpers/orderEdit')
const { parsePersistedState, serializePersistedState } = require('../helpers/persistedState')
const { buildStripeCheckoutSignature } = require('../helpers/stripeCheckout')

const subtree = (choiceId, ids, children) => ({
  choice_id: choiceId,
  selected_product_step_choice_ids: ids,
  ...(children && { linked_choice_configurations: children }),
})

const firstBurger = subtree(30, [40, 40, 41], [subtree(41, [90]), subtree(40, [70])])
const secondBurger = subtree(30, [40], [subtree(40, [80])])
const canonicalTree = [secondBurger, subtree(30, [40, 40, 41], [subtree(40, [70]), subtree(41, [90])])]
const firstLine = { id: 10, qty: 1, price: 14, subtotal: 14, selectedChoiceIds: [30, 30], linkedChoiceConfigurations: [firstBurger, secondBurger] }
const secondLine = { ...firstLine, linkedChoiceConfigurations: [firstBurger, firstBurger] }

test('checkout preserves independently configured repeat occurrences in a canonical nested payload', () => {
  assert.deepEqual(buildCheckoutItems([firstLine]), [{
    product_id: 10,
    quantity: 1,
    selected_product_step_choice_ids: [30, 30],
    linked_choice_configurations: canonicalTree,
  }])
  assert.deepEqual(buildCheckoutItems([{ id: 10, qty: 1, selectedChoiceIds: [30] }]), [{
    product_id: 10,
    quantity: 1,
    selected_product_step_choice_ids: [30],
  }])
  assert.equal(buildConfigurationSignature(10, [30, 30], []), '10:30,30')
})

test('cart merge uses descendant choices and treats equivalent occurrence orderings as a multiset', () => {
  const equivalent = { ...firstLine, linkedChoiceConfigurations: canonicalTree }
  const merged = mergeConfiguredCartLine([firstLine, secondLine], equivalent)
  assert.deepEqual(merged.map(line => line.qty), [2, 1])
  assert.notEqual(merged[0].configurationSignature, merged[1].configurationSignature)
})

test('checkout fingerprints are stable for canonical subtrees and differ when a child changes', () => {
  const signature = (dataCart) => buildCheckoutPayloadSignature({ dataCart, total: 28 })
  const equivalent = { ...firstLine, linkedChoiceConfigurations: canonicalTree }
  assert.equal(signature([firstLine, secondLine]), signature([secondLine, equivalent]))
  assert.notEqual(signature([firstLine]), signature([secondLine]))
})

test('Stripe preparation distinguishes nested selections even when a restored line has no snapshots', () => {
  const signature = (line) => buildStripeCheckoutSignature({ total: 14, dataCart: [line] })
  assert.notEqual(signature(firstLine), signature(secondLine))
  assert.equal(signature(firstLine), signature({
    ...firstLine, linkedChoiceConfigurations: canonicalTree, customizationList: [{ name: 'Sauce' }],
  }))
})

test('skipping optional linked customizations retains the flat identity used by the server quote', () => {
  const empty = {
    ...firstLine,
    basePrice: 11,
    selections: [{ extra_price: 1 }, { extra_price: 2 }],
    linkedChoiceConfigurations: [subtree(30, [])],
  }
  assert.equal(buildConfigurationSignature(10, [30, 30], empty.linkedChoiceConfigurations), '10:30,30')
  assert.deepEqual(buildCheckoutItems([empty]), [{
    product_id: 10, quantity: 1, selected_product_step_choice_ids: [30, 30],
  }])
  const [quoted] = applyServerQuoteToCart([empty], { items: [{
    product_id: 10, selected_choice_ids: [30, 30], unit_price: 17,
  }] })
  assert.equal(quoted.price, 17)
  assert.equal(quoted.basePrice, 14)
})

test('a server quote applies prices to the matching nested line only', () => {
  const repriced = applyServerQuoteToCart([firstLine, secondLine], { items: [{
    product_id: 10,
    selected_choice_ids: [30, 30],
    linked_choice_configurations: canonicalTree,
    base_price: 9,
    unit_price: 20,
  }] })
  assert.deepEqual(repriced.map(line => line.price), [20, 14])
  assert.equal(repriced[0].basePrice, 9)
  assert.deepEqual(repriced[0].linkedChoiceConfigurations, [firstBurger, secondBurger])
})

test('kiosk checkout sends the same nested choices after serializing a cart and payment attempt', () => {
  const line = buildKioskCartLine({ id: 10, price: 8 }, {
    selectedChoiceIds: [30, 30],
    linkedChoiceConfigurations: [firstBurger, secondBurger],
    unitPrice: 14,
  })
  const request = dataCart => buildKioskCheckoutPayload({
    customer: 'Nora', phone: '0611223344', servicePointId: 42, dataCart,
    total: 14, payment: 'TPE Stripe', terminal: true, clientOrderToken: 'attempt',
  })
  const state = { cart: { dataCart: [line], clientOrderPayload: request([line]) } }
  const restored = parsePersistedState(serializePersistedState(state)).cart
  const expectedItems = [{
    product_id: 10, quantity: 1, selected_product_step_choice_ids: [30, 30],
    linked_choice_configurations: canonicalTree,
  }]
  assert.deepEqual(request(restored.dataCart).items, expectedItems)
  assert.deepEqual(restored.clientOrderPayload.items, expectedItems)
})

const snapshot = (stepId, choiceId, stepName, choiceName, unitExtraPrice, path) => ({
  product_customization_step_id: stepId,
  product_customization_step_choice_id: choiceId,
  step_name: stepName,
  choice_name: choiceName,
  unit_extra_price: unitExtraPrice,
  selection_path: path,
})

const snapshots = [
  snapshot(20, 30, 'Plat', 'Burger', 1, [0]),
  snapshot(50, 40, 'Sauce', 'Maison', 0.5, [0, 0]),
  snapshot(60, 70, 'Piment', 'Doux', 0.25, [0, 0, 0]),
  snapshot(20, 30, 'Plat', 'Burger', 1, [1]),
  snapshot(50, 40, 'Sauce', 'Maison', 0.5, [1, 0]),
  snapshot(60, 80, 'Piment', 'Fort', 0.75, [1, 0, 0]),
]

test('snapshot groups distinguish the same nested step on different linked portions', () => {
  const groups = groupCustomizationSelections(snapshots)
  const sauces = groups.filter(group => group.stepId === 50)
  assert.equal(sauces.length, 2)
  assert.notEqual(sauces[0].key, sauces[1].key)
  assert.deepEqual(sauces.map(group => group.context), ['Burger · Portion 1', 'Burger · Portion 2'])
  assert.deepEqual(sauces.map(group => group.rootStepId), [20, 20])
  const spices = groups.filter(group => group.stepId === 60)
  assert.deepEqual(spices.map(group => group.context), ['Burger · Portion 1 › Maison', 'Burger · Portion 2 › Maison'])
  assert.deepEqual(spices.map(group => group.choices[0].name), ['Doux', 'Fort'])
})

test('checkout recovery opens the root step for a selected grandchild choice', () => {
  const line = { ...firstLine, selections: snapshots.map(selection => ({
    ...selection,
    product_step_id: selection.product_customization_step_id,
    product_step_choice_id: selection.product_customization_step_choice_id,
  })) }
  assert.deepEqual(findCartTargetForCheckoutError([line], {
    product_id: 10, product_step_id: 60, product_step_choice_id: 80,
  }), { lineIndex: 0, productStepId: 20 })
})

test('a new required child step recovers at its root step before any child is selected', () => {
  const line = { ...firstLine, customization_steps: [{ product_step_id: 20 }] }
  assert.deepEqual(findCartTargetForCheckoutError([line], {
    product_id: 10, product_step_id: 60, root_product_step_id: 20, root_product_step_choice_id: 30,
  }), { lineIndex: 0, productStepId: 20 })
})

test('reopened orders retain historical selection paths and submit configured linked portions', () => {
  const [line] = editableOrderToCart({ items: [{
    product_id: 10, quantity: 1, unit_price: 14, total: 14,
    selections: [{ product_customization_step_choice_id: 30 }, { product_customization_step_choice_id: 30 }],
    historical_customizations: snapshots,
    linked_choice_configurations: canonicalTree,
  }] }, [{ id: 10, price: 8, customization_steps: [{
    product_step_id: 20, allow_repeated_choices: true,
    choices: [{ product_step_choice_id: 30, choice_name: 'Burger', extra_price: 1 }],
  }] }])
  assert.equal(line.basePrice, 8)
  assert.equal(line.price, 14)
  assert.deepEqual(line.selections.map(selection => selection.selection_path), snapshots.map(selection => selection.selection_path))
  assert.deepEqual(cartToOrderEditPayload({ cart: [line] }).items, [{
    product_id: 10, quantity: 1, selected_product_step_choice_ids: [30, 30],
    linked_choice_configurations: canonicalTree,
  }])
  assert.equal(isOrderEditDirty([line], [{ ...line, linkedChoiceConfigurations: [firstBurger, secondBurger] }]), false)
  assert.equal(isOrderEditDirty([line], [{ ...line, linkedChoiceConfigurations: secondLine.linkedChoiceConfigurations }]), true)
})
