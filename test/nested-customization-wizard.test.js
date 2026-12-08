const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { test } = require('node:test')
const { compile, parseComponent } = require('vue-template-compiler')
const Vue = require('vue')
const { createRenderer } = require('vue-server-renderer')
const customizations = require('../helpers/customizations')
const prices = require('../helpers/price-functions')
const { buildOrderTicketCloudXml } = require('../helpers/orderTicket')
const { buildCashierCloudXml } = require('../helpers/cashierReceipt')
const { buildCashierSettlementCloudXml } = require('../helpers/cashierSettlementReceipt')

const source = fs.readFileSync(
  path.join(__dirname, '../components/products/ProductCustomizationWizard.vue'),
  'utf8'
)
const component = parseComponent(source)
const imports = {
  ...customizations, ...prices, CustomizationChoiceCard: {}, CustomizationSummary: {},
}
const executable = component.script.content
  .replace(/^import[\s\S]*?from ['"][^'"]+['"]\s*$/gm, '')
  .replace('export default', 'return')
// eslint-disable-next-line no-new-func
const wizard = new Function(...Object.keys(imports), executable)(...Object.values(imports))

const option = (id, name, extraPrice = 0) => ({
  product_step_choice_id: id,
  choice_type: 'simple',
  choice_name: name,
  extra_price: extraPrice,
  active: true,
})

const step = (id, name, choices, { minimum = 1, maximum = 1, repeat = false } = {}) => ({
  product_step_id: id,
  name,
  minimum_choices: minimum,
  maximum_choices: maximum,
  allow_repeated_choices: repeat,
  active: true,
  choices,
})
const sauces = [step(53, 'Sauce du supplément', [option(51, 'Mayo', 0.5), option(52, 'Barbecue', 1)])]
const cheese = {
  ...option(41, 'Fromage', 1),
  choice_type: 'linked_product',
  linked_product_id: 4,
  linked_product_customization_steps: sauces,
  available: true,
}
const burger = {
  ...option(31, 'Burger', 2),
  choice_type: 'linked_product',
  linked_product_id: 3,
  linked_product_customization_steps: [step(43, 'Supplément du burger', [cheese])],
  available: true,
}
const menu = {
  id: 2,
  name: 'Menu',
  price: 10,
  customization_steps: [step(33, 'Burger du menu', [burger], { maximum: 2, repeat: true })],
}

const createWizard = (product, value = [], linkedChoiceConfigurations = []) => {
  const events = []
  const vm = {
    ...wizard.data(),
    ...wizard.methods,
    product,
    value,
    linkedChoiceConfigurations,
    $emit(name, payload) { events.push([name, payload]) },
  }
  for (const [key, get] of Object.entries(wizard.computed)) {
    Object.defineProperty(vm, key, { get: () => get.call(vm) })
  }
  wizard.watch.value.handler.call(vm, value)
  wizard.watch.linkedChoiceConfigurations.handler.call(vm, linkedChoiceConfigurations)
  return { vm, events }
}

const chooseBurger = (parent, sauce) => {
  parent.changeChoiceQuantity(31, 1)
  const { vm: child } = createWizard(parent.linkedEditor.product)
  child.toggleChoice(41)
  const { vm: grandchild } = createWizard(child.linkedEditor.product)
  grandchild.toggleChoice(sauce)
  child.confirmLinkedChoice(grandchild.confirmationPayload)
  parent.confirmLinkedChoice(child.confirmationPayload)
}

test('nested options reuse the wizard at every level', () => {
  assert.deepEqual(compile(component.template.content).errors, [])
  assert.match(component.template.content, /<ProductCustomizationWizard\s+v-if="linkedEditor"/)
  assert.match(component.template.content, /@confirm="confirmLinkedChoice"/)
})

