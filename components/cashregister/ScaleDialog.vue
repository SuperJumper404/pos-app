<template>
  <v-dialog :value="true" max-width="430" aria-labelledby="scale-title" @input="!$event && $emit('close')">
    <v-card class="se-modal">
      <v-card-title id="scale-title" class="se-modal-title">
        <v-icon color="primary" class="mr-2">mdi-scale</v-icon>
        {{ product ? 'Pesée' : 'Test de la balance' }}
      </v-card-title>
      <v-card-text>
        <div v-if="product" class="d-flex align-center justify-space-between mb-4">
          <strong class="text-body-1 font-weight-bold">{{ product.name }}</strong>
          <span class="text-no-wrap ml-2">{{ formatCurrency(product.price) }}/kg</span>
        </div>
        <div class="scale-display text-center pa-5">
          <div class="text-h3 font-weight-bold" :class="{ 'scale-previous': measurement.moving || (measurement.pending && !measurement.automatic) }">
            {{ measurement.weightGrams == null ? '—' : measurement.weightGrams }} <span class="text-h5">g</span>
          </div>
          <div role="status" class="mt-2 scale-status" :class="{ 'success--text text--darken-2': ready }">
            <v-icon v-if="ready" small color="success">mdi-check-circle</v-icon>
            {{ measurement.message }}
          </div>
        </div>
        <div v-if="measurement.testUrl" class="mt-4">
          <a :href="measurement.testUrl" target="_blank" rel="noopener noreferrer">Tester l’accès au PC SmartPrint</a>
          <p class="mt-2 mb-0">Si le test ne répond pas, vérifiez l’adresse IP, le service Windows et le pare-feu de la caisse.</p>
          <p class="mt-2 mb-0">Si le test indique « ok », vérifiez que la balance est activée dans SmartPrint et que le navigateur autorise le réseau local.</p>
        </div>
        <div v-if="product" class="d-flex justify-space-between align-center mt-4">
          <span>Total</span>
          <strong class="text-h5">{{ amount ? formatCurrency(amount) : '—' }}</strong>
        </div>
        <p v-if="product && ready && !amount" class="error--text">Montant inférieur à un centime.</p>
      </v-card-text>
      <v-card-actions class="pa-4 pt-0">
        <v-btn text class="text-none" type="button" @click="$emit('close')">{{ product ? 'Annuler' : 'Fermer' }}</v-btn>
        <v-spacer />
        <v-btn v-if="canReweigh" :disabled="measurement.pending && !measurement.automatic" text color="primary" class="text-none mr-1" type="button" @click="reweigh">{{ measurement.testUrl ? 'Réessayer' : 'Repeser' }}</v-btn>
        <v-btn v-if="product" color="primary" depressed class="text-none" type="button"
          :disabled="!ready || !amount" :loading="!!confirming" @click="confirm">Ajouter au panier</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script>
import price from '@/helpers/price'
import { scalePairing, watchScale } from '@/helpers/scaleConnection'
import { weighedAmount } from '@/helpers/weightedProduct'

export default {
  mixins: [price],
  props: {
    product: { type: Object, default: null },
    shopId: { type: [String, Number], required: true },
  },
  data: () => ({ measurement: { message: 'Recherche de la balance…' }, canReweigh: false, confirming: null }),
  computed: {
    ready() { return this.measurement.stable === true && this.measurement.weightGrams > 0 },
    amount() { return this.product ? weighedAmount(this.product.price, this.measurement.weightGrams) : 0 },
  },
  async mounted() {
    try {
      const pairing = await scalePairing(this.shopId)
      if (this._isDestroyed) return
      if (!pairing) {
        this.measurement = { message: 'Sur ce poste, ouvrez Réglages puis Balance RS232 pour associer SmartPrint.' }
        return
      }
      const options = { ...pairing, shopId: this.shopId, follow: true }
      this.connection = watchScale(options, this.onMeasurement)
      this.canReweigh = true
    } catch {
      this.measurement = { message: 'Impossible de charger la balance. Vérifiez le stockage local du navigateur.' }
    }
  },
  beforeDestroy() {
    this.connection?.close()
  },
  methods: {
    onMeasurement(value) {
      if (value.moving) {
        this.confirming = null
        this.measurement = { ...value, weightGrams: this.measurement.weightGrams }
        return
      }
      if (value.automatic && this.measurement.moving) return
      if (value.automatic && this.measurement.tracking) {
        this.measurement = { ...this.measurement, pending: true, automatic: true }
        return
      }
      const requested = this.confirming
      this.confirming = null
      this.measurement = value
      if (requested && requested === value.weightGrams && value.stable) this.confirm()
    },
    reweigh() {
      this.connection?.reweigh()
    },
    confirm() {
      if (this.measurement.automatic) {
        this.confirming = this.measurement.weightGrams
        return
      }
      const grams = this.connection?.grams()
      if (!grams || grams !== this.measurement.weightGrams || !this.amount) return
      this.connection.close(true)
      this.$emit('confirm', grams)
    },
  },
}
</script>

<style scoped>
.v-card__actions {
  flex-wrap: wrap;
  row-gap: 8px;
}
.scale-display {
  background: var(--se-color-primary-soft, #e8f2ff);
  border-radius: 12px;
  color: #173c63;
  font-variant-numeric: tabular-nums;
}
.scale-status { min-height: 3em; }
.scale-previous { opacity: 0.55; }
</style>
