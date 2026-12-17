const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')
const compiler = require('vue-template-compiler')
const {
  fetchCatalogSnapshot,
  saveCatalogSnapshot,
} = require('../helpers/catalogExport')

function source() {
  const categories = [
    { id: 2, catalog_ref: 'pizza', name: 'Pizza', image: 'p.jpg' },
    { id: 5, name: 'Vide' },
  ]
  const products = [
    {
      id: 10,
      categoryid: 2,
      name: 'Reine',
      catalog_ref: 'reine',
      price: '9.99',
      description: 'Tomate',
      image: 'reine.jpg',
      is_hidden: 1,
      archived: 0,
      customization_available: true,
      internal_note: 'PRIVATE',
      customization_steps: [
        {
          product_step_id: 4,
          step_id: 7,
          name: 'Taille',
          active: true,
          minimum_choices: 1,
          maximum_choices: 1,
          choices: [
            {
              product_step_choice_id: 45,
              step_choice_id: 9,
              name: 'Grande',
              choice_type: 'simple',
              extra_price: '2.51',
              image: 'large.jpg',
              available: true,
              active: true,
            },
          ],
        },
      ],
    },
    {
      id: 11,
      categoryid: 2,
      name: 'Menu',
      price: '13.50',
      archived: 0,
      customization_steps: [
        {
          product_step_id: 5,
          name: 'Pizza au choix',
          choices: [
            {
              choice_type: 'linked_product',
              linked_product_id: 10,
              extra_price: '0',
              active: true,
              available: false,
              image: 'reine.jpg',
              linked_product_customization_steps: ['PRIVATE'],
            },
          ],
        },
      ],
    },
    { id: 12, categoryid: null, archived: 1, name: 'Ancienne', price: 4 },
  ]
  const requests = []
  const api = {
    $get(url, options) {
      requests.push([url, options])
      return Promise.resolve({
        success: true,
        data: url.endsWith('/products') ? products : categories,
      })
    },
  }
  return { api, requests, categories, products }
}

test('reads the full current menu, retaining empty categories, options, photos and linked products', async () => {
  const { api, requests } = source()
  const doc = await fetchCatalogSnapshot(api, 'PRIVATE', 'https://api.example')
  assert.deepEqual(requests.map(([url]) => url).sort(), [
    '/baseurl/api/v1/categories',
    '/baseurl/api/v1/products',
  ])
  for (const [, config] of requests)
    assert.equal(config.headers.Authorization, 'Bearer PRIVATE')
  assert.equal(doc.categories.length, 2)
  assert.equal(
    doc.categories[0].imageUrl,
    'https://api.example/api/v1/imgcategories/p.jpg'
  )
  assert.equal(doc.categories[1].productCount, 0)
  assert.equal(doc.products.length, 3)
  const [pizza, menu, archived] = doc.products
  assert.equal(pizza.categoryRef, 'pizza')
  assert.equal(pizza.hidden, true)
  assert.equal(pizza.saleUnit, 'unit')
  assert.equal(pizza.priceCents, 999)
  assert.equal(
    pizza.imageUrl,
    'https://api.example/api/v1/imgproducts/reine.jpg'
  )
  const [size] = pizza.options[0].choices
  assert.equal(size.extraPriceCents, 251)
  assert.equal(size.priceCents, 1250)
  assert.equal(
    size.imageUrl,
    'https://api.example/api/v1/imgcustomizations/large.jpg'
  )
  const [choice] = menu.options[0].choices
  assert.equal(choice.productRef, 'reine')
  assert.equal(choice.imageUrl, pizza.imageUrl)
  assert.equal(choice.available, false)
  assert.equal(archived.archived, true)
  assert.equal(archived.categoryRef, null)
  assert.ok(!JSON.stringify(doc).includes('PRIVATE'))
})

test('exports the sale unit alongside the per-kilogram price', async () => {
  const { api, products } = source()
  products.push({ id: 13, name: 'Fraises', price: '12.30', sale_unit: 'kg' })
  const doc = await fetchCatalogSnapshot(api, 'PRIVATE', 'https://api.example')
  const fruit = doc.products.find(({ id }) => id === 13)
  assert.equal(fruit.saleUnit, 'kg')
  assert.equal(fruit.priceCents, 1230)
})

test('rejects partial data instead of saving a misleading empty menu', async () => {
  const { api } = source()
  api.$get = () => Promise.resolve({ success: false, data: [] })
  await assert.rejects(
    fetchCatalogSnapshot(api, 'token', 'https://api.example')
  )
})

test('downloads a dated UTF-8 JSON file and releases the temporary browser URL', async () => {
  const { api } = source()
  const doc = await fetchCatalogSnapshot(api, 'PRIVATE', 'https://api.example')
  let blob
  const calls = []
  const anchor = {
    click: () => calls.push('click'),
    remove: () => calls.push('remove'),
  }
  const browser = {
    URL: {
      createObjectURL(value) {
        blob = value
        return 'blob:menu'
      },
      revokeObjectURL: (url) => calls.push(url),
    },
    document: {
      createElement: () => anchor,
      body: { appendChild: () => calls.push('append') },
    },
    setTimeout: (fn) => fn(),
  }
  saveCatalogSnapshot(doc, browser)
  assert.match(anchor.download, /^catalogue-\d{4}-\d{2}-\d{2}.*\.json$/)
  assert.equal(anchor.href, 'blob:menu')
  assert.deepEqual(
    JSON.parse(await blob.text()),
    JSON.parse(JSON.stringify(doc))
  )
  assert.deepEqual(calls, ['append', 'click', 'remove', 'blob:menu'])
})

test('the Products page renders the download button only for import administrators', () => {
  const source = fs.readFileSync(
    path.resolve(__dirname, '../pages/products/index.vue'),
    'utf8'
  )
  const { template } = compiler.parseComponent(source)
  assert.deepEqual(compiler.compile(template.content).errors, [])
  assert.match(
    template.content,
    /<v-btn\s+v-if="canImportCatalogue"[^>]+@click="downloadCatalogue"[^>]*>[^]*?Télécharger le catalogue/
  )
})
