<template>
  <v-dialog :value="value" max-width="760" :fullscreen="mobile" scrollable
            aria-labelledby="delivery-details-title" aria-modal="true" @input="$emit('input', $event)">
    <v-card v-if="value" class="se-modal delivery-details">
      <v-card-title class="se-modal-title delivery-details__header">
        <div class="delivery-details__title">
          <h2 id="delivery-details-title">Commande <template v-if="delivery">{{ delivery.orderReference }}</template></h2>
          <DeliveryStatus v-if="delivery" :value="delivery.deliveryStatus" :courier="courier && Number(delivery.preparationStatus) === 3" />
        </div>
        <v-btn icon aria-label="Fermer le détail" @click="$emit('input', false)"><v-icon>mdi-close</v-icon></v-btn>
      </v-card-title>
      <v-card-text class="delivery-details__body">
        <v-skeleton-loader v-if="loading" type="list-item-three-line, list-item-two-line" aria-label="Chargement du détail" />
        <v-alert v-else-if="error || !delivery" dense text type="error" role="alert">
          {{ error || 'Cette commande n’est plus accessible.' }}
        </v-alert>
        <template v-else>
          <dl class="delivery-details__summary">
            <div><dt>Préparation</dt><dd><OrderPreparationStatus :value="delivery.preparationStatus" show-unknown /></dd></div>
            <div><dt>Paiement</dt><dd><OrderPaymentStatus :delivery="delivery" /></dd></div>
            <div v-if="!courier && courierName"><dt>Livreur</dt><dd>{{ courierName }}</dd></div>
          </dl>
          <section v-if="address || contact" class="delivery-details__section" aria-label="Destination">
            <h3><v-icon small aria-hidden="true">mdi-map-marker-outline</v-icon>Destination</h3>
            <address class="delivery-details__address">
              <strong v-if="street">{{ street }}</strong>
              <span v-else>Adresse indisponible</span>
              <img v-if="street && address && address.provider === 'google_places'" src="/google-maps-attribution.png" alt="Google Maps" height="18">
              <span v-if="contact && contact.name">{{ contact.name }}</span>
              <a v-if="phoneUrl" :href="phoneUrl"><v-icon small aria-hidden="true">mdi-phone-outline</v-icon>{{ contact.phone }}</a>
              <span v-else-if="contact && contact.phone">{{ contact.phone }}</span>
            </address>
            <dl v-if="accessFields.length" class="delivery-details__access">
              <div v-for="field in accessFields" :key="field.key"><dt>{{ field.label }}</dt><dd>{{ address[field.key] }}</dd></div>
            </dl>
            <p v-if="address && address.instructions" class="delivery-details__instructions"><strong>Consignes de livraison</strong>{{ address.instructions }}</p>
          </section>
          <section class="delivery-details__section" aria-label="Articles commandés">
            <h3><v-icon small aria-hidden="true">mdi-clipboard-list-outline</v-icon>Articles commandés</h3>
            <ul v-if="items.length" class="delivery-details__items">
              <li v-for="(item, index) in items" :key="index">
                <span class="delivery-details__quantity">{{ item.quantity }} ×</span>
                <div>
                  <strong>{{ item.name || 'Article' }}</strong>
                  <ul v-if="item.customizations && item.customizations.length" class="delivery-details__options">
                    <li v-for="(option, optionIndex) in item.customizations" :key="optionIndex">{{ option.step }} · {{ option.choice }}</li>
                  </ul>
                </div>
              </li>
            </ul>
            <p v-else class="delivery-details__hint">Articles indisponibles pour cette commande.</p>
          </section>
          <dl v-if="delivery.financials" class="delivery-details__totals">
            <div><dt>Total de la commande</dt><dd>{{ total }}</dd></div>
            <div v-if="delivery.remainingDueCents > 0"><dt>À encaisser</dt><dd>{{ due }}</dd></div>
          </dl>
        </template>
      </v-card-text>
      <v-card-actions class="se-modal-actions">
        <v-spacer />
        <v-btn outlined class="se-modal-action se-modal-action--secondary text-none" @click="$emit('input', false)">Fermer</v-btn>
        <v-btn v-if="orderLink && delivery && !loading && !error" color="primary" depressed class="se-modal-action text-none" :to="orderLink.path" @click="$emit('input', false)">
          {{ orderLink.label }}<v-icon right small>mdi-arrow-right</v-icon>
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script>
import DeliveryStatus from '@/components/delivery/DeliveryStatus.vue'
import OrderPaymentStatus from '@/components/orders/OrderPaymentStatus.vue'
import OrderPreparationStatus from '@/components/orders/OrderPreparationStatus.vue'
const { deliveryAddressLabel, deliveryPhoneLink, deliveryMoney } = require('@/helpers/deliveryPresentation')
const accessFields = [
  { key: 'complement', label: 'Complément' }, { key: 'apartment', label: 'Appartement' },
  { key: 'building', label: 'Bâtiment' }, { key: 'floor', label: 'Étage' }, { key: 'intercom', label: 'Interphone' },
]

