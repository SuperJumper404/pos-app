<template>
  <v-card outlined class="pa-4">
    <div class="d-flex justify-end mb-4">
      <v-btn
        outlined
        color="primary"
        class="text-none"
        :disabled="disabled"
        @click="libraryOpen = true"
      >
        <v-icon left>mdi-image-search-outline</v-icon>
        Bibliothèque d’images
      </v-btn>
    </div>
    <ImageCropper
      ref="cropper"
      :value="value"
      :output-mime-type="outputMimeType"
      :disabled="disabled"
      :preview-url-prop="previewUrl"
      @crop-pending="$emit('crop-pending', $event)"
      @input="$emit('input', $event)"
    />

    <v-dialog v-model="libraryOpen" max-width="980" scrollable>
      <v-card>
        <v-card-title class="se-modal-title">
          <div class="se-modal-title__text">
            <v-icon color="primary" class="mr-2">
              mdi-image-search-outline
            </v-icon>
            Bibliothèque d’images
          </div>
          <v-spacer />
          <v-btn
            icon
            aria-label="Fermer la bibliothèque"
            @click="libraryOpen = false"
          >
            <v-icon>mdi-close</v-icon>
          </v-btn>
        </v-card-title>
        <v-card-text class="image-library-dialog__body pa-4">
          <ProductImageLibraryPicker @select="useLibraryImage" />
        </v-card-text>
      </v-card>
    </v-dialog>
  </v-card>
</template>

<script>
import ImageCropper from '@/components/ImageCropper'
import ProductImageLibraryPicker from '@/components/products/ProductImageLibraryPicker'

export default {
  components: { ImageCropper, ProductImageLibraryPicker },
  props: {
    outputMimeType: { type: String, default: 'image/webp' },
    disabled: { type: Boolean, default: false },
    value: { type: Blob, default: null },
    previewUrl: { type: String, default: null },
  },
  data: () => ({ libraryOpen: false }),
  methods: {
    useLibraryImage(file) {
      if (!file || this.disabled) return
      this.libraryOpen = false
      this.$refs.cropper.loadFile(file)
    },
  },
}
</script>

<style scoped>
.image-library-dialog__body {
  background: #f7f9fc;
}
</style>
