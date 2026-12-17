<template>
  <v-container>
    <v-alert v-if="stsMsg" dense text type="error">
      {{ configurationError || message }}
    </v-alert>

    <Loading v-if="loadPage" />
    <v-row v-else class="mt-5">
      <v-col md="4" sm="5" cols="12">
        <v-card outlined>
          <ImageCropper
            v-model="productImg"
            :preview-url-prop="productImageUrl"
          />
        </v-card>
      </v-col>
      <v-col md="8" sm="7" cols="12">
        <v-form v-model="isValue" @submit.prevent="submitEditProduct">
          <v-text-field
            v-model="formeditproduct.name"
            label="Nom du produit"
            type="text"
            :rules="[(v) => !!v || 'Nom du produit requis']"
            placeholder="Saisir le nom du produit"
            required
            autofocus
          />
          <v-text-field
            v-model="formeditproduct.description"
            label="Description"
            type="text"
            :rules="[(v) => !!v || 'Description du produit requise']"
            placeholder="Saisir la description du produit"
            required
          />
          <ProductPricing
            v-model="formeditproduct.price"
            :sale-unit.sync="formeditproduct.sale_unit"
            :has-steps="customizationConfig.length > 0"
            :weight-restriction="weightRestriction"
          />
          <v-switch
            v-if="!byWeight"
            v-model="formeditproduct.track_stock"
            label="Suivre le stock"
          />
          <div v-if="tracksStock">
            <v-text-field
              v-model="formeditproduct.stock"
              label="Stock actuel"
              type="number"
              prepend-icon="mdi-package-variant-closed"
              :rules="[(v) => v !== '' || 'Stock actuel requis']"
              required
            />
            <v-text-field
              v-model="formeditproduct.minimum_stock"
              label="Seuil minimum"
              type="number"
              prepend-icon="mdi-alert-outline"
              :rules="[(v) => v !== '' || 'Seuil minimum requis']"
              required
            />
            <v-text-field
              v-model="formeditproduct.target_stock"
              label="Stock cible"
              type="number"
              prepend-icon="mdi-bullseye-arrow"
              :rules="[(v) => v !== '' || 'Stock cible requis']"
              required
            />
            <v-combobox
              v-model="formeditproduct.stock_unit"
              :items="['piece', 'paquet', 'bouteille', 'carton', 'bac']"
              label="Unité"
              prepend-icon="mdi-scale"
              :rules="[(v) => !!v || 'Unité requise']"
              required
            />
            <v-select
              v-model="formeditproduct.stock_zero_behavior"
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
            v-model="formeditproduct.vat_rate_dine_in"
            label="TVA sur place"
            row
          >
            <v-radio label="5,5 %" :value="5.5"></v-radio>
            <v-radio label="10 %" :value="10"></v-radio>
            <v-radio label="20 %" :value="20"></v-radio>
          </v-radio-group>
          <v-radio-group
            v-model="formeditproduct.vat_rate_takeaway"
            label="TVA à emporter"
            row
          >
            <v-radio label="5,5 %" :value="5.5"></v-radio>
            <v-radio label="10 %" :value="10"></v-radio>
            <v-radio label="20 %" :value="20"></v-radio>
          </v-radio-group>
          <v-select
            v-model="formeditproduct.categoryid"
            :items="allCategory"
            :rules="[(v) => !!v || 'Catégorie requise']"
            item-value="id"
            class="d-inline-flex"
            item-text="name"
            label="Catégorie"
            required
          ></v-select>

          <v-divider v-if="!byWeight" class="my-6" />
          <ProductStepConfigurator
            v-if="!byWeight"
            v-model="customizationConfig"
            :order-mode.sync="customizationOrderMode"
            :available-steps="availableSteps"
            :product-id="id"
            collapsible
            @validity-change="setConfigurationValidity"
          />

          <v-btn
            color="warning"
            class="text-none mt-4"
            @click.stop="$router.push('/products')"
          >
            Annuler
            <v-icon small right>mdi-close-circle</v-icon>
          </v-btn>
          <v-btn
            :disabled="!isValue || !canSaveCustomization"
            :loading="loadingBtn"
            class="ml-4 text-none mt-4"
            type="submit"
            color="primary"
          >
            Valider
            <v-icon small right>mdi-check-circle</v-icon>
          </v-btn>
        </v-form>
      </v-col>
    </v-row>
  </v-container>
</template>

<script>
import Loading from '@/components/loading'
import ProductStepConfigurator from '@/components/customizations/ProductStepConfigurator'
import ProductPricing from '@/components/products/ProductPricing'
import { serializeProductCustomizationConfig } from '@/helpers/customizations'
import price from '@/helpers/price'

const PARTIAL_SAVE_MESSAGE =
  'Le produit a été enregistré, mais sa configuration n’a pas pu être mise à jour.'

