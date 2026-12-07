<template>
  <v-dialog :value="value" max-width="880" :fullscreen="mobile" scrollable @input="$emit('input', $event)">
    <v-card v-if="value" class="se-modal delivery-details" role="dialog" aria-modal="true" aria-labelledby="delivery-details-title">
      <v-card-title class="se-modal-title delivery-details__header">
        <div class="delivery-details__title">
          <h2 id="delivery-details-title">{{ orderTitle }}</h2>
          <DeliveryStatus v-if="delivery" :value="delivery.deliveryStatus" :courier="courier && Number(delivery.preparationStatus) === 3" />
        </div>
        <v-btn icon aria-label="Fermer le détail" @click="$emit('input', false)"><v-icon>mdi-close</v-icon></v-btn>
      </v-card-title>
      <v-card-text class="delivery-details__body">
        <v-skeleton-loader v-if="loading" type="list-item-three-line, list-item-two-line" aria-label="Chargement du détail" />
        <v-alert v-else-if="!detailReady" dense text type="error" role="alert" class="mb-0">
          {{ error || 'Cette commande n’est plus accessible.' }}
        </v-alert>
        <template v-else>
          <dl class="delivery-details__summary">
            <div><dt>Préparation</dt><dd><OrderPreparationStatus :value="delivery.preparationStatus" show-unknown /></dd></div>
            <div><dt>Paiement</dt><dd><OrderPaymentStatus :delivery="delivery" /></dd></div>
            <div v-if="!courier && courierName"><dt>Livreur</dt><dd>{{ courierName }}</dd></div>
          </dl>
          <div class="delivery-details__grid">
            <section class="delivery-details__destination" aria-labelledby="delivery-details-destination">
              <h3 id="delivery-details-destination" class="se-modal-section-title"><v-icon small aria-hidden="true">mdi-map-marker-outline</v-icon>Destination</h3>
              <address class="delivery-details__address">
                <strong v-if="street">{{ street }}</strong>
                <span v-else class="delivery-details__hint">Adresse indisponible</span>
                <img v-if="street && address && address.provider === 'google_places'" src="/google-maps-attribution.png" alt="Google Maps" height="18">
              </address>
              <div v-if="contact && (contact.name || contact.phone)" class="delivery-details__contact">
                <strong v-if="contact.name" class="delivery-details__contact-name">{{ contact.name }}</strong>
                <a v-if="phoneUrl" class="delivery-details__phone" :href="phoneUrl" :aria-label="'Appeler le ' + contact.phone">
                  <v-icon aria-hidden="true">mdi-phone</v-icon><span>{{ contact.phone }}</span>
                </a>
                <span v-else-if="contact.phone" class="delivery-details__phone">
                  <v-icon aria-hidden="true">mdi-phone-outline</v-icon><span>{{ contact.phone }}</span>
                </span>
              </div>
              <dl v-if="accessFields.length" class="delivery-details__access">
                <div v-for="field in accessFields" :key="field.key"><dt>{{ field.label }}</dt><dd>{{ address[field.key] }}</dd></div>
              </dl>
              <p v-if="address && address.instructions" class="delivery-details__instructions"><strong>Consignes de livraison</strong>{{ address.instructions }}</p>
            </section>
            <section class="delivery-details__products" aria-labelledby="delivery-details-products">
              <h3 id="delivery-details-products" class="se-modal-section-title"><v-icon small aria-hidden="true">mdi-clipboard-list-outline</v-icon>Articles commandés</h3>
              <ul v-if="items.length" class="delivery-details__items">
                <li v-for="(item, index) in items" :key="index">
                  <span class="delivery-details__quantity">{{ item.quantity }} ×</span>
                  <div class="delivery-details__item">
                    <strong>{{ item.name || 'Article' }}</strong>
                    <ul v-if="item.customizations && item.customizations.length" class="delivery-details__options">
                      <li v-for="(option, optionIndex) in item.customizations" :key="optionIndex">
                        {{ option.step }} · {{ option.choice }}
                      </li>
                    </ul>
                  </div>
                </li>
              </ul>
              <p v-else class="delivery-details__hint">Articles indisponibles pour cette commande.</p>
            </section>
          </div>
        </template>
      </v-card-text>
      <v-card-actions class="se-modal-actions delivery-details__footer">
        <dl v-if="detailReady && delivery.financials" class="delivery-details__totals">
          <div><dt>Total de la commande</dt><dd>{{ total }}</dd></div>
          <div v-if="delivery.remainingDueCents > 0" class="delivery-details__due"><dt>À encaisser</dt><dd>{{ due }}</dd></div>
        </dl>
        <div class="delivery-details__actions-group">
          <v-btn outlined class="se-modal-action se-modal-action--secondary text-none" @click="$emit('input', false)">Fermer</v-btn>
          <v-btn v-if="detailReady && orderLink" color="primary" depressed :outlined="editable" class="se-modal-action text-none" :to="orderLink.path" @click="$emit('input', false)">
            {{ orderLink.label }}<v-icon right small>mdi-arrow-right</v-icon>
          </v-btn>
          <v-btn v-if="detailReady && editable" color="primary" depressed class="se-modal-action text-none" @click="$emit('edit')">
            <v-icon left small>mdi-map-marker-outline</v-icon>Modifier l’adresse
          </v-btn>
        </div>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script>
