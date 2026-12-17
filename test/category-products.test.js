const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const test = require('node:test')
const compiler = require('vue-template-compiler')
const Vue = require('vue')
const Vuetify = require('vuetify')
const { createRenderer } = require('vue-server-renderer')

Vue.use(Vuetify)
const source = fs.readFileSync(path.resolve(__dirname, '../pages/categories/index.vue'), 'utf8')
const sfc = compiler.parseComponent(source)
const template = compiler.compile(sfc.template.content)
assert.deepEqual(template.errors, [])
const page = vm.compileFunction(
  sfc.script.content.replace(/^import .*$/gm, '').replace('export default', 'return'),
  ['Loading', 'formatdate', 'localStorage']
)({}, {}, { getItem: key => key === 'token' ? 'test-token' : null })
const endpoint = '/baseurl/api/v1/categories/products'
const products = [
  { id: 11, name: 'Crème', categoryId: 1 },
  { id: 12, name: 'Crème', categoryId: 1 },
  { id: 13, name: 'Olives', categoryId: 1 },
  { id: 14, name: 'Pomme', categoryId: 2 },
]

function fixture(user = { access: 0 }) {
  const categories = [{ id: 1, name: 'Entrées' }, { id: 2, name: 'Plats' }, { id: 3, name: 'Desserts' }]
  const requests = []
  const actions = []
  const view = new Vue({
    ...page,
    vuetify: new Vuetify(),
    beforeCreate() {
      this.$store = {
        get: key => ({ 'users/user': user, 'categories/dataCategories': categories })[key],
        dispatch: (...args) => {
          actions.push(args)
          return Promise.resolve(true)
        },
      }
      this.$axios = {
        $get: (...args) => {
          requests.push(args)
          return Promise.resolve({ data: products })
        },
        $patch: (...args) => {
          requests.push(args)
          return Promise.resolve({ data: { moved: args[1].productIds.length } })
        },
      }
    },
    render: vm.compileFunction(template.render, []),
    staticRenderFns: template.staticRenderFns.map(code => vm.compileFunction(code, [])),
  })
  return { view, requests, actions }
}

test('shows counts, search and checkboxes for the expanded category only', async () => {
  const { view, requests } = fixture()
  await page.mounted.call(view)
  assert.equal(requests[0][0], endpoint)
  assert.equal(requests[0][1].headers.Authorization, 'Bearer test-token')
  view.toggleProducts(1)
  const html = await createRenderer().renderToString(view)
  assert.match(html, /3 produits/)
  assert.match(html, /1 produit/)
  assert.match(html, /0 produit/)
  assert.match(html, /Rechercher un produit/)
  assert.match(html, /Tout sélectionner/)
  assert.match(html, /Olives/)
  assert.doesNotMatch(html, /Pomme/)
  assert.equal(html.match(/type="checkbox"/g).length, 4)
  assert.deepEqual(view.destinations.map(c => c.id), [2, 3])
})

test('toggles only matching rows, keeps hidden selections, and resets on source change', async () => {
  const { view } = fixture()
  await page.mounted.call(view)
  view.toggleProducts(1)
  view.selectedProductIds = [11, 13]
  view.productSearch = ' CREME '
  assert.equal(view.filteredSelectedCount, 1)
  view.toggleFiltered()
  assert.deepEqual([...view.selectedProductIds].sort(), [11, 12, 13])
  view.toggleFiltered()
  assert.deepEqual([...view.selectedProductIds], [13])
  view.destinationCategoryId = 2
  view.toggleProducts(2)
  assert.equal(view.selectedProductIds.length, 0)
  assert.equal(view.destinationCategoryId, null)
  assert.equal(view.productSearch, '')
  assert.deepEqual(view.filteredProducts.map(p => p.id), [14])
})

test('rejects invalid batches and double submits, then refreshes both counts', async () => {
  const { view, requests, actions } = fixture()
  await page.mounted.call(view)
  view.toggleProducts(1)
  view.destinationCategoryId = 2
  for (const ids of [[], [11, 11], [14]]) {
    view.selectedProductIds = ids
    await view.moveProducts()
  }
  view.selectedProductIds = [11, 12]
  for (const id of [null, 1, 999]) {
    view.destinationCategoryId = id
    await view.moveProducts()
  }
  assert.equal(requests.length, 1)
  view.destinationCategoryId = 2
  view.$axios.$get = () => Promise.resolve({
    data: products.map(p => p.id <= 12 ? { ...p, categoryId: 2 } : p),
  })
  await Promise.all([view.moveProducts(), view.moveProducts()])
  assert.equal(requests.length, 2)
  const [url, body, config] = requests[1]
  assert.equal(url, endpoint)
  assert.equal(config.headers.Authorization, 'Bearer test-token')
  assert.deepEqual(body, { sourceCategoryId: 1, destinationCategoryId: 2, productIds: [11, 12] })
  assert.equal(view.selectedProductIds.length, 0)
  assert.equal(view.productsByCategory[1].length, 1)
  assert.equal(view.productsByCategory[2].length, 3)
  assert.ok(actions.some(([name, text]) => name === 'notifications/success' && text.includes('Plats')))
})

test('closes the dropdown when a move empties the source category', async () => {
  const { view } = fixture()
  await page.mounted.call(view)
  view.toggleProducts(1)
  view.toggleFiltered()
  view.destinationCategoryId = 2
  view.$axios.$get = () => Promise.resolve({
    data: products.map(product => ({ ...product, categoryId: 2 })),
  })
  await view.moveProducts()
  assert.equal(view.sourceCategoryId, null)
  assert.equal(view.productCount(1), '0 produit')
  assert.equal(view.productCount(2), '4 produits')
  assert.equal(view.dataCategories.length, 3)
})

test('keeps selection on a temporary error, refreshes stale products on conflict', async () => {
  const { view, requests, actions } = fixture()
  await page.mounted.call(view)
  view.toggleProducts(1)
  view.selectedProductIds = [11]
  view.destinationCategoryId = 2
  view.$axios.$patch = () => Promise.reject(new Error('offline'))
  await view.moveProducts()
  assert.ok(view.moveError)
  assert.equal(view.canMoveProducts, true)
  const conflict = new Error('Conflict')
  conflict.response = { status: 409, data: { message: 'Lot invalide' } }
  view.$axios.$patch = () => Promise.reject(conflict)
  await view.moveProducts()
  assert.equal(requests.length, 2)
  assert.equal(view.selectedProductIds.length, 0)
  assert.ok(view.moveError)
  assert.ok(!actions.some(([name]) => name === 'notifications/success'))
})

test('separates a successful move from a failed refresh and allows a retry', async () => {
  const { view, actions } = fixture()
  await page.mounted.call(view)
  view.toggleProducts(1)
  view.selectedProductIds = [11]
  view.destinationCategoryId = 2
  const load = view.$axios.$get
  view.$axios.$get = () => Promise.reject(new Error('offline'))
  await view.moveProducts()
  assert.ok(actions.some(([name]) => name === 'notifications/success'))
  assert.ok(view.productsError)
  assert.equal(view.canMoveProducts, false)
  assert.equal(view.selectedProductIds.length, 0)
  view.$axios.$get = load
  await view.loadProducts()
  assert.equal(view.productsError, '')
})

test('does not request products for cashiers or service points', async () => {
  for (const user of [{ access: 1 }, { access: 0, session_subject: 'service_point' }]) {
    const { view, requests } = fixture(user)
    await page.mounted.call(view)
    assert.equal(requests.length, 0)
  }
})
