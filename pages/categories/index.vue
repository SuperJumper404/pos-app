<template>
  <v-container>
    <v-card
      v-if="loadPage"
      outlined
      class="mt-5 overflow-y-auto"
      style="height: 350px"
    >
      <Loading />
    </v-card>
    <v-card v-else outlined class="mt-5 overflow-y-auto">
      <v-app-bar flat color="grey lighten-4" light>
        <v-spacer></v-spacer>
        <v-btn
          color="success"
          class="mr-3 text-none"
          :disabled="movingProducts"
          @click="$router.push('/categories/newcategory')"
          ><v-icon>mdi-plus</v-icon> Ajouter une catégorie</v-btn
        >
      </v-app-bar>
      <v-alert v-if="productsError" type="error" text class="ma-3">
        {{ productsError }}
        <v-btn text small class="text-none" :loading="productsLoading" @click="loadProducts">
          Réessayer
        </v-btn>
      </v-alert>
      <v-card-title
        v-if="dataCategories.length == 0"
        class="d-flex justify-center"
      >
        <v-icon large>mdi-emoticon-neutral-outline</v-icon>
        <h4>Aucune catégorie</h4>
      </v-card-title>
      <v-card
        v-for="(items, index) in dataCategories"
        :key="items.id"
        outlined
        class="ma-3"
      >
        <div class="category-list-main pa-3">
          <v-avatar size="48" class="category-list-avatar">
            <v-img v-if="items.image" :src="categoryImageSrc(items.image)"></v-img>
            <v-icon v-else>mdi-shape</v-icon>
          </v-avatar>
          <div class="category-details">
            <p class="font-weight-bold mb-0">{{ items.name }}</p>
            <v-btn
              v-if="isAdmin && !productsError"
              small
              text
              class="text-none mt-1 ml-n2"
              color="primary"
              :aria-expanded="sourceCategoryId === items.id"
              :aria-label="productCount(items.id) + ' dans ' + items.name"
              :disabled="movingProducts || productsLoading || !productsByCategory[items.id]"
              @click="toggleProducts(items.id)"
            >
              {{ productCount(items.id) }}
              <v-icon v-if="productsByCategory[items.id]" right small>
                {{ sourceCategoryId === items.id ? 'mdi-chevron-up' : 'mdi-chevron-down' }}
              </v-icon>
            </v-btn>
          </div>
          <div class="category-actions">
            <v-btn
              icon
              small
              :aria-label="'Monter ' + items.name"
              :disabled="index === 0 || orderLoading || movingProducts"
              @click="moveCategory(index, -1)"
            >
              <v-icon small>mdi-arrow-up</v-icon>
            </v-btn>
            <v-btn
              icon
              small
              :aria-label="'Descendre ' + items.name"
              :disabled="index === dataCategories.length - 1 || orderLoading || movingProducts"
              @click="moveCategory(index, 1)"
            >
              <v-icon small>mdi-arrow-down</v-icon>
            </v-btn>
            <v-btn
              outlined
              color="primary"
              class="text-none"
              :disabled="movingProducts"
              @click="$router.push(`/categories/edit/${items.id}`)"
            >
              Modifier <v-icon small right>mdi-pencil</v-icon>
            </v-btn>
            <v-btn
              text
              color="error"
              class="text-none"
              :disabled="movingProducts"
              @click="$router.push(`/categories/delete/${items.id}?modals=true`)"
            >
              Supprimer <v-icon small right>mdi-trash-can</v-icon>
            </v-btn>
          </div>
        </div>
        <v-expand-transition>
          <div v-if="isAdmin && sourceCategoryId === items.id">
            <v-divider />
            <div class="pa-3">
              <v-text-field
                v-model="productSearch"
                label="Rechercher un produit"
                prepend-inner-icon="mdi-magnify"
                dense
                outlined
                hide-details
                clearable
                :disabled="movingProducts"
              />
              <div class="selection-actions">
                <v-checkbox
                  class="ma-0 pa-0"
                  color="primary"
                  dense
                  hide-details
                  :input-value="!!filteredSelectedCount && filteredSelectedCount === filteredProducts.length"
                  :indeterminate="filteredSelectedCount > 0 && filteredSelectedCount < filteredProducts.length"
                  :disabled="movingProducts || !filteredProducts.length"
                  :label="'Tout sélectionner (' + filteredProducts.length + ')'"
                  @change="toggleFiltered"
                />
                <v-btn
                  v-if="selectedProductIds.length"
                  text
                  small
                  class="text-none"
                  :disabled="movingProducts"
                  @click="selectedProductIds = []"
                >
                  Tout désélectionner
                </v-btn>
              </div>
              <div v-if="filteredProducts.length" class="product-list">
                <v-checkbox
                  v-for="product in filteredProducts"
                  :key="product.id"
                  v-model="selectedProductIds"
                  :value="product.id"
                  :disabled="movingProducts"
                  color="primary"
                  class="ma-0 py-2 px-1"
                  dense
                  hide-details
                >
                  <template #label>
                    <span>{{ product.name }}</span>
                    <span class="ml-2 text-caption">#{{ product.id }}</span>
                  </template>
                </v-checkbox>
              </div>
              <p v-else class="text-center my-3">Aucun produit trouvé.</p>
              <v-divider />
              <v-alert v-if="moveError" type="error" text class="mt-3 mb-0">
                {{ moveError }}
              </v-alert>
              <p v-if="selectedProductIds.length > maxBatchSize" class="error--text mt-3 mb-0">
                Sélectionnez au maximum {{ maxBatchSize }} produits par déplacement.
              </p>
              <div v-if="destinations.length" class="move-actions mt-3">
                <span aria-live="polite" class="text-body-2 font-weight-medium">
                  {{ selectedProductIds.length }} {{ selectedProductIds.length > 1 ? 'produits sélectionnés' : 'produit sélectionné' }}
                </span>
                <v-autocomplete
                  v-model="destinationCategoryId"
                  :items="destinations"
                  :disabled="movingProducts"
                  item-text="name"
                  item-value="id"
                  label="Catégorie de destination"
                  no-data-text="Aucune catégorie trouvée"
                  dense
                  outlined
                  hide-details
                />
                <v-btn
                  color="primary"
                  class="text-none"
                  :loading="movingProducts"
                  :disabled="!canMoveProducts"
                  @click="moveProducts"
                >
                  Déplacer <v-icon right small>mdi-arrow-right</v-icon>
                </v-btn>
              </div>
              <p v-else class="mt-3 mb-0">
                Ajoutez une autre catégorie pour déplacer des produits.
              </p>
            </div>
          </div>
        </v-expand-transition>
      </v-card>
    </v-card>
    <NuxtChild />
  </v-container>
