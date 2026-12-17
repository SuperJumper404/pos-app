const assert = require('node:assert/strict')
const { File } = require('node:buffer')
const { test } = require('node:test')
const { roundPrice } = require('../helpers/price-functions')
const { serializeProductCustomizationConfig } = require('../helpers/customizations')
const load = require('./helpers/vue-component')

const pricing = load('components/products/ProductPricing.vue').component
const productEditor = (edit) => {
  const { component } = load(
    edit ? 'pages/products/edit/_id/index.vue' : 'pages/products/newproduct.vue',
    {
      Loading: {}, ProductImageLibraryPicker: {}, ProductPricing: pricing,
      ProductStepConfigurator: {}, price: {}, serializeProductCustomizationConfig, File,
    }
  )
  const writes = []
  const data = {}
  const vm = {
    ...component.data.call({ $route: { params: { id: '12' } } }),
    ...component.methods,
    roundPrice,
    $router: { push() {} },
    $store: {
      get: (name) => data[name],
      dispatch(name, payload) {
        if (payload && name.startsWith('products/') && name !== 'products/getDetailProduct') {
          writes.push(payload)
        }
        return true
      },
    },
  }
  for (const [name, get] of Object.entries(component.computed)) {
    Object.defineProperty(vm, name, { get: get.bind(vm) })
  }
  return { vm, data, writes, mount: () => component.mounted.call(vm) }
}

test('switching a new product to kg excludes unit stock without losing the draft', async () => {
  const { vm, writes } = productEditor(false)
  assert.equal(vm.formproduct.sale_unit, 'unit')
  Object.assign(vm.formproduct, { price: '12.30', sale_unit: 'kg', stock: 8 })
  await vm.submitProduct()
  assert.equal(writes[0].get('sale_unit'), 'kg')
  assert.equal(writes[0].get('price'), '12.3')
  assert.equal(writes[0].get('track_stock'), '0')
  assert.equal(writes[0].has('stock'), false)
  assert.equal(writes[0].get('customization_config'), '[]')
  vm.formproduct.sale_unit = 'unit'
  await vm.submitProduct()
  assert.equal(writes[1].get('sale_unit'), 'unit')
  assert.equal(writes[1].get('stock'), '8')
})

test('edit keeps a price per kilogram in both JSON and photo uploads', async () => {
  const { vm, data, writes, mount } = productEditor(true)
  data['products/detailProduct'] = [{ sale_unit: 'kg', price: '9.95', track_stock: 0 }]
  await mount()
  assert.equal(vm.byWeight, true)
  await vm.submitEditProduct()
  assert.equal(writes.length, 1)
  assert.equal(writes[0].data.sale_unit, 'kg')
  assert.equal(writes[0].data.price, 9.95)
  assert.equal(writes[0].data.track_stock, 0)
  assert.equal(writes[0].data.stock, undefined)
  vm.productImg = new Blob(['photo'], { type: 'image/png' })
  const multipart = vm.buildProductPayload()
  assert.equal(multipart.get('sale_unit'), 'kg')
  assert.equal(multipart.get('price'), '9.95')
  assert.equal(multipart.get('track_stock'), '0')
  assert.equal(multipart.has('image'), true)
})

test('legacy products default to unit and cannot switch while used by a step', async () => {
  const { vm, data, mount } = productEditor(true)
  data['products/detailProduct'] = [{ price: '7.50', track_stock: 1, stock: 4 }]
  data['customizations/dataSteps'] = [{ name: 'Dessert', choices: [{ linked_product_id: 12 }] }]
  await mount()
  assert.match(vm.weightRestriction, /Dessert/)
  assert.equal(vm.buildProductPayload().sale_unit, 'unit')
  assert.equal(vm.buildProductPayload().stock, 4)
  data['customizations/dataSteps'] = []
  assert.equal(vm.weightRestriction, '')
  data['products/detailProduct'][0].customization_steps = [{ step_id: 3 }]
  assert.match(vm.weightRestriction, /enregistrez/)
})

test('prices per kg must be at least one cent', () => {
  const [validate] = pricing.computed.priceRules.call({ byWeight: true })
  assert.equal(validate('0.01'), true)
  assert.notEqual(validate('0'), true)
  assert.notEqual(validate('-2'), true)
})
