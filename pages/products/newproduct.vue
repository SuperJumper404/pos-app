<template>
  <v-container>
    <v-alert v-if="errMsg" dense text type="error">
      {{ configurationError || message }}
    </v-alert>
    <v-row class="mt-5">
      <v-col md="4" sm="5" cols="12">
        <v-card outlined class="product-image-panel pa-4">
          <div class="product-image-panel__actions mb-4">
            <v-btn
              outlined
              color="primary"
              class="text-none"
              @click="openImageLibrary"
            >
              <v-icon left>mdi-image-search-outline</v-icon>
              Bibliotheque
            </v-btn>
          </div>
          <ImageCropper ref="productImageCropper" v-model="productImg" />
        </v-card>
      </v-col>
      <v-col>
        <v-form v-model="isValue" @submit.prevent="submitProduct">
          <v-text-field
            v-model="formproduct.name"
            label="Nom du produit"
            type="text"
            :rules="[(v) => !!v || 'Le nom du produit est requis']"
            placeholder="Saisir le nom du produit"
            required
          ></v-text-field>
          <v-text-field
            v-model="formproduct.description"
            label="Description"
            type="text"
            :rules="[(v) => !!v || 'Description du produit requise']"
            placeholder="Saisir la description du produit"
            required
          ></v-text-field>
          <ProductPricing
            v-model="formproduct.price"
            :sale-unit.sync="formproduct.sale_unit"
            :has-steps="customizationConfig.length > 0"
          />
          <v-switch
            v-if="!byWeight"
            v-model="formproduct.track_stock"
            label="Suivre le stock"
          />
          <div v-if="tracksStock">
            <v-text-field
              v-model="formproduct.stock"
              label="Stock actuel"
              type="number"
              prepend-icon="mdi-package-variant-closed"
              :rules="[(v) => v !== '' || 'Stock actuel requis']"
              required
            ></v-text-field>
            <v-text-field
              v-model="formproduct.minimum_stock"
              label="Seuil minimum"
              type="number"
              prepend-icon="mdi-alert-outline"
              :rules="[(v) => v !== '' || 'Seuil minimum requis']"
              required
            />
            <v-text-field
              v-model="formproduct.target_stock"
              label="Stock cible"
              type="number"
              prepend-icon="mdi-bullseye-arrow"
              :rules="[(v) => v !== '' || 'Stock cible requis']"
              required
            />
            <v-combobox
              v-model="formproduct.stock_unit"
              :items="['piece', 'paquet', 'bouteille', 'carton', 'bac']"
              label="Unité"
              prepend-icon="mdi-scale"
              :rules="[(v) => !!v || 'Unité requise']"
              required
            />
            <v-select
              v-model="formproduct.stock_zero_behavior"
              :items="[
                { text: 'Bloquer à zéro', value: 'block' },
                { text: 'Autoriser avec alerte', value: 'warn' },
              ]"
              label="À stock zéro"
              prepend-icon="mdi-alert-circle-outline"
              required
            />
          </div>
          <v-radio-group
            v-model="formproduct.vat_rate_dine_in"
            label="TVA sur place"
            row
          >
            <v-radio label="5,5 %" :value="5.5"></v-radio>
            <v-radio label="10 %" :value="10"></v-radio>
            <v-radio label="20 %" :value="20"></v-radio>
          </v-radio-group>
          <v-radio-group
            v-model="formproduct.vat_rate_takeaway"
            label="TVA à emporter"
            row
          >
            <v-radio label="5,5 %" :value="5.5"></v-radio>
            <v-radio label="10 %" :value="10"></v-radio>
            <v-radio label="20 %" :value="20"></v-radio>
          </v-radio-group>
          <v-select
            v-model="formproduct.categoryid"
            label="Catégorie"
            :items="allCategory"
            :rules="[(v) => !!v || 'La catégorie est requise']"
            item-value="id"
            item-text="name"
            required
          ></v-select>

          <v-divider v-if="!byWeight" class="my-6" />
          <ProductStepConfigurator
            v-if="!byWeight"
            v-model="customizationConfig"
            :order-mode.sync="customizationOrderMode"
            :available-steps="availableSteps"
            @validity-change="setConfigurationValidity"
          />

          <v-btn
            :disabled="!isValue || !configurationValid"
            :loading="loadingBtn"
            class="text-none mt-4"
            type="submit"
            color="primary"
          >
            Valider
            <v-icon small right>mdi-check-circle</v-icon>
          </v-btn>

          <v-btn
            class="text-none ml-4 mt-4"
            color="warning"
            @click.stop="$router.push('/products')"
          >
            Annuler
            <v-icon small right>mdi-close-circle</v-icon>
          </v-btn>
        </v-form>
      </v-col>
    </v-row>

    <v-dialog v-model="imageLibraryDialog" max-width="980" scrollable>
      <v-card class="image-library-dialog">
        <v-card-title class="image-library-dialog__header se-modal-title">
          <div class="image-library-dialog__title se-modal-title__text">
            <v-icon color="primary" class="mr-2">
              mdi-image-search-outline
            </v-icon>
            Bibliotheque d'images
          </div>
          <v-btn
            icon
            title="Fermer"
            aria-label="Fermer"
            @click="imageLibraryDialog = false"
          >
            <v-icon>mdi-close</v-icon>
          </v-btn>
        </v-card-title>
        <v-card-text class="image-library-dialog__body">
          <ProductImageLibraryPicker @select="useLibraryImage" />
        </v-card-text>
      </v-card>
    </v-dialog>
  </v-container>
