const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const test = require('node:test')
const compiler = require('vue-template-compiler')
const {
  createCatalogImportApi,
  reconcileImageOverrides,
  syncImageSelections,
} = require('../helpers/catalogImport')

const targets = [
  {
    key: 'product:calzone',
    sourcePath: 'images/calzone.jpg',
    existingImage: 'old.jpg',
  },
  { key: 'product:reine', sourcePath: 'images/reine.png' },
  { key: 'choice:calzone:garniture:thon', sourcePath: 'images/thon.jpg' },
]

test('previews current category photos and confirms replacements separately', () => {
  const file = path.join(__dirname, '../components/products/CatalogImportPhotos.vue')
  const { script, template } = compiler.parseComponent(fs.readFileSync(file, 'utf8'))
  assert.deepEqual(compiler.compile(template.content).errors, [])
  const context = { module: {}, ProductImageLibraryPicker: {} }
  vm.runInNewContext(
    script.content
      .replace(/^import .*$/gm, '')
      .replace('export default', 'module.exports ='),
    context
  )
  const { methods } = context.module.exports
  const target = {
    key: 'category:pizza',
    kind: 'category',
    sourcePath: 'images/pizza.png',
    existingImage: 'old pizza.png',
  }
  const assets = [{ id: 'new', path: 'images/pizza.png' }]
  const component = {
    ...methods,
    $store: { get: () => 'https://shop.test/' },
    images: syncImageSelections([target], assets, {}),
    $emit(event, key, selection) {
      assert.equal(event, 'select-image')
      this.images[key] = selection
    },
  }
  assert.equal(
    component.currentPhotoUrl(target),
    'https://shop.test/api/v1/imgcategories/old%20pizza.png'
  )
  assert.equal(component.images[target.key].replace, false)
  component.setReplacement(target.key, true)
  assert.equal(component.images[target.key].replace, true)
  component.selectAsset(target.key, 'another')
  assert.equal(component.images[target.key].replace, false)
})

test('uses an exact ZIP path and a unique upload name without opting into replacement', () => {
  const assets = [
    { id: 'zip', name: 'calzone.jpg', path: 'images/calzone.jpg' },
    { id: 'different', name: 'calzone.jpg', path: 'extras/calzone.jpg' },
    { id: 'direct', name: 'reine.png', path: 'reine.png' },
    { id: 'ambiguous-1', name: 'thon.jpg', path: 'extras/thon.jpg' },
    { id: 'ambiguous-2', name: 'thon.jpg', path: 'uploads/thon.jpg' },
  ]
  assert.deepEqual(syncImageSelections(targets, assets, {}), {
    'product:calzone': { assetId: 'zip', replace: false },
    'product:reine': { assetId: 'direct', replace: false },
  })
})

test('keeps the explicit replacement decision and a photo cleared in the preview', () => {
  const assets = [
    { id: 'zip', name: 'calzone.jpg', path: 'images/calzone.jpg' },
  ]
  const images = {
    'product:calzone': { assetId: 'zip', replace: true },
    'product:reine': { assetId: null, replace: false },
    removed: { assetId: 'zip', replace: true },
  }
  assert.deepEqual(syncImageSelections(targets, assets, images), {
    'product:calzone': images['product:calzone'],
    'product:reine': images['product:reine'],
  })
})

test('requires a manual selection when a direct filename matches distinct references', () => {
  const duplicateReferences = [
    { key: 'product:a', sourcePath: 'images/produits/photo.png' },
    { key: 'choice:b:c:d', sourcePath: 'images/choix/photo.png' },
  ]
  const assets = [
    { id: 'direct', name: 'photo.png', path: 'uploads/photo.png' },
  ]
  assert.deepEqual(syncImageSelections(duplicateReferences, assets, {}), {})
})

test('requires a fresh photo approval after a shop change or matching a different record', () => {
  const [calzone, reine] = targets
  const previous = [
    { ...calzone, targetId: 31 },
    { ...reine, targetId: 32 },
  ]
  const decisions = {
    [calzone.key]: { assetId: 'zip', replace: true },
    [reine.key]: { assetId: 'direct', replace: false },
  }
  assert.deepEqual(
    reconcileImageOverrides(previous, previous, decisions),
    decisions
  )
  assert.deepEqual(
    reconcileImageOverrides(previous, previous, decisions, true),
    {
      [calzone.key]: { assetId: 'zip', replace: false },
      [reine.key]: { assetId: 'direct', replace: false },
    }
  )
  assert.deepEqual(
    reconcileImageOverrides(
      previous,
      [
        { ...previous[0], existingImage: 'changed.jpg' },
        { ...previous[1], targetId: 57 },
      ],
      decisions
    ),
    {
      [calzone.key]: { assetId: 'zip', replace: false },
    }
  )
})

test('sends the source file and batches of actual image files via multipart', async () => {
  const requests = []
  const axios = {
    $post(url, body, config) {
      requests.push({ url, body, config })
      return { draftId: 'pending', assets: [], preview: { revision: 'v1' } }
    },
    $get(url, config) {
      requests.push({ url, config })
      return new Blob(['image'], { type: 'image/png' })
    },
  }
  const api = createCatalogImportApi(axios, 'test-token')
  await api.start(new File(['{}'], 'catalogue.zip'))
  await api.addImages(
    'pending',
    [
      new File(['first'], 'first.png', { type: 'image/png' }),
      new File(['second'], 'second.jpg', { type: 'image/jpeg' }),
    ],
    { 'product:reine': 5 }
  )
  await api.getPhoto('pending', 'first')
  await api.apply('pending', {
    revision: 'v1',
    resolutions: { 'product:reine': 5 },
    images: { 'product:reine': { assetId: 'first', replace: true } },
  })
  assert.equal(requests[0].url, '/baseurl/api/v1/catalog-import')
  assert.equal(requests[0].body.get('file').name, 'catalogue.zip')
  assert.equal(requests[1].url, '/baseurl/api/v1/catalog-import/pending/images')
  assert.deepEqual(
    requests[1].body.getAll('images').map((file) => file.name),
    ['first.png', 'second.jpg']
  )
  assert.equal(requests[1].body.get('resolutions'), '{"product:reine":5}')
  assert.equal(requests[2].config.responseType, 'blob')
  assert.equal(requests[2].config.headers.Authorization, 'Bearer test-token')
  assert.equal(requests[3].body.revision, 'v1')
  assert.equal(requests[3].body.images['product:reine'].replace, true)
})

test('opens the import from Products and routes overridden choice photos to the correct directory', () => {
  const read = (...files) =>
    fs.readFileSync(path.join(__dirname, '..', ...files), 'utf8')
  const products = read('pages', 'products', 'index.vue')
  const choiceCard = read(
    'components',
    'products',
    'CustomizationChoiceCard.vue'
  )
  assert.match(
    products,
    /v-if="canImportCatalogue"[\s\S]*?Importer un catalogue/
  )
  assert.match(
    products,
    /<CatalogImportDialog[\s\S]*?@applied="refreshImportedCatalogue"/
  )
  assert.match(choiceCard, /image_kind\s*===\s*'choice'/)
})

test('shows category moves separately from price changes before confirmation', () => {
  const dialog = fs.readFileSync(
    path.join(__dirname, '../components/products/CatalogImportDialog.vue'),
    'utf8'
  )
  assert.match(dialog, /move: 'Déplacer'/)
  assert.match(dialog, /change\.action === 'move'/)
  assert.match(dialog, /displayChange\(change\.before\)/)
  assert.match(dialog, /displayChange\(change\.after\)/)
})
