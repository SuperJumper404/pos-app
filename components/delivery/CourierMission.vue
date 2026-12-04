<template>
  <v-card outlined class="courier-mission">
    <v-card-title class="courier-mission-heading">
      <h3>{{ mission.orderReference }}</h3><DeliveryStatus :value="mission.deliveryStatus" :courier="Number(mission.preparationStatus) === 3" />
    </v-card-title>
    <v-card-text>
      <template v-if="!closed">
        <p v-if="mission.contactSnapshot" class="courier-recipient">{{ mission.contactSnapshot.name }}</p>
        <p v-if="address" class="courier-address"><v-icon small aria-hidden="true">mdi-map-marker-outline</v-icon>{{ address }}</p>
        <CustomerAddressSummary v-else-if="mission.addressSnapshot && mission.addressSnapshot.provider === 'google_places'"
                                :value="{ id: mission.id, label: 'Adresse de livraison', addressSnapshot: mission.addressSnapshot }" :loader="loadAddress" :context-key="$store.state.courier.identity || ''" />
        <div v-if="address && mission.addressSnapshot && mission.addressSnapshot.provider === 'google_places'" class="courier-google-attribution"><img src="/google-maps-attribution.png" alt="Google Maps" height="18"></div>
        <dl v-if="mission.addressSnapshot" class="courier-access">
          <div v-for="field in accessFields" :key="field.key"><dt>{{ field.label }}</dt><dd>{{ mission.addressSnapshot[field.key] }}</dd></div>
        </dl>
        <div class="courier-links">
          <v-btn v-if="phoneUrl" :href="phoneUrl" outlined><v-icon left>mdi-phone-outline</v-icon>Appeler</v-btn>
          <v-btn v-if="mapsUrl" :href="mapsUrl" target="_blank" rel="noopener noreferrer" outlined><v-icon left>mdi-directions</v-icon>Itinéraire</v-btn>
          <v-btn text color="primary" data-action="view-order" @click="$emit('view-order', mission.id)"><v-icon left>mdi-clipboard-list-outline</v-icon>Voir la commande</v-btn>
        </div>
        <v-alert v-if="mission.deliveryStatus === 'issue'" type="warning" text>Intervention du restaurant en cours.</v-alert>
        <p v-if="mission.deliveryStatus === 'assigned' && Number(mission.preparationStatus) !== 3" class="courier-preparation">Préparation en cours</p>
      </template>
      <CourierPayment :key="mission.id" :mission="mission" :has-terminal="hasTerminal" />
      <div v-if="!closed" class="courier-mission-actions">
        <v-btn v-if="can('pickup')" color="primary" depressed :loading="busy" :disabled="blocked" data-action="pickup" @click="command('pickup')"><v-icon left>mdi-package-variant-closed-check</v-icon>Récupérer la commande</v-btn>
        <v-btn v-if="can('deliver')" color="primary" depressed :loading="busy" :disabled="blocked" data-action="deliver" @click="command('deliver')"><v-icon left>mdi-check</v-icon>Confirmer la livraison</v-btn>
        <v-btn v-if="can('reportIssue')" text :disabled="blocked" data-action="issue" @click="issueOpen = !issueOpen"><v-icon left>mdi-alert-outline</v-icon>Signaler un problème</v-btn>
      </div>
      <div v-if="issueOpen && !closed && mission.deliveryStatus !== 'issue'" class="courier-issue">
        <v-textarea v-model="reason" label="Motif du problème" :maxlength="1000" :disabled="blocked" rows="2" auto-grow outlined hide-details />
        <v-btn color="warning" :loading="busy" :disabled="blocked || !reason.trim()" data-action="report-issue" @click="reportIssue"><v-icon left>mdi-send-outline</v-icon>Confirmer le signalement</v-btn>
      </div>
    </v-card-text>
  </v-card>
</template>

