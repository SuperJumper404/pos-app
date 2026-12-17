<template>
  <div>
    <div class="catalog-photo-toolbar">
      <v-btn
        outlined
        color="primary"
        class="text-none"
        :loading="uploading"
        :disabled="disabled"
        @click="$refs.photoFiles.click()"
      >
        <v-icon left>mdi-upload</v-icon>
        Ajouter des photos
      </v-btn>
      <input
        ref="photoFiles"
        type="file"
        accept=".jpg,.jpeg,.png,.webp"
        multiple
        hidden
        @change="readPhotoFiles"
      />
      <span v-if="assets.length" class="catalog-photo-count">
        {{ assets.length }}
        {{ assets.length > 1 ? 'photos disponibles' : 'photo disponible' }}
      </span>
    </div>

    <v-text-field
      v-if="targets.length > 7"
      v-model="query"
      dense
      outlined
      clearable
      hide-details
      class="mb-3"
      prepend-inner-icon="mdi-magnify"
      label="Rechercher une catégorie, un produit ou un choix"
      @input="expanded = null"
    />

    <p v-if="!matchingTargets.length" class="mb-0">
      {{
        targets.length
          ? 'Aucun résultat.'
          : 'Aucune catégorie, aucun produit ni choix à illustrer.'
      }}
    </p>

    <v-expansion-panels
      v-else
      v-model="expanded"
      accordion
      flat
      class="catalog-photo-list"
    >
      <v-expansion-panel v-for="target in matchingTargets" :key="target.key">
        <v-expansion-panel-header>
          <div class="catalog-photo-row">
            <span class="font-weight-medium">{{ target.label }}</span>
            <span class="catalog-photo-status">{{ photoStatus(target) }}</span>
          </div>
        </v-expansion-panel-header>
        <v-expansion-panel-content>
          <div class="catalog-photo-editor">
            <div class="catalog-photo-previews">
              <figure v-if="target.existingImage">
                <img :src="currentPhotoUrl(target)" alt="" />
                <figcaption>Photo actuelle</figcaption>
              </figure>
              <figure v-if="selection(target.key).assetId">
                <img
                  v-if="thumbnails[selection(target.key).assetId]"
                  :src="thumbnails[selection(target.key).assetId]"
                  alt=""
                />
                <div v-else class="catalog-photo-placeholder">
                  <v-icon color="primary">mdi-image-outline</v-icon>
                </div>
                <figcaption>Photo proposée</figcaption>
              </figure>
            </div>

            <div class="catalog-photo-controls">
              <v-autocomplete
                :value="selection(target.key).assetId"
                :items="assetOptions"
                item-text="label"
                item-value="id"
                label="Photo à associer"
                no-data-text="Aucune photo disponible"
                :hint="target.sourcePath || ''"
                :persistent-hint="Boolean(target.sourcePath)"
                :disabled="disabled"
                outlined
                dense
                clearable
                @change="selectAsset(target.key, $event)"
              />
              <v-checkbox
                v-if="target.existingImage && selection(target.key).assetId"
                :input-value="selection(target.key).replace"
                :disabled="disabled"
                label="Remplacer la photo"
                class="mt-0"
                hide-details
                @change="setReplacement(target.key, $event)"
              />
              <v-btn
                text
                color="primary"
                class="text-none px-1 mt-1"
                :disabled="disabled"
                @click="libraryTarget = target.key"
              >
                <v-icon small left>mdi-image-search-outline</v-icon>
                Choisir dans la bibliothèque
              </v-btn>
            </div>
          </div>
        </v-expansion-panel-content>
      </v-expansion-panel>
    </v-expansion-panels>

    <v-dialog
      :value="Boolean(libraryTarget)"
      attach
      max-width="900"
      scrollable
      aria-label="Bibliothèque de photos"
      @input="dismissLibrary"
    >
      <v-card v-if="libraryTarget">
        <v-card-title class="se-modal-title">
          Bibliothèque de photos
          <v-spacer />
          <v-btn
            icon
            aria-label="Fermer la bibliothèque"
            @click="dismissLibrary(false)"
          >
            <v-icon>mdi-close</v-icon>
          </v-btn>
        </v-card-title>
        <v-card-text>
          <ProductImageLibraryPicker @select="uploadLibraryPhoto" />
        </v-card-text>
      </v-card>
    </v-dialog>
  </div>
</template>

<script>
import ProductImageLibraryPicker from '@/components/products/ProductImageLibraryPicker'

const imageDirectories = {
  category: 'imgcategories',
  product: 'imgproducts',
  choice: 'imgcustomizations',
}

