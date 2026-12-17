const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const test = require('node:test')
const compiler = require('vue-template-compiler')
const Vue = require('vue')

function loadVueOptions(path, imports = {}) {
  const { template, script } = compiler.parseComponent(
    fs.readFileSync(path, 'utf8')
  )
  assert.deepEqual(compiler.compile(template.content).errors, [])
  const code = script.content
    .replace(/^import .*$/gm, '')
    .replace('export default', 'return')
  return vm.compileFunction(
    code,
    Object.keys(imports)
  )(...Object.values(imports))
}

function form(category = null, result = true) {
  const options = loadVueOptions('components/categories/CategoryForm.vue', {
    ProductImagePanel: {},
  })
  const requests = []
  const routes = []
  const view = new Vue({
    ...options,
    propsData: { category },
    beforeCreate() {
      this.$store = {
        get: (key) =>
          key === 'staticURL' ? 'https://api.example/' : 'Erreur de sauvegarde',
        dispatch: (...args) => {
          requests.push(args)
          return Promise.resolve(result)
        },
      }
      this.$router = { push: (route) => routes.push(route) }
    },
  })
  view.valid = true
  return { view, requests, routes }
}

test('both category screens use the shared panel, and the menu keeps its category previews', () => {
  for (const path of [
    'pages/categories/newcategory.vue',
    'pages/categories/edit/_id.vue',
  ]) {
    const source = fs.readFileSync(path, 'utf8')
    assert.match(source, /<CategoryForm/)
    assert.doesNotMatch(source, /v-file-input/)
  }
  const source = fs.readFileSync(
    'components/categories/CategoryForm.vue',
    'utf8'
  )
  assert.match(source, /<ProductImagePanel/)
  assert.match(source, /output-mime-type="image\/jpeg"/)
  assert.match(source, /@crop-pending="cropPending = \$event"/)
  assert.match(
    fs.readFileSync('pages/categories/index.vue', 'utf8'),
    /v-avatar/
  )
  assert.match(
    fs.readFileSync('pages/products/index.vue', 'utf8'),
    /categoryImageSrc/
  )
})

test('category form headers show French titles instead of route names', () => {
  const dashboard = fs.readFileSync('helpers/listdashboard.js', 'utf8')
  assert.match(
    dashboard,
    /title: 'Modifier la catégorie',\s*routeName: 'categories-edit-id'/
  )
  assert.match(
    dashboard,
    /title: 'Ajouter une catégorie',\s*routeName: 'categories-newcategory'/
  )
})

test('the library opens its selection in the cropper, never uploading the original', () => {
  const panel = loadVueOptions('components/products/ProductImagePanel.vue', {
    ImageCropper: {},
    ProductImageLibraryPicker: {},
  })
  const loads = []
  const view = {
    libraryOpen: true,
    $refs: { cropper: { loadFile: (file) => loads.push(file) } },
  }
  const image = new File(['image'], 'menu.webp')
  panel.methods.useLibraryImage.call(view, image)
  assert.equal(view.libraryOpen, false)
  assert.deepEqual(loads, [image])
})

test('creation waits for crop confirmation and sends a named JPEG accepted by the category API', async () => {
  const { view, requests, routes } = form()
  view.name = 'Pizza'
  view.cropPending = true
  await view.save()
  assert.equal(requests.length, 0)
  view.cropPending = false
  view.image = new Blob(['crop'], { type: 'image/jpeg' })
  await view.save()
  const [[action, data]] = requests
  assert.equal(action, 'categories/postCategory')
  assert.equal(data.name, 'Pizza')
  const store = fs.readFileSync('store/categories.js', 'utf8')
  const payload = vm.compileFunction(
    store.slice(
      store.indexOf('const categoryPayload'),
      store.indexOf('export const actions')
    ) + '\nreturn categoryPayload'
  )()
  const file = payload(data).get('image')
  assert.match(file.name, /\.jpg$/)
  assert.equal(file.type, 'image/jpeg')
  assert.equal(await file.text(), 'crop')
  assert.deepEqual(routes, ['/categories'])
})

test('renaming keeps the saved image, while replacing it sends the new crop', async () => {
  const category = { id: 8, name: 'Pizza', image: 'ancienne.jpg' }
  const { view, requests } = form(category)
  assert.equal(
    view.previewUrl,
    'https://api.example/api/v1/imgcategories/ancienne.jpg'
  )
  view.name = 'Pizzas'
  await view.save()
  assert.deepEqual(requests[0], [
    'categories/patchCategory',
    { id: 8, data: { name: 'Pizzas' } },
  ])
  const replacement = form(category)
  replacement.view.image = new Blob(['new'], { type: 'image/jpeg' })
  await replacement.view.save()
  assert.equal(await replacement.requests[0][1].data.image.text(), 'new')
})

test('an oversized image or failed request leaves the form available for retry', async () => {
  const { view, requests, routes } = form(null, false)
  view.name = 'Pizza'
  view.image = new Blob([new Uint8Array(3 * 1024 * 1024 + 1)], {
    type: 'image/jpeg',
  })
  await view.save()
  assert.equal(requests.length, 0)
  view.image = null
  await view.save()
  assert.equal(requests.length, 1)
  assert.equal(view.saving, false)
  assert.ok(view.error)
  assert.deepEqual(routes, [])
})