</template>

<script>
import ProductStepConfigurator from '@/components/customizations/ProductStepConfigurator'
import ProductImageLibraryPicker from '@/components/products/ProductImageLibraryPicker'
import ProductPricing from '@/components/products/ProductPricing'
import { serializeProductCustomizationConfig } from '@/helpers/customizations'
import price from '@/helpers/price'

export default {
  components: { ProductImageLibraryPicker, ProductPricing, ProductStepConfigurator },
  mixins: [price],
  middleware: 'auth',
  data: () => ({
    imageLibraryDialog: false,
    productImg: null,
    isValue: false,
    loadingBtn: false,
    errMsg: false,
    configurationValid: true,
    configurationError: '',
    customizationConfig: [],
    customizationOrderMode: 'default',
    formproduct: {
      name: '',
      description: '',
      categoryid: '',
      price: '',
      sale_unit: 'unit',
      stock: '',
      track_stock: true,
      stock_zero_behavior: 'block',
      minimum_stock: 1,
      target_stock: 1,
      stock_unit: 'piece',
      image: '',
      vat_rate: 10,
      vat_rate_dine_in: 10,
      vat_rate_takeaway: 10,
    },
  }),
  computed: {
    byWeight() {
      return this.formproduct.sale_unit === 'kg'
    },
    tracksStock() {
      return !this.byWeight && this.formproduct.track_stock
    },
    allCategory() {
      return this.$store.get('categories/dataCategories')
    },
    availableSteps() {
      return this.$store.get('customizations/dataSteps') || []
    },
    message() {
      return this.$store.get('products/message')
    },
  },
  watch: {
    productImg(newBlob) {
      if (!newBlob) return
      const ext = newBlob.type === 'image/png' ? 'png' : 'jpg'
      const filename = `product_${Date.now()}.${ext}`
      this.formproduct.image = new File([newBlob], filename, {
        type: newBlob.type,
      })
    },
  },
  mounted() {
    this.$store.dispatch('categories/getAllCategories')
    this.$store.dispatch('customizations/getSteps')
  },
  methods: {
    setConfigurationValidity({ valid, errors }) {
      this.configurationValid = valid
      this.configurationError = valid ? '' : errors[0]
    },
    openImageLibrary() {
      this.imageLibraryDialog = true
    },
    useLibraryImage(file) {
      if (!file || !this.$refs.productImageCropper) return
      this.imageLibraryDialog = false
      this.$refs.productImageCropper.loadFile(file)
    },
    async submitProduct() {
      if (!this.configurationValid) return

      let serializedConfig
      try {
        serializedConfig = serializeProductCustomizationConfig(
          this.customizationConfig
        )
      } catch (error) {
        this.configurationValid = false
        this.configurationError = error.message
        this.errMsg = true
        return
      }

      const fd = new FormData()
      fd.append('name', this.formproduct.name)
      fd.append('price', this.roundPrice(this.formproduct.price))
      fd.append('vat_rate', this.formproduct.vat_rate_dine_in)
      fd.append('vat_rate_dine_in', this.formproduct.vat_rate_dine_in)
      fd.append('vat_rate_takeaway', this.formproduct.vat_rate_takeaway)
      fd.append('categoryid', this.formproduct.categoryid)
      fd.append('image', this.formproduct.image)
      fd.append('description', this.formproduct.description)
      fd.append('sale_unit', this.formproduct.sale_unit)
      fd.append('track_stock', this.tracksStock ? 1 : 0)
      if (this.tracksStock) {
        fd.append('stock', this.formproduct.stock)
        fd.append('stock_zero_behavior', this.formproduct.stock_zero_behavior)
        fd.append('minimum_stock', this.formproduct.minimum_stock)
        fd.append('target_stock', this.formproduct.target_stock)
        fd.append('stock_unit', this.formproduct.stock_unit)
      }
      fd.append('customization_config', JSON.stringify(serializedConfig))
      fd.append('customization_order_mode', this.customizationOrderMode)

      this.loadingBtn = true
      const saved = await this.$store.dispatch('products/postProducts', fd)
      this.loadingBtn = false
      this.errMsg = !saved
      if (saved) this.$router.push('/products')
    },
  },
}
</script>

<style scoped>
.product-image-panel__actions {
  display: flex;
  justify-content: flex-end;
}

.image-library-dialog {
  border-radius: 8px;
  overflow: hidden;
}

.image-library-dialog__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  border-bottom: 1px solid #e8edf3;
  padding: 14px 18px;
}

.image-library-dialog__title {
  display: flex;
  align-items: center;
  min-width: 0;
  color: #121826;
  font-size: 1rem;
  font-weight: 600;
  line-height: 1.25;
}

.image-library-dialog__body {
  padding: 18px;
  background: #f7f9fc;
}
</style>
