<template>
  <v-dialog :value="value" max-width="680" scrollable :persistent="locked" @input="$emit('input', $event)">
    <v-card class="delivery-order-dialog se-modal">
      <v-card-title class="delivery-order-title se-modal-title">
        <h2><v-icon color="primary" aria-hidden="true">mdi-bike-fast</v-icon> Préparer la livraison</h2>
        <v-btn icon :disabled="locked" aria-label="Fermer la livraison" title="Fermer la livraison" @click="$emit('input', false)"><v-icon>mdi-close</v-icon></v-btn>
      </v-card-title>
      <v-card-text class="delivery-order-body">
        <section class="delivery-order-section" aria-labelledby="delivery-contact-title">
          <h3 id="delivery-contact-title">Client</h3>
          <div class="delivery-order-contact">
            <v-text-field :value="phone" label="Téléphone du client" type="tel" inputmode="tel" autocomplete="tel" outlined dense hide-details :disabled="locked" required prepend-inner-icon="mdi-phone-outline" @input="$emit('update:phone', $event)" />
            <v-text-field :value="customer" label="Nom du client" autocomplete="name" outlined dense hide-details :disabled="locked" required prepend-inner-icon="mdi-account-outline" @input="$emit('update:customer', $event)" />
          </div>
          <p v-if="phoneLookupMessage || phoneProfile" class="delivery-contact-status" :class="{ 'delivery-contact-status--matched': !phoneLookupMessage }" role="status">
            <v-icon v-if="!phoneLookupMessage" small aria-hidden="true">mdi-account-check-outline</v-icon>
            {{ phoneLookupMessage || 'Fiche client associée' }}
          </p>
        </section>
        <section class="delivery-order-section" aria-labelledby="delivery-destination-title">
          <h3 id="delivery-destination-title">Adresse de livraison</h3>
          <DeliveryCheckout ref="checkout" :shop-id="shopId" :cart="cart" :discount="discount" value="delivery" hide-mode cashier order-dialog
            :customer-draft="{ name: customer, contactPhone: phone }" :phone-profile="phoneProfile" :locked="locked"
            @customer="selectCustomer" @address="$emit('address', $event)" @quote="onQuote" @ready="onReady" />
          <v-textarea v-if="showRemark" :value="remark" label="Note de commande (facultative)" class="mt-2" outlined dense hide-details rows="2" auto-grow :disabled="locked" @input="$emit('update:remark', $event)" />
          <v-btn v-else text class="delivery-order-note text-none" :disabled="locked" @click="showRemark = true"><v-icon small left>mdi-note-plus-outline</v-icon>Ajouter une note de commande</v-btn>
        </section>
      </v-card-text>
      <v-card-actions class="delivery-order-actions se-modal-actions">
        <div class="delivery-order-total" role="status">
          <span>Total TTC</span>
          <strong v-if="quote">{{ money(quote.grandTotalCents) }}</strong>
          <span v-if="quote">Livraison {{ money(quote.deliveryFeeCents) }}</span>
          <span v-else>Calculé après vérification de l’adresse</span>
          <span v-if="quote && !hasContact">Renseignez le téléphone et le nom du client.</span>
        </div>
        <v-btn color="primary" class="text-none" :disabled="!canConfirm" @click="confirm"><v-icon small left>mdi-check</v-icon>Valider la livraison</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script>
import DeliveryCheckout from '@/components/delivery/DeliveryCheckout.vue'

export default {
  components: { DeliveryCheckout },
  props: {
    value: { type: Boolean, default: false },
    shopId: { type: Number, required: true },
    customer: { type: String, default: '' },
    phone: { type: String, default: '' },
    phoneProfile: { type: Object, default: null },
    phoneLookupMessage: { type: String, default: '' },
    remark: { type: String, default: '' },
    cart: { type: Array, default: () => [] },
    discount: { type: Object, required: true },
    locked: { type: Boolean, default: false },
  },
  data() { return { quoteReady: false, quote: null, showRemark: Boolean(this.remark) } },
  computed: {
    ready() { return this.quoteReady && Boolean(this.$refs.checkout && this.$refs.checkout.ready) },
    hasContact() { return Boolean(this.customer.trim() && this.phone.trim()) },
    canConfirm() {
      return Boolean(!this.locked && this.quote && this.hasContact && this.$refs.checkout?.canConfirmQuote)
    },
  },
  watch: { value(open) { if (open && this.remark) this.showRemark = true } },
  methods: {
    money(cents) { return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(cents / 100) },
    selectCustomer(profile) {
      if (this.locked || !profile) return
      this.$emit('update:customer', profile.name)
      this.$emit('update:phone', profile.contactPhone || '')
    },
    onQuote(quote) {
      this.quote = quote
      this.$emit('quote', quote)
    },
    onReady(value) { this.quoteReady = value; this.$emit('ready', value) },
    confirm() {
      if (!this.canConfirm) return
      this.$refs.checkout.confirmQuote()
      if (this.ready) this.$emit('confirm')
    },
    acceptServerQuote(quote) { this.$refs.checkout?.acceptServerQuote(quote) },
    refreshQuote() { this.$refs.checkout?.refreshQuote() },
    retryAvailability() { return this.$refs.checkout?.openShop() },
  },
}
</script>

<style scoped>
.delivery-order-title { display: flex; flex-wrap: nowrap; justify-content: space-between; gap: 8px; }
.delivery-order-title h2 { display: flex; align-items: center; gap: 8px; }
.delivery-order-dialog > .delivery-order-body { padding-top: 12px; color: var(--se-color-text-body); }
.delivery-order-section + .delivery-order-section { margin-top: 16px; padding-top: 16px; border-top: 1px solid var(--se-color-border-soft); }
.delivery-order-section h3 { margin-bottom: 8px; font-size: 1rem; font-weight: 600; color: var(--se-color-text); }
.delivery-order-contact { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.delivery-contact-status { margin: 6px 0 0; font-size: 0.875rem; color: var(--se-color-text-muted); }
.delivery-contact-status--matched, .delivery-contact-status--matched .v-icon { color: var(--se-color-success-ink); }
.delivery-order-section .v-btn.delivery-order-note { padding-inline: 0; }
.delivery-order-actions { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 24px; background: var(--se-color-surface-muted); }
.delivery-order-actions .v-btn { min-height: 44px; letter-spacing: 0; }
.delivery-order-total { display: flex; align-items: baseline; flex-wrap: wrap; gap: 0 8px; font-size: 0.875rem; color: var(--se-color-text-muted); }
.delivery-order-total strong { font-size: 1.25rem; line-height: 1.25; color: var(--se-color-text); font-variant-numeric: tabular-nums; }
.delivery-order-total span:not(:first-child) { flex-basis: 100%; }
@media (max-width: 599px) {
  .delivery-order-contact { grid-template-columns: minmax(0, 1fr); }
  .delivery-order-actions { align-items: stretch; flex-direction: column; padding: 12px 16px; gap: 8px; }
}
</style>
