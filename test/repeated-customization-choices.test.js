const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { test } = require('node:test')
const { compile, parseComponent } = require('vue-template-compiler')
const customization = require('../helpers/customizations')
const { buildKioskCartLine } = require('../helpers/kioskCheckout')
const { editableOrderToCart } = require('../helpers/orderEdit')

const readComponent = (relative, imports = {}) => {
  const component = parseComponent(
    fs.readFileSync(path.join(__dirname, '..', relative), 'utf8')
  )
  assert.deepEqual(compile(component.template.content).errors, [])
  const executable = component.script.content
    .replace(/^import[\s\S]*?from ['"][^'"]+['"]\s*$/gm, '')
    .replace('export default', 'return')
  // eslint-disable-next-line no-new-func
  const options = new Function(...Object.keys(imports), executable)(...Object.values(imports))
  return { options, template: component.template.content }
}

const chicken = { product_step_choice_id: 21, choice_name: 'Poulet', extra_price: '1.50' }
const steak = { product_step_choice_id: 22, choice_name: 'Steak', extra_price: '2.00' }
const step = {
  product_step_id: 10,
  name: 'Viandes',
  minimum_choices: 3,
  maximum_choices: 3,
  allow_repeated_choices: true,
  choices: [chicken, steak],
}
const taco = { id: 8, price: '10.00', customization_steps: [step] }

test('a repeated choice counts towards limits and is charged for each occurrence', () => {
  assert.deepEqual(customization.validateStep(step, [21, 21, 22]), { valid: true, reason: null })
  assert.equal(customization.validateStep(step, [21, 22]).reason, 'minimum')
  assert.equal(customization.validateStep(step, [21, 21, 22, 22]).reason, 'maximum')
  assert.equal(customization.validateStep({ ...step, allow_repeated_choices: false }, [21, 21, 22]).reason, 'minimum')
  assert.equal(customization.calculatePreviewUnitPrice(taco, [21, 21, 22]), 15)
  assert.equal(
    customization.calculatePreviewUnitPrice(
      { ...taco, customization_steps: [{ ...step, allow_repeated_choices: false }] },
      [21, 21, 22]
    ),
    13.5
  )
})

test('multiplicity survives cart merging, kiosk, checkout and editing an existing order', () => {
  const selection = [21, 22, 21]
  const line = buildKioskCartLine(taco, { selectedChoiceIds: selection, unitPrice: 15 })
  assert.equal(line.configurationSignature, '8:21,21,22')
  const cart = customization.mergeConfiguredCartLine([line], {
    ...line, selectedChoiceIds: [21, 22], price: 13.5, subtotal: 13.5,
  })
  assert.equal(cart.length, 2)
  assert.deepEqual(customization.buildCheckoutItems(cart).map(item => item.selected_product_step_choice_ids), [[21, 21, 22], [21, 22]])
  assert.notEqual(
    customization.buildCheckoutPayloadSignature({ dataCart: [cart[0]] }),
    customization.buildCheckoutPayloadSignature({ dataCart: [cart[1]] })
  )
  const repriced = customization.applyServerQuoteToCart(cart, { items: [
    { product_id: 8, unit_price: 16, selected_choice_ids: selection },
  ] })
  assert.deepEqual(repriced.map(item => item.price), [16, 13.5])
  const edited = editableOrderToCart({ items: [{
    product_id: 8, unit_price: 15, total: 15, quantity: 1,
    selections: selection.map(id => ({ product_customization_step_choice_id: id })),
  }] }, [taco])[0]
  assert.deepEqual(edited.selections.map(choice => choice.choice_name), ['Poulet', 'Poulet', 'Steak'])
  assert.deepEqual(customization.buildCheckoutItems([edited])[0].selected_product_step_choice_ids, [21, 21, 22])
})

test('editing a paid-stock configuration uses the order-specific catalog options', () => {
  const tracked = { ...chicken, choice_type: 'linked_product', available: false }
  const ordinaryProduct = { ...taco, customization_steps: [{ ...step, choices: [tracked, steak] }] }
  const orderSteps = [{ ...step, choices: [{ ...tracked, available: true }, steak] }]
  const [line] = editableOrderToCart({ items: [{
    product_id: 8, unit_price: 15, total: 15, quantity: 1,
    selections: [21, 21, 22].map(id => ({ product_customization_step_choice_id: id })),
    customization_steps: orderSteps,
  }] }, [ordinaryProduct])
  assert.deepEqual(line.customization_steps, orderSteps)
  assert.equal(ordinaryProduct.customization_steps[0].choices[0].available, false)
  assert.deepEqual(line.selectedChoiceIds, [21, 21, 22])
})