import DeliveryStatus from '@/components/delivery/DeliveryStatus.vue'
import OrderPaymentStatus from '@/components/orders/OrderPaymentStatus.vue'
import OrderPreparationStatus from '@/components/orders/OrderPreparationStatus.vue'
import { groupCustomizationSelections } from '@/helpers/customizations'
const { deliveryAddressLabel, deliveryPhoneLink, deliveryMoney } = require('@/helpers/deliveryPresentation')

const displayItemOptions = (options) => {
  if (!Array.isArray(options)) return []
  if (!options.some((option) => option.selection_path?.length > 1)) return options
  const selections = options.map((option) => ({
    selection_path: option.selection_path,
    product_customization_step_choice_id: option.product_customization_step_choice_id,
    step_name: option.step,
    choice_name: option.choice,
    unit_extra_price: option.unitExtraPrice,
  }))
  return groupCustomizationSelections(selections).flatMap((group) => {
    const step = [group.context, group.stepName].filter(Boolean).join(' · ')
    return group.choices.map((choice) => ({ step, choice: choice.name }))
  })
}
const accessFields = [
  { key: 'complement', label: 'Complément' }, { key: 'apartment', label: 'Appartement' },
  { key: 'building', label: 'Bâtiment' }, { key: 'floor', label: 'Étage' }, { key: 'intercom', label: 'Interphone' },
]