</template>
<script>
import Loading from '@/components/loading'
import formatdate from '@/helpers/formatdate'

const productsEndpoint = '/baseurl/api/v1/categories/products'
const requestConfig = () => ({
  headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
  skipGlobalErrorNotification: true,
})
const searchText = value => String(value || '').trim().toLowerCase()
  .normalize('NFD').replace(/[\u0300-\u036F]/g, '')

export default {
  components: {
    Loading,
  },
  mixins: [formatdate],
  middleware: 'auth',
  data() {
    return {
      loadPage: false,
      orderLoading: false,
      products: [],
      productsLoading: false,
      productsError: '',
      movingProducts: false,
      moveError: '',
      sourceCategoryId: null,
      destinationCategoryId: null,
      productSearch: '',
      selectedProductIds: [],
      maxBatchSize: 1000,
    }
  },

  computed: {
    isAdmin() {
      const user = this.$store.get('users/user')
      return Boolean(user && [0, '0'].includes(user.access) && user.session_subject !== 'service_point')
    },
    productsByCategory() {
      const groups = {}
      for (const product of this.products) {
        if (!groups[product.categoryId]) groups[product.categoryId] = []
        groups[product.categoryId].push(product)
      }
      return groups
    },
    sourceProducts() {
      return this.productsByCategory[this.sourceCategoryId] || []
    },
    filteredProducts() {
      const query = searchText(this.productSearch)
      return this.sourceProducts.filter(product => searchText(product.name).includes(query))
    },
    filteredSelectedCount() {
      const selected = new Set(this.selectedProductIds)
      return this.filteredProducts.filter(product => selected.has(product.id)).length
    },
    destinations() {
      return this.dataCategories.filter(category => category.id !== this.sourceCategoryId)
    },
    destination() {
      return this.destinations.find(category => category.id === this.destinationCategoryId)
    },
    canMoveProducts() {
      const ids = this.selectedProductIds
      if (!this.isAdmin || this.movingProducts || this.productsLoading || this.orderLoading) return false
      if (!this.destination || this.productsError || !ids.length || ids.length > this.maxBatchSize) return false
      if (!this.dataCategories.some(category => category.id === this.sourceCategoryId)) return false
      const sourceIds = new Set(this.sourceProducts.map(product => product.id))
      return new Set(ids).size === ids.length && ids.every(id => sourceIds.has(id))
    },
    dataCategories() {
      return this.$store.get('categories/dataCategories')
    },
    staticurl() {
      return this.$store.get('staticURL').replace(/\/+$/, '')
    },
    showModal() {
      return this.$route.name === 'categorie-edit-id'
    },
  },
  async mounted() {
    this.loadPage = true
    try {
      await Promise.all([
        this.$store.dispatch('categories/getAllCategories'),
        this.loadProducts(),
      ])
    } finally {
      this.loadPage = false
    }
  },
  methods: {
    productCount(categoryId) {
      const count = this.productsByCategory[categoryId]?.length || 0
      return `${count} produit${count > 1 ? 's' : ''}`
    },
    resetSelection() {
      this.selectedProductIds = []
      this.destinationCategoryId = null
      this.productSearch = ''
      this.moveError = ''
    },
    toggleProducts(categoryId) {
      if (this.movingProducts || this.productsLoading) return
      this.resetSelection()
      this.sourceCategoryId = this.sourceCategoryId === categoryId ? null : categoryId
    },
    toggleFiltered() {
      const ids = new Set(this.selectedProductIds)
      const allSelected = this.filteredSelectedCount === this.filteredProducts.length
      for (const product of this.filteredProducts) {
        if (allSelected) ids.delete(product.id)
        else ids.add(product.id)
      }
      this.selectedProductIds = [...ids]
    },
    async loadProducts() {
      if (!this.isAdmin || this.productsLoading) return
      this.productsLoading = true
      try {
        const { data } = await this.$axios.$get(productsEndpoint, requestConfig())
        if (!Array.isArray(data)) throw new Error('Liste de produits invalide.')
        this.products = data
        this.productsError = ''
        if (!this.sourceProducts.length) this.sourceCategoryId = null
      } catch (error) {
        this.products = []
        this.sourceCategoryId = null
        this.productsError = error.response?.data?.message || 'Impossible de charger les produits.'
      } finally {
        this.productsLoading = false
      }
    },
    async moveProducts() {
      if (!this.canMoveProducts) return
      this.movingProducts = true
      this.moveError = ''
      const destination = this.destination
      try {
        const { data } = await this.$axios.$patch(productsEndpoint, {
          sourceCategoryId: this.sourceCategoryId,
          destinationCategoryId: destination.id,
          productIds: [...this.selectedProductIds],
        }, requestConfig())
        this.$store.dispatch('notifications/success',
          `${data.moved} ${data.moved > 1 ? 'produits déplacés' : 'produit déplacé'} vers « ${destination.name} ».`
        )
        this.resetSelection()
        await this.loadProducts()
      } catch (error) {
        if (error.response?.status === 409) {
          this.resetSelection()
          await Promise.all([
            this.$store.dispatch('categories/getAllCategories'),
            this.loadProducts(),
          ])
        }
        this.moveError = error.response?.data?.message || 'Impossible de déplacer les produits. Réessayez.'
        if (!this.dataCategories.some(category => category.id === this.sourceCategoryId)) {
          this.$store.dispatch('notifications/error', this.moveError)
        }
      } finally {
        this.movingProducts = false
      }
    },
    searchData() {
      this.$store.dispatch('categories/getAllCategories')
    },
    categoryImageSrc(image) {
      return `${this.staticurl}/api/v1/imgcategories/${image}`
    },
    async moveCategory(index, direction) {
      const targetIndex = index + direction
      if (targetIndex < 0 || targetIndex >= this.dataCategories.length) return

      const ordered = [...this.dataCategories]
      const [moved] = ordered.splice(index, 1)
      ordered.splice(targetIndex, 0, moved)
      this.orderLoading = true
      await this.$store.dispatch(
        'categories/reorderCategories',
        ordered.map((category) => category.id)
      )
      this.orderLoading = false
    },
  },
}
</script>
<style scoped>
.category-actions,
.selection-actions,
.move-actions,
.category-list-main {
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: var(--se-space-3, 12px);
}

.category-actions {
  gap: 4px;
}

.category-details {
  flex: 1 1 140px;
  overflow-wrap: anywhere;
}

.selection-actions {
  justify-content: space-between;
  padding: 12px 4px;
}

.product-list {
  border-top: 1px solid var(--se-color-border-soft);
  max-height: min(36vh, 360px);
  overflow-y: auto;
  overscroll-behavior: contain;
}

.product-list ::v-deep .v-label {
  justify-content: space-between;
  overflow-wrap: anywhere;
}

.move-actions .v-autocomplete {
  flex: 1 1 240px;
  min-width: 0;
}

@media (max-width: 720px) {
  .category-actions {
    flex-basis: 100%;
    justify-content: space-between;
  }

  .move-actions > * {
    width: 100%;
  }
}

@media (max-width: 440px) {
  .category-actions .v-btn:not(.v-btn--icon) {
    padding: 0 6px;
  }

  .category-actions .v-icon--right {
    display: none;
  }
}

.category-list-avatar {
  background: #eef2f7;
  flex: 0 0 auto;
}
</style>