const buildCustomizationUpdate = (
  config,
  initial,
  mode = 'custom',
  initialMode = 'custom'
) => {
  const originalSteps = new Map(
    (initial || []).map((step) => [step.step_id, step])
  )
  const addedSteps = config.filter((step) => !originalSteps.has(step.step_id))
  const existingStepsUnchanged =
    initial &&
    config.length - addedSteps.length === initial.length &&
    config.every((step) => {
      const previous = originalSteps.get(step.step_id)
      return (
        !previous ||
        JSON.stringify({ ...step, position: previous.position }) ===
          JSON.stringify(previous)
      )
    })
  const customOrderChanged =
    mode === 'custom' &&
    existingStepsUnchanged &&
    [...initial, ...addedSteps].some(
      (step, index) => step.step_id !== config[index].step_id
    )
  const order =
    mode !== initialMode || customOrderChanged
      ? { mode, step_ids: config.map((step) => step.step_id) }
      : null

  if (existingStepsUnchanged) {
    const append = addedSteps.length ? { steps: addedSteps, append: true } : null
    return order ? { ...append, order } : append
  }

  const steps = config.map((step) => {
    const previous = originalSteps.get(step.step_id)
    const keepChoiceOrder =
      previous &&
      previous.choices.length === step.choices.length &&
      previous.choices.every(
        (choice, index) =>
          choice.step_choice_id === step.choices[index].step_choice_id
      )
    const previousPrices = new Map(
      (previous?.choices || []).map((choice) => [
        choice.step_choice_id,
        choice.extra_price,
      ])
    )
    return {
      ...step,
      ...(keepChoiceOrder ? { keep_choice_order: true } : {}),
      ...(previous && {
        ...(previous.minimum_choices === step.minimum_choices
          ? { keep_minimum_choices: true }
          : { expected_minimum_choices: previous.minimum_choices }),
        ...(previous.maximum_choices === step.maximum_choices
          ? { keep_maximum_choices: true }
          : { expected_maximum_choices: previous.maximum_choices }),
      }),
      choices: step.choices.map((choice) =>
        previousPrices.get(choice.step_choice_id) === choice.extra_price
          ? { ...choice, keep_extra_price: true }
          : choice
      ),
    }
  })
  return order ? { steps, order } : steps
}

const customizationUpdateFor = (product) => buildCustomizationUpdate(
  serializeProductCustomizationConfig(product.customizationConfig),
  product.initialCustomizationConfig,
  product.customizationOrderMode,
  product.initialCustomizationOrderMode
)

const isOrderOnlyUpdate = (update) => Boolean(update?.order && update.steps === undefined)

