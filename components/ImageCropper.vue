<template>
  <v-card :outlined="!compact" :flat="compact" :class="{ 'image-cropper--compact': compact }">
    <v-file-input
      :id="inputId"
      ref="fileInput"
      v-model="rawInput"
      type="file"
      accept="image/*"
      multiple
      class="d-none"
      :disabled="disabled"
      @change="onPick"
    />
    <div
      v-if="!src && !previewUrlLocal"
      :class="{ 'd-flex justify-center flex-column align-center': !compact }"
    >
      <slot name="empty" :pick="pickImage">
        <v-hover v-slot="{ hover }">
          <div class="placeholder">
            <v-icon
              size="140"
              :class="['placeholder-icon', { 'placeholder-icon--hover': hover }]"
              @click="pickImage"
            >
              mdi-image-plus-outline
            </v-icon>
          </div>
        </v-hover>
        <v-btn
          :disabled="disabled"
          color="success"
          class="text-none mt-5 mb-5"
          @click="pickImage"
        >
          <v-icon class="mr-1">mdi-cloud-upload</v-icon> Importer une image
        </v-btn>
      </slot>
    </div>
    <client-only>
      <div v-if="src && !previewUrl" class="stage">
        <Cropper
          ref="cropper"
          class="cropper"
          :src="src"
          :stencil-props="{ aspectRatio: ratioLocal }"
          :canvas="canvasSize"
        />
      </div>
    </client-only>
    <div v-if="previewUrl && !compact" class="preview">
      <v-img
        :src="previewUrl"
        :aspect-ratio="ratioLocal"
        class="preview-image"
      />
    </div>
    <div v-if="previewUrlLocal" class="preview">
      <v-img
        :src="previewUrlLocal"
        :aspect-ratio="ratioLocal"
        class="preview-image"
      />
    </div>
    <div v-if="src || previewUrlLocal" :class="['d-flex', compact ? 'compact-actions' : 'justify-center']">
      <v-btn
        v-if="!previewUrl && previewUrlLocal === null"
        :class="compact ? 'text-none' : 'text-none ml-2 mr-2 mt-4 mb-4'"
        color="primary"
        :disabled="disabled"
        @click="crop"
        >Valider <v-icon small right>mdi-check-circle</v-icon></v-btn
      >
      <v-btn
        v-if="!previewUrl || previewUrlLocal === null"
        :class="compact ? 'text-none' : 'text-none ml-2 mr-2 mt-4 mb-4'"
        :color="compact ? 'primary' : 'warning'"
        :outlined="compact"
        :disabled="disabled"
        @click="reset"
        >{{ compact ? (previewUrl ? 'Annuler la modification' : 'Annuler') : 'Changer' }}
        <v-icon v-if="!compact" small right>mdi-image-edit</v-icon></v-btn
      >
    </div>
  </v-card>
</template>

<script>
import { Cropper } from 'vue-advanced-cropper'
import { createComponentInputId } from '@/helpers/customizations'

export default {
  name: 'ImageCropper',
  components: { Cropper },

  // Vue 2 v-model: prop = value, event = input
  props: {
    compact: { type: Boolean, default: false },
    disabled: { type: Boolean, default: false },
    outputMimeType: { type: String, default: 'image/webp', validator: value => ['image/webp', 'image/png', 'image/jpeg'].includes(value) },
    value: {
      type: [Blob, null],
      default: null,
    },
    previewUrlProp: {
      type: String,
      default: null,
    },
    ratio: {
      type: Number,
      default: 4 / 3,
    },
  },

  data() {
    return {
      src: null,
      inputUrl: null,
      rawInput: null,
      ratioLocal: null,
      previewUrl: null,
      previewObjUrl: null,
      previewUrlLocal: null,
    }
  },
  computed: {
    inputId() {
      return createComponentInputId('image-cropper', this._uid)
    },
    canvasSize() {
      const width = 1600
      const ratio = Number(this.ratioLocal) || Number(this.ratio) || 4 / 3

      return {
        width,
        height: Math.round(width / ratio),
      }
    },
  },
  watch: {
    previewUrlProp: {
      immediate: true,
      handler(val) {
        this.previewUrlLocal = val
      },
    },
    ratio: {
      immediate: true,
      handler(val) {
        this.ratioLocal = val
      },
    },
  },
  beforeDestroy() {
    this.cleanup()
  },
  methods: {
    pickImage() {
      if (!this.disabled) this.$refs.fileInput.$el.querySelector('input').click()
    },

    cleanup() {
      if (this.inputUrl) URL.revokeObjectURL(this.inputUrl)
      if (this.previewObjUrl) URL.revokeObjectURL(this.previewObjUrl)
      this.inputUrl = null
      this.previewObjUrl = null
    },

    onPick() {
      // v-file-input avec multiple => tableau; sans multiple => File direct
      const file = Array.isArray(this.rawInput)
        ? this.rawInput[0]
        : this.rawInput
      this.loadFile(file)
    },

    loadFile(file) {
      if (!file || this.disabled) return
      this.cleanup()

      this.rawInput = file
      this.inputUrl = URL.createObjectURL(file)
      this.src = this.inputUrl

      // reset preview + valeur v-model (on n'a pas encore crop)
      this.previewUrl = null
      this.previewUrlLocal = null
      this.$emit('crop-pending', true)
      this.$emit('input', null)
    },

    crop() {
      const inst = this.$refs.cropper
      if (!inst) return

      const result = inst.getResult && inst.getResult()
      const canvas = result && result.canvas
      if (!canvas) return

      const source = this.src
      canvas.toBlob(
        (blob) => {
          if (!blob || this.src !== source || this._isDestroyed) return

          // Preview interne (optionnel, mais utile)
          if (this.previewObjUrl) URL.revokeObjectURL(this.previewObjUrl)
          this.previewObjUrl = URL.createObjectURL(blob)
          this.previewUrl = this.previewObjUrl

          // >>> v-model mis à jour ici <<<
          this.$emit('input', blob)
          this.$emit('crop-pending', false)
        },
        this.outputMimeType,
        0.9
      )
    },

    reset() {
      this.cleanup()
      this.src = null
      this.rawInput = null
      this.previewUrl = null
      this.previewUrlLocal = null
      this.$emit('input', null)
      this.$emit('crop-pending', false)
    },
  },
}
</script>

<style scoped>
.stage {
  margin-top: 12px;
}
.cropper {
  width: 100%;
  height: 460px;
  background: #eee;
  border-radius: 12px;
  overflow: hidden;
}

.image-cropper--compact .cropper {
  height: 220px;
}

.compact-actions {
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 8px;
}

.compact-actions .v-btn {
  min-height: var(--se-touch-target);
  letter-spacing: normal;
}

.preview {
  margin-top: 12px;
  padding: 0 12px;
}

.preview-image {
  margin-top: 12px;
  border-radius: 12px;
  overflow: hidden;
}

.preview-image ::v-deep .v-image__image {
  background-position: center;
  background-size: cover;
}

.placeholder {
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
}

.placeholder-icon {
  transition: transform 160ms ease, opacity 160ms ease;
  opacity: 0.85;
}

.placeholder-icon--hover {
  transform: scale(1.06);
  opacity: 1;
}
</style>
