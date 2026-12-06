<template>
  <div v-if="rewards.length || selection" class="loyalty-reward-picker">
    <v-select
      :value="rewardId"
      :items="rewards"
      item-text="label"
      item-value="id"
      label="Utiliser une récompense"
      outlined
      dense
      clearable
      hide-details="auto"
      :disabled="disabled || Boolean(selection)"
      :loading="loading"
      @change="preview"
    />
    <v-alert v-if="error" dense text type="warning" class="mt-2 mb-0" role="status">{{ error }}</v-alert>
    <div v-if="quote" class="loyalty-reward-picker__total">
      <span>{{ selection ? 'Offre appliquée' : 'Remise fidélité' }} <strong>−{{ money(quote.discountCents) }}</strong></span>
      <span>Total à payer <strong>{{ money(quote.totalCents) }}</strong></span>
    </div>
    <div v-if="quote" class="loyalty-reward-picker__actions">
      <v-btn v-if="!selection" type="button" color="primary" outlined small class="text-none" :disabled="disabled || loading" @click="confirm">
        Appliquer l’offre · {{ quote.pointsCost }} {{ quote.pointsCost === 1 ? 'point' : 'points' }}
      </v-btn>
      <template v-else>
        <span>{{ quote.pointsCost }} {{ quote.pointsCost === 1 ? 'point débité' : 'points débités' }} au paiement</span>
        <v-btn type="button" text small color="primary" class="text-none" :disabled="disabled" @click="clear">Retirer</v-btn>
      </template>
    </div>
  </div>
</template>

<script>
const { buildCheckoutIntentSignature } = require('@/helpers/counterCheckout')
const euro = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' })
const messages = {
  LOYALTY_REWARD_CONDITIONS: 'Cette offre ne s’applique pas au panier actuel.',
  LOYALTY_NOT_STACKABLE: 'Cette offre ne peut pas être cumulée avec la remise en cours.',
  LOYALTY_INSUFFICIENT_POINTS: 'Le solde de points est insuffisant pour cette offre.',
  LOYALTY_REWARD_UNAVAILABLE: 'Cette offre n’est plus disponible.',
}

export default {
  props: {
    member: { type: Object, default: null },
    quoteContext: { type: Object, required: true },
    disabled: { type: Boolean, default: false },
  },
  data: () => ({ rewardId: null, quote: null, selection: null, error: '', loading: false, sequence: 0 }),
  computed: {
    rewards() {
      return (this.member?.rewards || []).filter(reward => reward.available).map(reward => ({
        ...reward, label: `${reward.name} · ${reward.points} ${reward.points === 1 ? 'point' : 'points'}`,
      }))
    },
    contextKey() {
      const { id, available, program } = this.member || {}
      return JSON.stringify([id, available, program?.version, buildCheckoutIntentSignature(this.quoteContext)])
    },
  },
  watch: {
    contextKey: { sync: true, handler() { this.clear() } },
  },
  beforeDestroy() { this.sequence++ },
  methods: {
    money(cents) { return euro.format(cents / 100) },
    clear() {
      this.sequence++
      const hadReward = Boolean(this.quote || this.selection)
      this.rewardId = null
      this.quote = null
      this.selection = null
      this.error = ''
      this.loading = false
      if (hadReward) this.$emit('change', null)
    },
    async preview(id) {
      this.clear()
      if (!id || this.disabled || !this.rewards.some(reward => reward.id === id)) return
      this.rewardId = id
      this.loading = true
      const sequence = this.sequence
      try {
        const quote = await this.$store.dispatch('cart/previewLoyaltyReward', {
          ...this.quoteContext, loyaltyRewardId: id,
        })
        if (sequence !== this.sequence || this._isDestroyed) return
        if (quote?.rewardId !== id || ![quote.grossCents, quote.discountCents, quote.totalCents, quote.pointsCost, quote.programVersion]
          .every(Number.isSafeInteger) || quote.discountCents <= 0 || quote.pointsCost <= 0
          || quote.totalCents < 0 || quote.grossCents - quote.discountCents !== quote.totalCents) {
          this.error = 'Impossible de vérifier cette offre. Choisissez-la de nouveau.'
          return
        }
        this.quote = quote
      } catch (error) {
        if (sequence === this.sequence && !this._isDestroyed) {
          this.error = messages[error.code] || 'Impossible de vérifier cette offre. Réessayez.'
        }
      } finally {
        if (sequence === this.sequence) this.loading = false
      }
    },
    confirm() {
      if (!this.quote || this.disabled || this.loading) return
      this.selection = this.quote
      this.$emit('change', this.selection)
    },
  },
}
</script>

<style scoped>
.loyalty-reward-picker__total,
.loyalty-reward-picker__actions {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--se-space-2);
  margin-top: var(--se-space-2);
  font-size: var(--se-font-small);
}
</style>