export default {
  components: { DeliveryStatus, OrderPaymentStatus, OrderPreparationStatus },
  props: {
    value: Boolean, delivery: { type: Object, default: null }, loading: Boolean, courier: Boolean,
    error: { type: String, default: '' }, courierName: { type: String, default: '' }, orderLink: { type: Object, default: null },
    editable: { type: Boolean, default: false },
  },
  computed: {
    mobile() { return Boolean(this.$vuetify?.breakpoint.xsOnly) },
    detailReady() { return Boolean(this.delivery && !this.loading && !this.error) },
    orderTitle() {
      const reference = String(this.delivery?.orderReference ?? '').trim().replace(/^#\s*/, '')
      return reference ? `Commande #${reference}` : 'Détail de livraison'
    },
    address() { return this.delivery?.addressSnapshot || null },
    contact() { return this.delivery?.contactSnapshot || null },
    street() { return deliveryAddressLabel(this.address || undefined) },
    phoneUrl() { return deliveryPhoneLink(this.contact?.phone) },
    accessFields() { return this.address ? accessFields.filter(field => this.address[field.key]) : [] },
    items() {
      return (this.delivery?.items || []).map((item) => ({
        ...item,
        customizations: displayItemOptions(item.customizations),
      }))
    },
    total() { return deliveryMoney(Math.round(Number(this.delivery?.financials?.grand_total ?? NaN) * 100)) },
    due() { return deliveryMoney(this.delivery?.remainingDueCents) },
  },
}
</script>

<style scoped>
.delivery-details {
  color: var(--se-color-text);
  background: var(--se-color-surface);
  border-radius: var(--se-radius-lg);
}
.delivery-details__header { border-bottom: 1px solid var(--se-color-border-soft); }
.delivery-details__title { display: flex; align-items: center; flex-wrap: wrap; flex: 1; gap: var(--se-space-2) var(--se-space-3); min-width: 0; }
.delivery-details__title h2 { overflow-wrap: anywhere; }
.delivery-details__body {
  display: grid;
  align-content: start;
  gap: var(--se-space-5);
  min-height: 0;
  overscroll-behavior: contain;
  padding: var(--se-space-5) var(--se-space-6) !important;
}
.delivery-details__summary {
  display: flex;
  flex-wrap: wrap;
  gap: var(--se-space-3) var(--se-space-5);
  padding-block-end: var(--se-space-4);
  border-bottom: 1px solid var(--se-color-border-soft);
}
.delivery-details__summary > div { flex: 1 1 120px; min-width: 0; }
.delivery-details dt { color: var(--se-color-text-muted); font-size: var(--se-font-meta); }
.delivery-details dd {
  margin: var(--se-space-1) 0 0;
  color: var(--se-color-text);
  font-weight: var(--se-weight-semibold);
  overflow-wrap: anywhere;
}
.delivery-details__grid {
  display: grid;
  grid-template-columns: minmax(0, 5fr) minmax(0, 6fr);
  align-items: start;
  gap: var(--se-space-6);
}
.delivery-details__grid h3 {
  display: flex;
  align-items: center;
  gap: var(--se-space-2);
  margin-bottom: var(--se-space-3);
}
.delivery-details__grid h3 .v-icon { color: var(--se-color-primary-hover); }
.delivery-details__destination {
  padding: var(--se-space-4);
  border: 1px solid var(--se-color-border-soft);
  border-radius: var(--se-radius-md);
  background: var(--se-color-surface-muted);
}
.delivery-details__address {
  display: grid;
  justify-items: start;
  gap: var(--se-space-1);
  color: var(--se-color-text);
  font-size: var(--se-font-body);
  font-style: normal;
  overflow-wrap: anywhere;
}
.delivery-details__contact {
  display: grid;
  justify-items: start;
  gap: var(--se-space-2);
  margin: var(--se-space-3) 0;
  color: var(--se-color-text);
}
.delivery-details__contact-name {
  font-size: var(--se-font-title-sm);
  font-weight: var(--se-weight-semibold);
  overflow-wrap: anywhere;
}
.delivery-details__phone {
  display: inline-flex;
  align-items: center;
  gap: var(--se-space-3);
  min-width: 0;
  max-width: 100%;
  font-size: var(--se-font-title);
  font-weight: var(--se-weight-bold);
  font-variant-numeric: tabular-nums;
  line-height: var(--se-line-tight);
  overflow-wrap: anywhere;
}
a.delivery-details__phone {
  min-height: var(--se-touch-target);
  padding: var(--se-space-2) var(--se-space-3);
  border-radius: var(--se-radius-md);
  background: var(--se-color-primary-soft);
  color: var(--se-color-primary-hover);
  text-decoration: none;
}
a.delivery-details__phone:hover { text-decoration: underline; }
a.delivery-details__phone:focus-visible {
  outline: 2px solid var(--se-color-primary-hover);
  outline-offset: 2px;
}
.delivery-details__phone .v-icon {
  flex: 0 0 auto;
  color: currentColor;
}
.delivery-details__access {
  display: flex;
  flex-wrap: wrap;
  gap: var(--se-space-2) var(--se-space-4);
  padding-top: var(--se-space-3);
  border-top: 1px solid var(--se-color-border-soft);
}
.delivery-details__access > div { min-width: 0; max-width: 100%; }
.delivery-details__instructions {
  margin: var(--se-space-3) 0 0;
  padding: var(--se-space-2) var(--se-space-3);
  border-radius: var(--se-radius-sm);
  background: var(--se-color-warning-soft);
  color: var(--se-color-warning-ink);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.delivery-details__instructions strong { display: block; margin-bottom: var(--se-space-1); }
.delivery-details__items, .delivery-details__options { padding: 0; list-style: none; }
.delivery-details__items > li {
  display: flex;
  gap: var(--se-space-3);
  align-items: flex-start;
  padding: var(--se-space-3) 0;
  border-bottom: 1px solid var(--se-color-border-soft);
}
.delivery-details__items > li:first-child { padding-top: 0; }
.delivery-details__item { min-width: 0; color: var(--se-color-text); overflow-wrap: anywhere; }
.delivery-details__quantity {
  flex: 0 0 auto;
  min-width: 36px;
  padding: var(--se-space-1) var(--se-space-2);
  border-radius: var(--se-radius-sm);
  background: var(--se-color-primary-soft);
  color: var(--se-color-primary-hover);
  text-align: center;
  font-weight: var(--se-weight-semibold);
  font-variant-numeric: tabular-nums;
}
.delivery-details__options, .delivery-details__hint { color: var(--se-color-text-muted); }
.delivery-details__hint { margin: 0; }
.delivery-details__footer { background: var(--se-color-surface-muted); justify-content: space-between; }
.delivery-details__totals, .delivery-details__actions-group { display: flex; flex-wrap: wrap; gap: var(--se-space-2) var(--se-space-4); }
.delivery-details__totals dd { font-size: var(--se-font-title); font-variant-numeric: tabular-nums; }
.delivery-details__due dt, .delivery-details__due dd { color: var(--se-color-warning-ink); }
.delivery-details__actions-group { margin-left: auto; gap: var(--se-space-2); }
@media (max-width: 679px) {
  .delivery-details__body { gap: var(--se-space-4); padding: var(--se-space-4) !important; }
  .delivery-details__grid { grid-template-columns: minmax(0, 1fr); gap: var(--se-space-5); }
  .delivery-details__summary > div { flex-basis: 110px; }
  .delivery-details__footer > * { width: 100%; }
  .delivery-details__actions-group > .v-btn { flex: 1 1 auto; }
}
</style>
