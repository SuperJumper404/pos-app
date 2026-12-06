<template>
  <div v-if="options.length" class="mt-2 mb-3">
    <v-select
      :value="value"
      :items="options"
      item-text="label"
      item-value="id"
      label="Demander un produit offert"
      outlined
      dense
      clearable
      hide-details
      :disabled="disabled"
      @change="$emit('input', $event || null)"
    />
    <p v-if="selectedOffer" class="mt-2 mb-0 text-body-2 text--secondary">
      {{ selectedOffer.conditions }}
      L’équipe vérifiera vos points et validera la demande sur la commande.
    </p>
  </div>
</template>

<script>
export default {
  props: {
    shopId: { type: Number, required: true },
    availablePoints: { type: Number, default: null },
    value: { type: String, default: null },
    disabled: { type: Boolean, default: false },
  },
  data: () => ({ offers: [], requestSequence: 0 }),
  computed: {
    options() {
      return this.offers
        .filter(offer => this.availablePoints === null || offer.points <= this.availablePoints)
        .map(offer => ({ ...offer, label: `${offer.name} · ${offer.points} ${offer.points === 1 ? 'point' : 'points'}` }))
    },
    selectedOffer() { return this.options.find(offer => offer.id === this.value) },
  },
  watch: {
    shopId: { immediate: true, handler() { this.loadOffers() } },
    options() {
      if (this.value && !this.selectedOffer && !this.disabled) this.$emit('input', null)
    },
  },
  beforeDestroy() { this.requestSequence++ },
  methods: {
    async loadOffers() {
      const current = ++this.requestSequence
      this.offers = []
      if (!Number.isSafeInteger(this.shopId) || this.shopId < 1) return
      try {
        const offers = await this.$store.dispatch('loyalty/loadGiftOffers')
        if (current === this.requestSequence && Array.isArray(offers)) this.offers = offers
      } catch (_) { /* A catalogue failure leaves the normal checkout available. */ }
    },
  },
}
</script>