<script>
import CourierPayment from '@/components/delivery/CourierPayment.vue'
import CustomerAddressSummary from '@/components/customer/CustomerAddressSummary.vue'
import DeliveryStatus from '@/components/delivery/DeliveryStatus.vue'
const { deliveryAddressLabel, deliveryPhoneLink } = require('@/helpers/deliveryPresentation')
export default {
  components: { CourierPayment, CustomerAddressSummary, DeliveryStatus },
  props: { mission: { type: Object, required: true }, hasTerminal: Boolean },
  data: () => ({ issueOpen: false, reason: '' }),
  computed: {
    closed() { return ['delivered', 'failed', 'canceled'].includes(this.mission.deliveryStatus) },
    busy() { return Boolean(this.$store.state.courier.busy[this.mission.id]) },
    blocked() { return this.busy || Boolean(this.$store.state.courier.pending[this.mission.id]) },
    address() { return deliveryAddressLabel(this.mission.addressSnapshot || undefined) },
    accessFields() { return [{ key: 'complement', label: 'Complément' }, { key: 'apartment', label: 'Appartement' }, { key: 'building', label: 'Bâtiment' },
      { key: 'floor', label: 'Étage' }, { key: 'intercom', label: 'Interphone' }, { key: 'instructions', label: 'Consignes' }].filter(field => this.mission.addressSnapshot && this.mission.addressSnapshot[field.key]) },
    phoneUrl() { return this.closed ? null : deliveryPhoneLink(this.mission.contactSnapshot?.phone) },
    mapsUrl() {
      if (this.closed) return null
      const row = this.mission.addressSnapshot
      if (row && row.provider === 'google_places' && row.placeId) return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(this.address || 'Livraison')}&destination_place_id=${encodeURIComponent(row.placeId)}`
      return this.address ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(this.address)}` : null
    },
  },
  methods: {
    async loadAddress() {
      if (this.closed) return null
      const result = await this.$store.dispatch('courier/read', { resource: 'detail', deliveryId: this.mission.id })
      return result && result.addressSnapshot ? { addressSnapshot: result.addressSnapshot, displayStatus: result.addressDisplayStatus || 'ready' } : null
    },
    can(action) { return this.mission.deliveryStatus !== 'issue' && this.mission.acceptanceStatus === 'accepted' &&
      (this.mission.allowedActions || []).includes(action) && (action !== 'pickup' || Number(this.mission.preparationStatus) === 3) },
    command(action) { return this.$store.dispatch(`courier/${action}`, { deliveryId: this.mission.id }) },
    async reportIssue() {
      const result = await this.$store.dispatch('courier/reportIssue', { deliveryId: this.mission.id, reason: this.reason })
      if (result) { this.reason = ''; this.issueOpen = false }
    },
  },
}
</script>

<style scoped>
.courier-mission.v-card { min-width: 0; border-radius: var(--se-radius-lg); }
.courier-google-attribution { padding: 10px 10px 5px; }
.courier-mission-heading { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; padding-bottom: 12px; }
.courier-mission-heading h3 { font-size: var(--se-font-title-sm); font-weight: 600; overflow-wrap: anywhere; line-height: 1.4; min-width: 0; }
.courier-mission p, .courier-access dd { overflow-wrap: anywhere; }
.courier-recipient { font-weight: 600; margin-bottom: 4px; }
.courier-address { display: flex; align-items: flex-start; gap: 8px; margin-bottom: 8px; }
.courier-address .v-icon { flex: none; margin-top: 2px; }
.courier-access { display: grid; gap: 4px; margin-bottom: 12px; }
.courier-access > div { display: flex; flex-wrap: wrap; gap: 4px 8px; }
.courier-access dt { color: var(--se-color-text-muted); }
.courier-access dd { margin: 0; white-space: pre-wrap; }
.courier-links, .courier-mission-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.courier-links { margin: 12px 0; }
.courier-preparation { color: var(--se-color-text-muted); }
.courier-mission-actions { margin-top: 12px; }
.courier-mission ::v-deep .courier-payment { border-top: 1px solid var(--se-color-border-soft); padding-top: 12px; }
.courier-issue { display: grid; gap: 12px; margin-top: 16px; }
</style>