export default {
  name: 'CatalogImportPhotos',
  components: { ProductImageLibraryPicker },
  props: {
    targets: { type: Array, required: true },
    assets: { type: Array, required: true },
    images: { type: Object, required: true },
    loadPhoto: { type: Function, required: true },
    disabled: { type: Boolean, default: false },
    uploading: { type: Boolean, default: false },
  },
  data() {
    return {
      expanded: null,
      query: '',
      libraryTarget: null,
      thumbnails: {},
    }
  },
  computed: {
    matchingTargets() {
      const query = String(this.query || '')
        .trim()
        .toLowerCase()
      return this.targets.filter((target) =>
        target.label.toLowerCase().includes(query)
      )
    },
    assetOptions() {
      return this.assets.map((asset) => ({
        ...asset,
        label: asset.path || asset.name,
      }))
    },
    activeAssetId() {
      const target = this.matchingTargets[this.expanded]
      return target ? this.selection(target.key).assetId : null
    },
  },
  watch: {
    activeAssetId(assetId) {
      this.loadThumbnail(assetId)
    },
  },
  beforeDestroy() {
    Object.values(this.thumbnails).forEach((url) => {
      if (url) URL.revokeObjectURL(url)
    })
  },
  methods: {
    selection(key) {
      return this.images[key] || { assetId: null, replace: false }
    },
    photoStatus(target) {
      const { assetId, replace } = this.selection(target.key)
      if (target.existingImage && !replace) {
        return assetId ? 'Remplacement à confirmer' : 'Photo conservée'
      }
      if (assetId) return 'Photo prête'
      if (target.sourcePath) return 'Fichier à associer'
      return 'Aucune photo à importer'
    },
    selectAsset(key, assetId) {
      this.$emit('select-image', key, {
        assetId: assetId || null,
        replace: false,
      })
    },
    setReplacement(key, checked) {
      this.$emit('select-image', key, {
        assetId: this.selection(key).assetId,
        replace: checked === true,
      })
    },
    readPhotoFiles(event) {
      const files = Array.from(event.target.files)
      if (files.length) this.$emit('upload', files)
      event.target.value = ''
    },
    uploadLibraryPhoto(file) {
      this.$emit('upload', [file], this.libraryTarget)
      this.dismissLibrary(false)
    },
    dismissLibrary(isOpen) {
      if (!isOpen) this.libraryTarget = null
    },
    currentPhotoUrl(target) {
      const site = String(this.$store.get('staticURL') || '').replace(
        /\/+$/,
        ''
      )
      const image = target.existingImage
      if (/^(?:https?:|data:|\/)/.test(image)) return image
      const kind = target.existingImageKind || target.kind
      const directory = imageDirectories[kind] || imageDirectories.product
      return `${site}/api/v1/${directory}/${encodeURIComponent(image)}`
    },
    async loadThumbnail(assetId) {
      if (!assetId || assetId in this.thumbnails) return
      this.$set(this.thumbnails, assetId, null)
      try {
        const blob = await this.loadPhoto(assetId)
        if (!this._isDestroyed && !this._isBeingDestroyed) {
          this.$set(this.thumbnails, assetId, URL.createObjectURL(blob))
        }
      } catch {
        this.$delete(this.thumbnails, assetId)
      }
    },
  },
}
</script>

<style scoped>
.catalog-photo-toolbar,
.catalog-photo-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--se-space-2, 8px) var(--se-space-3, 12px);
}

.catalog-photo-toolbar {
  justify-content: flex-start;
  margin-bottom: var(--se-space-3, 12px);
}

.catalog-photo-count,
.catalog-photo-status {
  color: var(--se-color-text-muted, #687386);
  font-size: 0.875rem;
}

.catalog-photo-row {
  padding-right: var(--se-space-3, 12px);
}

.catalog-photo-list {
  border: thin solid var(--se-color-border, #dfe5ee);
  border-radius: var(--se-radius-md, 8px);
}

.catalog-photo-editor {
  display: flex;
  flex-wrap: wrap;
  gap: var(--se-space-4, 16px);
}

.catalog-photo-previews {
  display: flex;
  flex-wrap: wrap;
  gap: var(--se-space-3, 12px);
}

.catalog-photo-previews figure {
  margin: 0;
  font-size: 0.8125rem;
}

.catalog-photo-previews img,
.catalog-photo-placeholder {
  width: 100px;
  height: 75px;
  object-fit: cover;
  display: grid;
  place-items: center;
  background: var(--se-color-surface-muted, #f8fafc);
  border-radius: var(--se-radius-sm, 6px);
}

.catalog-photo-controls {
  flex: 1 1 240px;
  max-width: 500px;
  min-width: 0;
}
</style>
