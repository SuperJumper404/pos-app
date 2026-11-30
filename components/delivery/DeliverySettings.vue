<template>
  <section aria-label="Réglages de livraison" class="delivery-settings">
    <v-progress-linear v-if="!form && !operator.error" indeterminate aria-label="Chargement des réglages" />
    <section v-if="form" class="settings-section" aria-labelledby="delivery-origin-heading">
      <h2 id="delivery-origin-heading">Adresse de départ des livraisons</h2>
      <p class="settings-help">C’est le point de départ utilisé pour calculer la distance et les frais jusqu’au client.</p>
      <div class="origin-preview">
        <v-icon aria-hidden="true" color="primary">mdi-map-marker-outline</v-icon>
        <div class="origin-content">
          <address v-if="originDisplay && originDisplay.street">
            <strong>{{ originDisplay.street }}</strong>
            <div v-if="originDisplay.postalCode || originDisplay.city">{{ originDisplay.postalCode }} {{ originDisplay.city }}</div>
            <img v-if="originDisplay.provider === 'google_places'" src="/google-maps-attribution.png" alt="Google Maps" height="18">
          </address>
          <div v-else-if="!form.origin">Aucune adresse de départ configurée.</div>
          <div v-else-if="form.origin.provider === 'google_places'">Le point de départ est enregistré. L’adresse est indisponible pour le moment.</div>
          <div v-else>Un point de départ est enregistré. Recherchez l’adresse pour la vérifier ou modifier le point.</div>
        </div>
        <v-btn outlined color="primary" class="se-order-action text-none" :disabled="saving" @click="toggleOrigin">{{ editingOrigin ? 'Annuler la modification' : form.origin ? 'Modifier l’adresse' : 'Ajouter une adresse' }}</v-btn>
      </div>
      <div v-if="editingOrigin" class="origin-input mt-4">
        <DeliveryAddressInput :resolver="resolveOrigin" :suggester="suggestAddresses" :disabled="saving" :context-key="operator.identity" :show-instructions="false" @resolved="onResolved" />
        <v-alert v-if="originSaveFailed" type="error" text role="alert">Impossible d’enregistrer l’adresse. Vérifiez la sélection et réessayez.</v-alert>
        <v-btn color="primary" depressed type="button" class="se-order-action text-none mt-2" :loading="savingOrigin" :disabled="!canSaveOrigin || saving" @click="saveOrigin">Enregistrer cette adresse <v-icon small right>mdi-content-save-outline</v-icon></v-btn>
      </div>
      <v-alert v-if="originSaved" type="success" text role="status" class="mt-3 mb-0">Adresse de départ enregistrée.</v-alert>
    </section>
    <v-form v-if="form" @submit.prevent="save">
      <section class="settings-section" aria-labelledby="delivery-rates-heading">
        <h2 id="delivery-rates-heading">Zone et frais de livraison</h2>
        <p class="settings-help">Fixez les frais selon la distance à vol d’oiseau depuis l’adresse de départ. Le dernier palier délimite la zone de livraison.</p>
        <div v-for="(band, index) in form.bands" :key="index" class="fee-band">
          <span class="fee-band-start">{{ index && form.bands[index - 1].upToMeters ? 'Au-delà de ' + kilometers(form.bands[index - 1].upToMeters) + ' km' : index ? 'Palier suivant' : 'Depuis le départ' }}</span>
          <v-text-field :value="kilometers(band.upToMeters)" inputmode="decimal" label="Jusqu’à" suffix="km" outlined dense hide-details :disabled="saving" @change="setBandDistance(index, $event)" />
          <v-text-field :value="euros(band.feeCents)" inputmode="decimal" label="Frais TTC" suffix="€" outlined dense hide-details :disabled="saving" @change="band.feeCents = cents($event)" />
          <v-btn icon color="error" :disabled="saving" title="Supprimer ce palier" :aria-label="'Supprimer le palier ' + (index + 1)" @click="removeBand(index)"><v-icon>mdi-delete-outline</v-icon></v-btn>
        </div>
        <v-btn outlined color="primary" class="se-order-action text-none" :disabled="saving || form.bands.length >= 100" @click="addBand">Ajouter un palier <v-icon small right>mdi-plus</v-icon></v-btn>
        <p v-if="form.maxDistanceMeters" class="settings-help mt-2">Distance maximale de livraison <strong>{{ kilometers(form.maxDistanceMeters) }} km</strong>.</p>
        <v-select v-model="form.fiscalPolicy.vatRate" :items="vatRates" label="TVA sur les frais de livraison" clearable outlined dense hide-details class="settings-field mt-4" :disabled="saving" />
      </section>
      <section class="settings-section" aria-labelledby="delivery-minimum-heading">
        <h2 id="delivery-minimum-heading">Minimum de commande et livraison offerte</h2>
        <v-text-field :value="euros(form.minimumItemsCents)" inputmode="decimal" label="Minimum de commande TTC" suffix="€" outlined dense hide-details class="settings-field mt-3" :disabled="saving" @change="form.minimumItemsCents = cents($event)" />
        <v-switch v-model="form.freeDeliveryEnabled" label="Offrir la livraison à partir d’un montant" :disabled="saving" hide-details />
        <v-text-field v-if="form.freeDeliveryEnabled" :value="euros(form.freeDeliveryThresholdCents)" inputmode="decimal" label="Montant des articles TTC" suffix="€" outlined dense hide-details class="settings-field mt-3" :disabled="saving" @input="form.freeDeliveryThresholdCents = cents($event)" />
      </section>
      <v-alert v-if="validationError" type="warning" text>{{ validationError }}</v-alert>
      <v-alert v-if="saved" type="success" text role="status">Autres réglages enregistrés.</v-alert>
      <v-btn color="primary" depressed type="submit" class="se-order-action text-none" :loading="savingSettings" :disabled="saving">Enregistrer les autres réglages <v-icon small right>mdi-content-save-outline</v-icon></v-btn>
    </v-form>
  </section>