test('reopening a configured line calculates from the base price instead of recharging old portions', () => {
  const legacyLine = {
    ...taco, price: '15.00',
    selections: [chicken, chicken, steak],
  }
  assert.equal(customization.cartLineBasePrice(legacyLine), 10)
  assert.equal(customization.cartLineBasePrice({
    ...legacyLine, basePrice: '10.00', price: '17.00',
  }), 10)
  assert.equal(customization.calculatePreviewUnitPrice({
    ...legacyLine, price: customization.cartLineBasePrice(legacyLine),
  }, [21, 21, 22]), 15)

  const reopened = customization.buildCartCustomizationProduct(legacyLine, [taco])
  assert.equal(reopened.price, 10)
  assert.equal(customization.calculatePreviewUnitPrice(reopened, [21, 21, 22]), 15)
})

test('the wizard restores quantities, adds up to the maximum and removes one occurrence', () => {
  const { options, template } = readComponent('components/products/ProductCustomizationWizard.vue', {
    ...customization, CustomizationChoiceCard: {}, CustomizationSummary: {},
  })
  assert.match(template, /@change-quantity="changeChoiceQuantity"/)
  const vm = {
    ...options.data(), ...options.methods,
    product: taco, value: [22, 21, 21, 99], $emit() {},
  }
  for (const [key, get] of Object.entries(options.computed)) {
    Object.defineProperty(vm, key, { get: () => get.call(vm) })
  }
  options.watch.value.handler.call(vm, vm.value)
  assert.deepEqual(vm.selectedChoiceIds, [21, 21, 22])
  assert.equal(vm.choiceQuantity(chicken), 2)
  assert.equal(vm.continueDisabled, false)
  assert.equal(vm.blockingExplanation, null)
  vm.changeChoiceQuantity(22, 1)
  assert.deepEqual(vm.selectedChoiceIds, [21, 21, 22])
  vm.changeChoiceQuantity(21, -1)
  assert.deepEqual(vm.selectedChoiceIds, [21, 22])
  assert.equal(vm.continueDisabled, true)
  vm.changeChoiceQuantity(21, 1)
  assert.equal(vm.confirmationPayload.unitPrice, 15)
  assert.deepEqual(vm.confirmationPayload.selections.map(choice => choice.choice_name), ['Poulet', 'Poulet', 'Steak'])
  assert.deepEqual(vm.summaryGroups[0].choices, [
    { name: '2 × Poulet', price: 3 },
    { name: 'Steak', price: 2 },
  ])
  vm.product = { ...taco, customization_steps: [{ ...step, allow_repeated_choices: false }] }
  assert.deepEqual(vm.sanitizeSelection([21, 21, 22]), [21, 22])
  assert.match(vm.blockingExplanation, /pas assez de choix/)
})

test('the library checkbox defaults to off and saves an explicit change', () => {
  const { options, template } = readComponent('components/customizations/StepEditor.vue')
  assert.match(template, /<v-checkbox\s+v-model="form.allow_repeated_choices"/)
  const saved = []
  const vm = {
    ...options.data(), ...options.methods,
    value: null, showActive: true, $refs: { form: { validate: () => true } },
    $emit(name, payload) { assert.equal(name, 'save'); saved.push(payload) },
  }
  options.watch.value.handler.call(vm, null)
  vm.form.name = 'Viandes'
  vm.submit()
  assert.equal(saved[0].allow_repeated_choices, false)
  vm.value = { name: 'Viandes', allow_repeated_choices: true }
  options.watch.value.handler.call(vm, vm.value)
  assert.equal(vm.form.allow_repeated_choices, true)
  vm.form.allow_repeated_choices = false
  vm.submit()
  assert.equal(saved[1].allow_repeated_choices, false)
})

test('the library can set a minimum higher than the distinct choices when repeats are enabled', () => {
  const { options, template } = readComponent('pages/customizations/index.vue', {
    StepEditor: {}, ChoiceEditor: {}, StepDefaultOrderActions: {},
  })
  assert.match(template, /validateStepMinimum\(value, allowRepeatedChoices\)/)
  const vm = {
    stepLimitsEdited: true,
    stepToUpdate: { active: true },
    stepUpdateChoices: [{ active: true, available: true }],
  }
  assert.equal(options.methods.validateStepMinimum.call(vm, '3', true), true)
  assert.match(options.methods.validateStepMinimum.call(vm, '3', false), /dépasse/)
  vm.stepUpdateChoices[0].available = false
  assert.match(options.methods.validateStepMinimum.call(vm, '3', true), /dépasse/)
})

test('order snapshots group repeated portions by ID and retain the full supplement', () => {
  const chickenSnapshot = {
    product_customization_step_id: 10,
    product_customization_step_choice_id: 21,
    step_name: 'Viandes',
    choice_name: 'Poulet',
    unit_extra_price: '1.50',
  }
  assert.deepEqual(customization.groupCustomizationSelections([
    chickenSnapshot,
    { ...chickenSnapshot },
    { ...chickenSnapshot, product_customization_step_choice_id: 29 },
  ]), [{
    stepName: 'Viandes',
    choices: [{ name: '2 × Poulet', price: 3 }, { name: 'Poulet', price: 1.5 }],
  }])
})
