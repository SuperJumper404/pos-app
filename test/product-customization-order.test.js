const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { test } = require('node:test')
const { compile, parseComponent } = require('vue-template-compiler')
const customization = require('../helpers/customizations')
const orderHelpers = require('../helpers/customizationStepOrder')

const readComponent = (relative, imports) => {
  const source = fs.readFileSync(path.join(__dirname, '..', relative), 'utf8')
  const { script, template } = parseComponent(source)
  assert.deepEqual(compile(template.content).errors, [])
  const executable = script.content
    .replace(/^import .*$/gm, '')
    .replace('export default', 'return')
  // eslint-disable-next-line no-new-func
  return new Function(...Object.keys(imports), executable)(
    ...Object.values(imports)
  )
}

const first = {
  step_id: 3,
  position: 0,
  minimum_choices: 0,
  maximum_choices: 1,
  active: true,
  choices: [{ step_choice_id: 31, position: 0, extra_price: '1.50', active: true }],
}
const second = { ...first, step_id: 8, position: 1, choices: [] }
const added = { ...first, step_id: 5, choices: [] }

const editOptions = readComponent('pages/products/edit/_id/index.vue', {
  Loading: {},
  ProductPricing: {},
  ProductStepConfigurator: {},
  price: {},
  ...customization,
})

const editProduct = async (initial, config, initialMode, mode, configurationValid = true) => {
  const writes = []
  const vm = {
    ...editOptions.data.call({ $route: { params: { id: 12 } } }),
    ...editOptions.methods,
    customizationConfig: config,
    configurationValid,
    initialCustomizationConfig: initial,
    ...(initialMode && { initialCustomizationOrderMode: initialMode }),
    ...(mode && { customizationOrderMode: mode }),
    roundPrice: Number,
    $router: { push() {} },
    $store: {
      dispatch(action, params) {
        if (action === 'products/updateProductCustomizationConfig') {
          writes.push(params.data)
        }
        return true
      },
    },
  }
  await vm.submitEditProduct()
  return writes
}

test('adopting the shared order on a legacy product writes only the mode and catalog IDs', async () => {
  assert.deepEqual(await editProduct([first, second], [second, first], undefined, 'default'), [
    { order: { mode: 'default', step_ids: [8, 3] } },
  ])
})

test('manual step reorder only writes the ordered catalog IDs', async () => {
  assert.deepEqual(await editProduct([first, second], [second, first], 'custom', 'custom'), [
    { order: { mode: 'custom', step_ids: [8, 3] } },
  ])
})

test('temporarily unavailable options allow reordering but still block configuration edits', async () => {
  const unavailable = {
    ...first,
    minimum_choices: 1,
    choices: first.choices.map((choice) => ({ ...choice, active: false })),
  }
  assert.deepEqual(
    await editProduct([unavailable, second], [second, unavailable], 'custom', 'custom', false),
    [{ order: { mode: 'custom', step_ids: [8, 3] } }]
  )
  assert.deepEqual(
    await editProduct(
      [unavailable], [{ ...unavailable, maximum_choices: 2 }], 'default', 'custom', false
    ),
    []
  )
})

test('attaching a step above existing steps in custom mode appends only the new configuration', async () => {
  assert.deepEqual(await editProduct([first, second], [added, first, second], 'custom', 'custom'), [
    { steps: [added], append: true, order: { mode: 'custom', step_ids: [5, 3, 8] } },
  ])
})

test('attaching a highly ranked step in default mode appends without replacing existing choices', async () => {
  assert.deepEqual(await editProduct([first, second], [added, first, second], 'default', 'default'), [
    { steps: [added], append: true },
  ])
})

test('changing a customization limit with the order mode sends both in the same request', async () => {
  const [write] = await editProduct([first], [{ ...first, maximum_choices: 2 }], 'default', 'custom')
  assert.deepEqual(write.order, { mode: 'custom', step_ids: [3] })
  assert.equal(write.steps[0].maximum_choices, 2)
  assert.equal(write.steps[0].expected_maximum_choices, 1)
  assert.equal(write.steps[0].choices[0].keep_extra_price, true)
})

test('unchanged legacy products skip saving the customization configuration', async () => {
  assert.deepEqual(await editProduct([first, second], [first, second]), [])
})

test('product creation selects shared order by default and submits the selected mode', async () => {
  const options = readComponent('pages/products/newproduct.vue', {
    ProductStepConfigurator: {},
    ProductImageLibraryPicker: {},
    ProductPricing: {},
    price: {},
    ...customization,
  })
  const fields = []
  const vm = {
    ...options.data(),
    ...options.methods,
    customizationConfig: [first],
    roundPrice: Number,
    $router: { push() {} },
    $store: {
      dispatch(action, payload) {
        if (action === 'products/postProducts') {
          fields.push(payload.get('customization_order_mode'))
        }
        return true
      },
    },
  }
  await vm.submitProduct()
  vm.customizationOrderMode = 'custom'
  await vm.submitProduct()
  assert.deepEqual(fields, ['default', 'custom'])
})

test('default mode inserts newly attached steps by the shared order and freezes that order when switching to custom', () => {
  const options = readComponent(
    'components/customizations/ProductStepConfigurator.vue',
    orderHelpers
  )
  const events = []
  const vm = {
    ...options.data(),
    ...options.methods,
    orderMode: 'default',
    localValue: [second, first],
    selectedStepIds: [5],
    availableSteps: [
      { id: 3, active: true },
      { id: 8, active: true, default_position: 3 },
      { id: 5, active: true, default_position: 0 },
    ],
    emitValidity() {},
    $emit(name, payload) {
      if (name === 'update:order-mode') this.orderMode = payload
      events.push([name, payload])
    },
  }
  for (const [key, get] of Object.entries(options.computed)) {
    Object.defineProperty(vm, key, { get: () => get.call(vm) })
  }
  vm.attachSelectedSteps()
  vm.moveStep(0, 1)
  assert.deepEqual(vm.localValue.map((step) => step.step_id), [5, 8, 3])
  vm.changeOrderMode('custom')
  assert.ok(events.some(([name, value]) => name === 'update:order-mode' && value === 'custom'))
  assert.deepEqual(vm.localValue.map((step) => step.step_id), [5, 8, 3])
  vm.moveStep(0, 1)
  assert.deepEqual(vm.localValue.map((step) => step.step_id), [8, 5, 3])
})
