<template>
  <v-container>
    <v-row class="mt-5">
      <v-col cols="12" sm="5" md="4">
        <ProductImagePanel
          v-model="image"
          :preview-url="previewUrl"
          :disabled="saving"
          output-mime-type="image/jpeg"
          @crop-pending="cropPending = $event"
        />
      </v-col>
      <v-col cols="12" sm="7" md="8">
        <v-form v-model="valid" @submit.prevent="save">
          <v-text-field
            v-model="name"
            label="Nom de la catégorie"
            :rules="[
              (value) => !!value.trim() || 'Le nom de la catégorie est requis',
            ]"
            :disabled="saving"
            required
            autofocus
          />
          <v-alert v-if="cropPending" dense text type="info">
            Validez le recadrage avant d’enregistrer la catégorie.
          </v-alert>
          <v-alert v-if="tooLarge || error" dense text type="error">
            {{
              tooLarge
                ? 'L’image recadrée dépasse 3 Mo. Choisissez une autre image.'
                : error
            }}
          </v-alert>
          <div class="d-flex flex-wrap justify-end">
            <v-btn
              class="text-none mr-2"
              text
              :disabled="saving"
              to="/categories"
            >
              Annuler
            </v-btn>
            <v-btn
              class="text-none"
              type="submit"
              color="primary"
              :disabled="!canSave"
              :loading="saving"
            >
              {{ category ? 'Enregistrer' : 'Créer la catégorie' }}
            </v-btn>
          </div>
        </v-form>
      </v-col>
    </v-row>
  </v-container>
</template>

<script>
import ProductImagePanel from '@/components/products/ProductImagePanel'

export default {
  components: { ProductImagePanel },
  props: {
    category: { type: Object, default: null },
  },
  data() {
    return {
      name: this.category?.name || '',
      image: null,
      cropPending: false,
      saving: false,
      valid: false,
      error: '',
    }
  },
  computed: {
    previewUrl() {
      if (!this.category?.image) return null
      const base = this.$store.get('staticURL').replace(/\/+$/, '')
      return `${base}/api/v1/imgcategories/${encodeURIComponent(
        this.category.image
      )}`
    },
    tooLarge() {
      return this.image && this.image.size > 3 * 1024 * 1024
    },
    canSave() {
      return this.valid && !this.saving && !this.cropPending && !this.tooLarge
    },
  },
  methods: {
    async save() {
      if (!this.canSave) return
      this.saving = true
      this.error = ''
      try {
        const data = { name: this.name.trim() }
        // Omitting image keeps the current photo when only the name changes.
        if (this.image) {
          const extension = this.image.type === 'image/png' ? 'png' : 'jpg'
          data.image = new File([this.image], `categorie.${extension}`, {
            type: this.image.type,
          })
        }
        const saved = this.category
          ? await this.$store.dispatch('categories/patchCategory', {
              id: this.category.id,
              data,
            })
          : await this.$store.dispatch('categories/postCategory', data)
        if (saved) {
          this.$router.push('/categories')
        } else {
          this.error =
            this.$store.get('categories/message') ||
            'Impossible d’enregistrer la catégorie.'
        }
      } catch {
        this.error = 'Impossible d’enregistrer la catégorie. Réessayez.'
      } finally {
        this.saving = false
      }
    },
  },
}
</script>