export default {
  components: {
    Loading,
    ProductPricing,
    ProductStepConfigurator,
  },
  mixins: [price],
  middleware: 'auth',
  data() {
    return {
      id: this.$route.params.id,
      isValue: false,
      productImg: null,
      loadingBtn: false,
      loadPage: false,
      stsMsg: false,
      configurationValid: true,
      configurationError: '',
      customizationConfig: [],
      initialCustomizationConfig: null,
      customizationOrderMode: 'custom',
      initialCustomizationOrderMode: 'custom',
      formeditproduct: {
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
    }
  },
  computed: {
    byWeight() {
      return this.formeditproduct.sale_unit === 'kg'
    },
    weightRestriction() {
      if (this.detailProduct[0]?.customization_steps?.length) {
        return 'Pour vendre au poids, retirez les étapes de personnalisation et enregistrez le produit avant de changer son unité.'
      }
      const linkedStep = this.availableSteps.find((step) =>
        (step.choices || []).some(
          (choice) => Number(choice.linked_product_id) === Number(this.id)
        )
      )
      return linkedStep
        ? `Pour vendre au poids, retirez ce produit des choix de l’étape « ${linkedStep.name} ».`
        : ''
    },
    tracksStock() {
      return !this.byWeight && this.formeditproduct.track_stock
    },
    staticURL() {
      return this.$store.get('staticURL').replace(/\/+$/, '')
    },
    productImageUrl() {
      if (!this.formeditproduct.image) return null
      return `${this.staticURL}/api/v1/imgproducts/${this.formeditproduct.image}`
    },
    allCategory() {
      return this.$store.get('categories/dataCategories')
    },
    availableSteps() {
      return this.$store.get('customizations/dataSteps') || []
    },
    canSaveCustomization() {
      if (this.configurationValid) return true
      try {
        return isOrderOnlyUpdate(customizationUpdateFor(this))
      } catch {
        return false
      }
    },
    detailProduct() {
      return this.$store.get('products/detailProduct')
    },
    message() {
      return this.$store.get('products/message')
    },
  },
  async mounted() {
    this.loadPage = true
    await Promise.all([
      this.$store.dispatch('categories/getAllCategories'),
      this.$store.dispatch('customizations/getSteps'),
      this.$store.dispatch('products/getDetailProduct', this.id),
    ])

    const product = this.detailProduct[0]
    if (product) {
      this.formeditproduct = {
        name: product.name,
        categoryid: product.categoryid,
        price: product.price,
        sale_unit: product.sale_unit || 'unit',
        stock: product.stock,
        track_stock: Number(product.track_stock) !== 0,
        stock_zero_behavior: product.stock_zero_behavior || 'block',
        minimum_stock: product.minimum_stock ?? 1,
        target_stock: product.target_stock ?? product.stock ?? 1,
        stock_unit: product.stock_unit ?? 'piece',
        description: product.description,
        image: product.image,
        vat_rate: Number(product.vat_rate || 10),
        vat_rate_dine_in: Number(
          product.vat_rate_dine_in || product.vat_rate || 10
        ),
        vat_rate_takeaway: Number(
          product.vat_rate_takeaway ||
            product.vat_rate_dine_in ||
            product.vat_rate ||
            10
        ),
      }
      this.customizationOrderMode =
        product.customization_order_mode === 'default' ? 'default' : 'custom'
      this.initialCustomizationOrderMode = this.customizationOrderMode
      this.customizationConfig = (product.customization_steps || []).map(
        (step, stepIndex) => ({
          step_id: step.step_id,
          name: step.name,
          position: stepIndex,
          minimum_choices: step.minimum_choices,
          maximum_choices: step.maximum_choices,
          active: step.active,
          choices: (step.choices || []).map((choice, choiceIndex) => ({
            step_choice_id: choice.step_choice_id,
            name: choice.name || choice.choice_name,
            choice_type: choice.choice_type,
            position: choiceIndex,
            extra_price: choice.extra_price,
            active: choice.active,
          })),
        })
      )
      try {
        this.initialCustomizationConfig = serializeProductCustomizationConfig(
          this.customizationConfig
        )
      } catch {
        this.initialCustomizationConfig = null
      }
    } else {
      this.stsMsg = true
    }
    this.loadPage = false
  },
  methods: {
    setConfigurationValidity({ valid, errors }) {
      this.configurationValid = valid
      this.configurationError = valid ? '' : errors[0]
    },
    buildProductPayload() {
      const data = {
        name: this.formeditproduct.name,
        description: this.formeditproduct.description,
        sale_unit: this.formeditproduct.sale_unit,
        track_stock: this.tracksStock ? 1 : 0,
        price: this.roundPrice(this.formeditproduct.price),
        vat_rate: this.formeditproduct.vat_rate_dine_in,
        vat_rate_dine_in: this.formeditproduct.vat_rate_dine_in,
        vat_rate_takeaway: this.formeditproduct.vat_rate_takeaway,
        categoryid: this.formeditproduct.categoryid,
      }
      if (this.tracksStock) {
        Object.assign(data, {
          stock: this.formeditproduct.stock,
          stock_zero_behavior: this.formeditproduct.stock_zero_behavior,
          minimum_stock: this.formeditproduct.minimum_stock,
          target_stock: this.formeditproduct.target_stock,
          stock_unit: this.formeditproduct.stock_unit,
        })
      }
      if (!this.productImg) return data

      const ext = this.productImg.type === 'image/png' ? 'png' : 'jpg'
      const image = new File(
        [this.productImg],
        `product_${Date.now()}.${ext}`,
        { type: this.productImg.type }
      )
      const formData = new FormData()
      Object.entries(data).forEach(([key, value]) =>
        formData.append(key, value)
      )
      formData.append('image', image)
      return formData
    },
    async submitEditProduct() {
      let configUpdate
      try {
        configUpdate = this.byWeight ? null : customizationUpdateFor(this)
      } catch (error) {
        this.configurationValid = false
        this.configurationError = error.message
        this.stsMsg = true
        return
      }
      if (!this.configurationValid && !isOrderOnlyUpdate(configUpdate)) return

      this.loadingBtn = true
      this.stsMsg = false
      const productSaved = await this.$store.dispatch(
        'products/updateProduct',
        {
          id: this.id,
          data: this.buildProductPayload(),
          refresh: !configUpdate,
          notify: !configUpdate,
        }
      )

      if (!productSaved) {
        this.loadingBtn = false
        this.stsMsg = true
        return
      }

      let configurationSaved = true
      if (configUpdate) {
        configurationSaved = await this.$store.dispatch(
          'products/updateProductCustomizationConfig',
          { id: this.id, data: configUpdate }
        )
      }
      this.loadingBtn = false
      if (!configurationSaved) {
        const reason = this.$store.get?.('products/message')
        this.configurationError = reason
          ? `${PARTIAL_SAVE_MESSAGE} ${reason}`
          : PARTIAL_SAVE_MESSAGE
        this.stsMsg = true
        this.$store.dispatch('products/set/message', this.configurationError)
        this.$store.dispatch('notifications/error', this.configurationError)
        return
      }

      this.stsMsg = false
      this.$router.push('/products')
    },
  },
}
</script>
