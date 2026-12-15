/* eslint-disable no-console */
const assert = require('assert')
const fs = require('fs')
const path = require('path')

const newProduct = fs.readFileSync(
  path.join(__dirname, '..', 'pages', 'products', 'newproduct.vue'),
  'utf8'
)
const cropper = fs.readFileSync(
  path.join(__dirname, '..', 'components', 'ImageCropper.vue'),
  'utf8'
)
const editProduct = fs.readFileSync(
  path.join(__dirname, '..', 'pages', 'products', 'edit', '_id', 'index.vue'),
  'utf8'
)
const panel = fs.readFileSync(
  path.join(__dirname, '..', 'components', 'products', 'ProductImagePanel.vue'),
  'utf8'
)

assert.match(newProduct, /<ProductImagePanel v-model="productImg"/)
assert.match(editProduct, /<ProductImagePanel v-model="productImg" :preview-url="productImageUrl"/)
assert.match(panel, /ProductImageLibraryPicker @select="useLibraryImage"/)
assert.match(panel, /v-dialog v-model="libraryOpen"/)
assert.match(panel, /:preview-url-prop="previewUrl"/)
assert.match(panel, /this\.\$refs\.cropper\.loadFile\(file\)/)
assert.match(panel, /this\.libraryOpen = false/)
assert.match(
  fs.readFileSync(
    path.join(
      __dirname,
      '..',
      'components',
      'products',
      'ProductImageLibraryPicker.vue'
    ),
    'utf8'
  ),
  /prefix:\s*''/
)
assert.match(cropper, /loadFile\(file\)/)
assert.match(cropper, /this\.rawInput = file/)

console.log('product image library UI tests passed')