test('Vue renders the linked product in the existing wizard', async () => {
  const built = compile(component.template.content)
  const stub = { functional: true, render: (h, context) => h('div', context.children) }
  const tags = [...component.template.content.matchAll(/<(v-[a-z-]+)[\s>]/g)]
  const stubs = Object.fromEntries(tags.map(([, tag]) => [tag, stub]))
  // eslint-disable-next-line no-new-func
  const toRender = (body) => new Function(body)
  const Wizard = Vue.extend({
    ...wizard,
    components: { ...stubs, CustomizationChoiceCard: stub, CustomizationSummary: stub },
    render: toRender(built.render),
    staticRenderFns: built.staticRenderFns.map(toRender),
  })
  const instance = new Wizard({ propsData: { product: menu } })
  instance.changeChoiceQuantity(31, 1)
  try {
    const markup = await createRenderer().renderToString(instance)
    assert.match(markup, /Supplément du burger/)
    assert.doesNotMatch(markup, /Burger du menu/)
  } finally {
    instance.$destroy()
  }
})

test('required options are completed through the linked product and its linked supplement', () => {
  const { vm, events } = createWizard(menu)
  chooseBurger(vm, 51)
  assert.deepEqual(vm.selectedChoiceIds, [31])
  assert.deepEqual(vm.confirmationPayload.linkedChoiceConfigurations, [{
    choice_id: 31,
    selected_product_step_choice_ids: [41],
    linked_choice_configurations: [{
      choice_id: 41,
      selected_product_step_choice_ids: [51],
      linked_choice_configurations: [],
    }],
  }])
  assert.deepEqual(vm.selections.map(choice => [choice.choice_name, choice.selection_path]), [
    ['Burger', [0]], ['Fromage', [0, 0]], ['Mayo', [0, 0, 0]],
  ])
  assert.equal(vm.previewUnitPrice, 13.5)
  assert.equal(vm.allStepsValid, true)
  assert.ok(events.some(([name]) => name === 'update:linkedChoiceConfigurations'))
})

test('adding or cancelling one configured portion preserves the other portion', () => {
  const { vm } = createWizard(menu)
  chooseBurger(vm, 51)
  vm.changeChoiceQuantity(31, 1)
  vm.cancelLinkedChoice()
  assert.deepEqual(vm.selectedChoiceIds, [31])
  chooseBurger(vm, 52)
  assert.deepEqual(vm.selectedChoiceIds, [31, 31])
  assert.equal(vm.previewUnitPrice, 17.5)
  assert.deepEqual(vm.selections.filter(choice => choice.selection_path.length === 3)
    .map(choice => [choice.choice_name, choice.selection_path]), [
    ['Mayo', [0, 0, 0]], ['Barbecue', [1, 0, 0]],
  ])
  vm.changeChoiceQuantity(31, -1)
  assert.equal(vm.previewUnitPrice, 13.5)
  assert.equal(vm.confirmationPayload.linkedChoiceConfigurations.length, 1)
})

test('order and payment tickets identify which portion each nested option belongs to', () => {
  const { vm } = createWizard(menu)
  chooseBurger(vm, 51)
  chooseBurger(vm, 52)
  const details = [{ name: 'Menu', qty: 1, total: 17.5, customizationList: vm.selections }]
  const payload = { details, total: 17.5, shopInfo: {} }
  const settlement = { ...payload, orders: [{ details }], paymentBreakdown: [] }
  for (const xml of [
    buildOrderTicketCloudXml(payload),
    buildCashierCloudXml(payload),
    buildCashierSettlementCloudXml(settlement),
  ]) {
    assert.match(xml, /Burger · Portion 1[^<]*Mayo/)
    assert.match(xml, /Burger · Portion 2[^<]*Barbecue/)
  }
})

test('an order with missing required nested choices can be repaired from its parent step', () => {
  const { vm } = createWizard(menu, [31])
  assert.equal(vm.allStepsValid, false)
  vm.goForward()
  assert.equal(vm.linkedEditor.product.id, 3)
  assert.deepEqual(vm.linkedEditor.selectedIds, [])
  vm.cancelLinkedChoice()
  assert.equal(vm.currentStepIndex, 0)
  assert.deepEqual(vm.selectedChoiceIds, [31])
})