</template>

<script>
import DeliveryAddressInput from '@/components/delivery/DeliveryAddressInput.vue'
const { isDeliveryAdmin } = require('@/helpers/staffRoles')
const clone = value => JSON.parse(JSON.stringify(value))
const validCents = value => Number.isSafeInteger(value) && value >= 0
export default {
  components: { DeliveryAddressInput },
  data: () => ({ form: null, savingSettings: false, saved: null,
    editingOrigin: false, originResolution: null, savingOrigin: false, originSaved: false, originSaveFailed: false,
    vatRates: [{ text: '5,5 %', value: 5.5 }, { text: '10 %', value: 10 }, { text: '20 %', value: 20 }] }),
  computed: {
    operator() { return this.$store.state.delivery.operator },
    settings() { return this.operator.settings },
    originDisplay() { return this.settings?.originDisplay },
    saving() { return this.savingSettings || this.savingOrigin },
    canSaveOrigin() { return Boolean(this.editingOrigin && this.originResolution?.addressResolutionToken) },
    validationError() {
      const value = this.form
      if (!value) return 'Chargement des réglages.'
      if (!Number.isInteger(value.maxDistanceMeters) || value.maxDistanceMeters < 0 || value.maxDistanceMeters > 4294967295 || !validCents(value.minimumItemsCents)) return 'Vérifiez la distance maximale et le minimum de commande.'
      if (value.freeDeliveryEnabled && !validCents(value.freeDeliveryThresholdCents)) return 'Renseignez le montant à partir duquel la livraison est offerte.'
      const point = value.origin
      if (point && (point.provider === 'google_places' ? !point.placeId : !Number.isFinite(point.latitude) || Math.abs(point.latitude) > 90 || !Number.isFinite(point.longitude) || Math.abs(point.longitude) > 180)) return 'Vérifiez l’adresse de départ.'
      if (value.fiscalPolicy.mode !== 'configured_rate' || (value.fiscalPolicy.vatRate !== null && ![5.5, 10, 20].includes(value.fiscalPolicy.vatRate))) return 'Sélectionnez la TVA sur les frais de livraison.'
      let previous = 0
      for (const band of value.bands) {
        if (!Number.isInteger(band.upToMeters) || band.upToMeters <= previous || band.upToMeters > value.maxDistanceMeters || !validCents(band.feeCents)) return 'Saisissez les distances dans l’ordre croissant et un tarif TTC pour chaque palier.'
        previous = band.upToMeters
      }
      if (value.bands.length && previous !== value.maxDistanceMeters) return 'Le dernier palier doit atteindre exactement le rayon maximal.'
      if (value.enabled && (!point || !value.maxDistanceMeters || !value.bands.length || value.fiscalPolicy.vatRate === null)) return 'Pour activer la livraison, renseignez l’adresse de départ, au moins un palier de frais et la TVA.'
      return ''
    },
  },
  watch: {
    settings: { immediate: true, handler(value, previous) {
      if (!value || this.savingOrigin) return
      const availabilityOnly = previous && value.enabled !== previous.enabled && Object.keys(value).every(key =>
        ['enabled', 'revision', 'originDisplay'].includes(key) || JSON.stringify(value[key]) === JSON.stringify(previous[key]))
      if (availabilityOnly && this.form) {
        this.form.enabled = value.enabled
        if (this.form.revision === previous.revision) this.form.revision = value.revision
      } else {
        this.useSettings(value)
      }
    } },
  },
  methods: {
    useSettings(value) {
      this.form = clone(value)
      delete this.form.originDisplay
      this.saved = null
    },
    toggleOrigin() {
      this.editingOrigin = !this.editingOrigin
      this.originResolution = null
      this.originSaved = false
      this.originSaveFailed = false
    },
    kilometers(meters) { return Number.isInteger(meters) ? String(meters / 1000).replace('.', ',') : '' },
    setBandDistance(index, input) {
      const value = String(input).trim().replace(',', '.')
      const [whole, decimals = ''] = value.split('.')
      this.form.bands[index].upToMeters = /^\d+(\.\d{1,3})?$/.test(value) ? Number(whole) * 1000 + Number(decimals.padEnd(3, '0')) : null
      this.syncRadius()
    },
    addBand() {
      this.form.bands.push({ upToMeters: null, feeCents: 0 })
      this.syncRadius()
    },
    removeBand(index) {
      this.form.bands.splice(index, 1)
      this.syncRadius()
    },
    syncRadius() { this.form.maxDistanceMeters = this.form.bands[this.form.bands.length - 1]?.upToMeters || 0 },
    euros(value) { return validCents(value) ? (value / 100).toFixed(2) : '' },
    cents(value) { const text = String(value).replace(',', '.'); if (!/^\d+(\.\d{1,2})?$/.test(text)) return null; const [whole, part = ''] = text.split('.'); const amount = Number(whole) * 100 + Number(part.padEnd(2, '0')); return validCents(amount) ? amount : null },
    resolveOrigin(payload) { return this.$store.dispatch('delivery/resolveAddress', { ...payload, personal: false }) },
    suggestAddresses(payload) { return this.$store.dispatch('delivery/suggestAddresses', { ...payload, personal: false }) },
    onResolved(value) {
      this.originResolution = value
      this.originSaveFailed = false
    },
    async saveOrigin() {
      if (!isDeliveryAdmin(this.$store.state.users.user) || !this.settings || !this.canSaveOrigin || this.saving) return
      const payload = clone(this.settings)
      delete payload.originDisplay
      payload.originResolutionToken = this.originResolution.addressResolutionToken
      this.savingOrigin = true
      this.originSaveFailed = false
      try {
        const result = await this.$store.dispatch('delivery/operatorSaveSettings', payload)
        if (!result) {
          this.originSaveFailed = true
          return
        }
        // An address save must not let an older settings draft overwrite changes by another admin.
        if (this.form.revision === payload.revision) this.form.revision = result.revision
        this.form.origin = clone(result.origin)
        this.toggleOrigin()
        this.originSaved = true
      } finally {
        this.savingOrigin = false
      }
    },
    async save() {
      if (!isDeliveryAdmin(this.$store.state.users.user) || this.validationError || this.saving) return
      this.savingSettings = true; this.saved = null
      const payload = clone(this.form)
      if (!payload.freeDeliveryEnabled) payload.freeDeliveryThresholdCents = null
      const result = await this.$store.dispatch('delivery/operatorSaveSettings', payload)
      if (result) { this.useSettings(result); this.saved = result.revision }
      this.savingSettings = false
    },
  },
}
</script>