export default {
  components: { DeliveryStatus, OrderPaymentStatus, OrderPreparationStatus },
  props: {
    value: Boolean, delivery: { type: Object, default: null }, loading: Boolean, courier: Boolean,
    error: { type: String, default: '' }, courierName: { type: String, default: '' }, orderLink: { type: Object, default: null },
  },
  computed: {
    mobile() { return Boolean(this.$vuetify?.breakpoint.xsOnly) },
    address() { return this.delivery?.addressSnapshot || null },
    contact() { return this.delivery?.contactSnapshot || null },
    street() { return deliveryAddressLabel(this.address || undefined) },
    phoneUrl() { return deliveryPhoneLink(this.contact?.phone) },
    accessFields() { return this.address ? accessFields.filter(field => this.address[field.key]) : [] },
    items() { return this.delivery?.items || [] },
    total() { return deliveryMoney(Math.round(Number(this.delivery?.financials?.grand_total) * 100)) },
    due() { return deliveryMoney(this.delivery?.remainingDueCents) },
  },
}
</script>

<style scoped>
.delivery-details { color: var(--se-color-text); }
.delivery-details__header { border-bottom: 1px solid var(--se-color-border-soft); }
.delivery-details__title { display: flex; align-items: center; flex-wrap: wrap; flex: 1; gap: 8px 12px; min-width: 0; }
.delivery-details__title h2 { min-width: 0; overflow-wrap: anywhere; }
.delivery-details__body { display: grid; align-content: start; gap: 20px; padding: 20px 24px !important; }
.delivery-details__summary, .delivery-details__totals {
  display: flex;
  flex-wrap: wrap;
  gap: 12px 24px;
  padding: 12px 16px;
  border-radius: 8px;
  background: var(--se-color-surface-muted);
}
.delivery-details__summary > div { flex: 1 1 130px; }
.delivery-details dt { color: var(--se-color-text-muted); }
.delivery-details dd { margin: 2px 0 0; font-weight: 600; overflow-wrap: anywhere; }
.delivery-details__section h3 { display: flex; align-items: center; gap: 8px; margin: 0 0 10px; font-size: 1rem; color: var(--se-color-text); }
.delivery-details__section h3 .v-icon { color: var(--se-color-text-muted); }
.delivery-details__address { display: grid; justify-items: start; gap: 4px; font-style: normal; overflow-wrap: anywhere; }
.delivery-details__address a { display: inline-flex; align-items: center; gap: 8px; min-height: 44px; color: var(--se-color-primary-hover); text-underline-offset: 2px; }
.delivery-details__access { display: flex; flex-wrap: wrap; gap: 8px 16px; margin-top: 8px; }
.delivery-details__instructions { margin: 12px 0 0; padding: 10px 12px; border-radius: 8px; background: var(--se-color-warning-soft); color: var(--se-color-warning-ink); white-space: pre-wrap; overflow-wrap: anywhere; }
.delivery-details__instructions strong { display: block; margin-bottom: 4px; }
.delivery-details__items, .delivery-details__options { padding: 0; list-style: none; }
.delivery-details__items > li { display: flex; gap: 12px; padding: 8px 0; border-bottom: 1px solid var(--se-color-border-soft); overflow-wrap: anywhere; }
.delivery-details__items > li > div { min-width: 0; }
.delivery-details__quantity { flex: 0 0 auto; min-width: 28px; font-weight: 600; color: var(--se-color-primary-hover); font-variant-numeric: tabular-nums; }
.delivery-details__options, .delivery-details__hint { color: var(--se-color-text-muted); }
.delivery-details__hint { margin: 0; }
.delivery-details__totals > div { flex: 1 1 130px; }
.delivery-details__totals dd { color: var(--se-color-text); font-variant-numeric: tabular-nums; }
@media (max-width: 599px) {
  .delivery-details__body { padding: 16px !important; }
}
</style>
