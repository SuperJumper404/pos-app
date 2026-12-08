const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { test } = require('node:test')
const { parseComponent, compile } = require('vue-template-compiler')

const root = path.join(__dirname, '..')
const catalog = [
  { id: 8, name: 'Sauces', default_position: 1 },
  { id: 3, name: 'Boissons', default_position: null },
  { id: 12, name: 'Viandes', default_position: 0 },
]
const products = [
  { id: 9, name: 'Tacos', customization_order_mode: 'custom' },
  { id: 10, name: 'Burger', customization_order_mode: 'default' },
  { id: 11, name: 'Ancien menu', archived: 1 },
  { id: 13, name: 'Salade' },
]

const orderComponent = () => {
  const component = parseComponent(fs.readFileSync(
    path.join(root, 'components/customizations/StepDefaultOrderActions.vue'), 'utf8'
  ))
  assert.deepEqual(compile(component.template.content).errors, [])
  const executable = component.script.content
    .replace(/^import .*$/gm, '')
    .replace('export default', 'return')
  const { sortDefaultSteps } = require('../helpers/customizationStepOrder')
  // eslint-disable-next-line no-new-func
  return new Function('sortDefaultSteps', executable)(sortDefaultSteps)
}
const context = (options) => {
  const vm = { ...options.data(), ...options.methods, steps: catalog, products }
  for (const [key, get] of Object.entries(options.computed)) {
    Object.defineProperty(vm, key, { get: () => get.call(vm) })
  }
  return vm
}
const ids = (steps) => steps.map(({ id }) => id)

test('the default catalog rank sorts steps with unset positions after saved ones', () => {
  const { sortDefaultSteps, sortProductStepsByDefault } = require('../helpers/customizationStepOrder')
  const steps = [...catalog, { id: 4, name: 'Frites' }]
  assert.deepEqual(ids(sortDefaultSteps(steps)), [12, 8, 3, 4])
  assert.deepEqual(ids(steps), [8, 3, 12, 4])
  const config = [{ step_id: 3 }, { step_id: 8 }]
  assert.deepEqual(sortProductStepsByDefault(config, steps).map((step) => step.step_id), [8, 3])
})

test('drag and arrow reordering share the same draft and submit the full order once', async () => {
  const vm = context(orderComponent())
  let finish
  const calls = []
  vm.$store = { dispatch(action, payload) {
    calls.push([action, payload])
    return new Promise((resolve) => { finish = resolve })
  } }

  vm.openDefaultOrder()
  assert.deepEqual(ids(vm.orderDraft), [12, 8, 3])
  assert.equal(vm.orderChanged, false)
  vm.moveDefaultStep(1, -1)
  vm.startDefaultStepDrag(3, { dataTransfer: { setData() {} } })
  vm.dropDefaultStep(8)
  assert.deepEqual(ids(vm.orderDraft), [3, 8, 12])
  assert.equal(vm.orderChanged, true)
  const pending = vm.saveDefaultOrder()
  await vm.saveDefaultOrder()
  assert.deepEqual(calls, [['customizations/saveDefaultOrder', [3, 8, 12]]])
  finish(true)
  await pending
  assert.equal(vm.defaultOrderDialog, false)
})

test('batch applies only the selected products and keeps selection on an error', async () => {
  const vm = context(orderComponent())
  const calls = []
  vm.$store = {
    dispatch: (action, payload) => {
      calls.push([action, payload])
      return Promise.resolve(false)
    },
    get: () => 'Réessayez.',
  }
  assert.deepEqual(ids(vm.productsForDefaultOrder), [9, 13])
  vm.openApplyOrder()
  vm.productIds = [9, 13]
  await vm.applyDefaultOrder()
  assert.deepEqual(calls, [['customizations/applyDefaultOrder', [9, 13]]])
  assert.deepEqual(vm.productIds, [9, 13])
  assert.equal(vm.applyOrderDialog, true)
  assert.equal(vm.applyOrderError, 'Réessayez.')
})

test('the order store sends the correct scoped operations and refreshes the catalog', async () => {
  const executable = fs.readFileSync(path.join(root, 'store/customizations.js'), 'utf8')
    .replace(/^import .*$/gm, '')
    .replace(/export const /g, 'const ')
  // eslint-disable-next-line no-new-func
  const actions = new Function(
    'EasyAccess', 'defaultMutations', 'localStorage',
    executable + '\nreturn actions'
  )(() => null, () => ({}), { getItem: () => 'test-session' })
  const requests = []
  const dispatches = []
  const store = { $axios: { request(params) {
    requests.push(params)
    return Promise.resolve({ data: { message: 'Enregistré' } })
  } } }
  const dispatch = (...args) => {
    dispatches.push(args)
    return Promise.resolve(true)
  }
  assert.equal(await actions.saveDefaultOrder.call(store, { dispatch }, [12, 8, 3]), true)
  assert.equal(await actions.applyDefaultOrder.call(store, { dispatch }, [9, 13]), true)
  assert.deepEqual(requests.map(({ method, url, data }) => ({ method, url, data })), [
    { method: 'patch', url: '/baseurl/api/v1/customization-steps/default-order', data: { step_ids: [12, 8, 3] } },
    { method: 'post', url: '/baseurl/api/v1/customization-steps/apply-default-order', data: { product_ids: [9, 13] } },
  ])
  assert.equal(dispatches.filter(([action]) => action === 'getSteps').length, 1)
  assert.equal(dispatches.filter(([action]) => action === 'products/getProducts').length, 2)
})

test('shared order controls are mounted in Gérer les étapes', () => {
  const page = fs.readFileSync(path.join(root, 'pages/customizations/index.vue'), 'utf8')
  assert.match(page, /<StepDefaultOrderActions[\s\S]*?:steps="dataSteps"[\s\S]*?:products="dataProducts"/)
})