<style scoped>
.delivery-settings { max-width: 840px; }
h2 { font-size: 20px; font-weight: 600; }
.settings-section { padding: 0 0 20px; margin: 0 0 20px; border-bottom: 1px solid var(--se-color-border); }
.settings-help { color: var(--se-color-text-muted); margin: 4px 0 12px; }
.origin-preview { display: flex; align-items: flex-start; gap: 12px; padding: 12px 16px; background: var(--se-color-surface-muted); border: 1px solid var(--se-color-border); border-radius: 12px; }
.origin-preview > .v-icon { margin-top: 5px; }
.origin-content { flex: 1; min-width: 0; padding-top: 4px; overflow-wrap: anywhere; }
.origin-content address { font-style: normal; }
.origin-content img { display: block; margin-top: 6px; }
.origin-input, .settings-field { max-width: 460px; }
.fee-band { display: grid; grid-template-columns: minmax(120px, 1fr) minmax(100px, 1fr) minmax(100px, 1fr) 44px; gap: 12px; align-items: center; margin-bottom: 10px; }
@media (max-width: 599px) {
  .origin-preview { display: grid; grid-template-columns: auto minmax(0, 1fr); padding: 12px; }
  .origin-preview .v-btn { grid-column: 2; justify-self: start; }
  .fee-band { grid-template-columns: repeat(2, minmax(0, 1fr)) 44px; gap: 8px; }
  .fee-band-start { grid-column: 1 / -1; }
}
</style>
