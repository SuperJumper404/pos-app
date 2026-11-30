<template>
  <v-container class="courier-workspace">
    <header class="courier-heading">
      <h1>Mes missions</h1>
      <v-btn outlined :loading="refreshing" @click="refresh"><v-icon left>mdi-refresh</v-icon>Actualiser</v-btn>
    </header>
    <v-alert v-if="courier.error" type="error" text role="alert">{{ courier.error }}</v-alert>
    <template v-if="scopeReady">
      <section class="courier-availability" aria-label="Disponibilité">
        <div><h2>Disponibilité</h2><p>Le restaurant peut vous attribuer une commande lorsque vous êtes disponible.</p></div>
        <v-switch :input-value="courier.available === true" :disabled="courier.available === null || availabilityBusy" :loading="availabilityBusy" hide-details
                  :label="courier.available === null ? 'Inconnue' : courier.available ? 'Disponible' : 'Indisponible'" @change="setAvailability" />
      </section>
      <v-alert v-if="courier.recoveryError" type="error" text role="alert">{{ courier.recoveryError }}</v-alert>
      <section v-if="pendingEntries.length" class="courier-recovery" aria-label="Actions à vérifier">
        <h2>Actions à vérifier</h2>
        <div v-for="entry in pendingEntries" :key="entry.deliveryId" class="courier-recovery-row">
          <span>Mission {{ entry.deliveryId }}</span>
          <v-btn outlined :loading="Boolean(courier.busy[entry.deliveryId])" :disabled="Boolean(courier.busy[entry.deliveryId])" @click="recover(entry)">
            <v-icon left>mdi-refresh</v-icon>{{ entry.pending.operation === 'collectPayment' ? "Vérifier l'encaissement" : "Vérifier l'action" }}
          </v-btn>
        </div>
      </section>
      <div class="courier-columns">
        <section class="courier-route" aria-labelledby="courier-route-title">
          <h2 id="courier-route-title">Missions en cours <span v-if="activeMissions.length">· {{ activeMissions.length }}</span></h2>
          <v-skeleton-loader v-if="refreshing && !courier.missions.length" type="list-item-three-line, list-item-three-line" />
          <div v-else-if="!activeMissions.length" class="courier-empty">
            <v-icon aria-hidden="true">mdi-bike-fast</v-icon>
            <p>Aucune mission en cours. Les commandes attribuées s’afficheront ici.</p>
          </div>
          <div v-else class="courier-missions">
            <div v-for="(mission, index) in activeMissions" :key="`${actorKey}:${mission.id}`" class="courier-mission-row"
                 :class="{ 'courier-mission-row--ordered': activeMissions.length > 1 }">
              <div v-if="activeMissions.length > 1" class="courier-order" aria-label="Ordre de passage">
                <v-btn icon :disabled="index === 0 || missionBusy" title="Monter la mission" aria-label="Monter la mission" @click="reorder(mission.id, -1)"><v-icon>mdi-arrow-up</v-icon></v-btn>
                <v-btn icon :disabled="index === activeMissions.length - 1 || missionBusy" title="Descendre la mission" aria-label="Descendre la mission" @click="reorder(mission.id, 1)"><v-icon>mdi-arrow-down</v-icon></v-btn>
              </div>
              <CourierMission :mission="mission" :has-terminal="Boolean(equipment && equipment.assigned)" @view-order="openDetails" />
            </div>
          </div>
          <section v-if="closedMissions.length" class="courier-closed" aria-label="Missions terminées">
            <h2>Missions terminées</h2>
            <CourierMission v-for="mission in closedMissions" :key="`${actorKey}:${mission.id}`" :mission="mission" />
          </section>
        </section>
        <aside class="courier-tools" aria-label="Encaissement">
          <section class="courier-cash" aria-label="Solde et remises">
            <h2>Espèces à remettre</h2>
            <template v-if="courier.balance">
              <p class="courier-cash-amount">{{ money(courier.balance.remainingDueCents) }}</p>
              <dl class="courier-cash-summary">
                <div><dt>Encaissées</dt><dd>{{ money(courier.balance.collectedCents) }}</dd></div>
                <div><dt>Remises confirmées</dt><dd>{{ money(courier.balance.receivedCents) }}</dd></div>
                <div><dt>Écart</dt><dd>{{ money(courier.balance.discrepancyCents) }}</dd></div>
                <div><dt>Excédent</dt><dd>{{ money(courier.balance.surplusCents) }}</dd></div>
              </dl>
              <p v-if="!courier.balance.remittances.length">Aucune remise confirmée.</p>
              <ul v-else class="courier-remittances">
                <li v-for="row in courier.balance.remittances" :key="row.remittanceId">
                  <span>{{ date(row.createdAt) }}</span><span>Reçu {{ money(row.receivedCents) }} · Écart {{ money(row.discrepancyCents) }}</span>
                </li>
              </ul>
            </template>
            <p v-else>Solde indisponible.</p>
          </section>
          <section class="courier-equipment" aria-labelledby="courier-equipment-title">
            <h2 id="courier-equipment-title">Terminal de paiement</h2>
            <p v-if="equipment && equipment.assigned" role="status">{{ equipment.label }} est associé à votre compte.</p>
            <p v-else-if="equipment && equipment.requestedAt" role="status">Demande envoyée au restaurant.</p>
            <template v-else-if="equipment">
              <p>Le restaurant valide et effectue l’achat du terminal.</p>
              <v-btn outlined :loading="equipmentBusy" :disabled="equipmentBusy" @click="loadEquipment(true)">
                <v-icon left>mdi-credit-card-plus-outline</v-icon>Commander un TPE
              </v-btn>
            </template>
            <v-alert v-if="equipmentError" type="error" dense text role="alert">{{ equipmentError }}</v-alert>
          </section>
        </aside>
      </div>
      <DeliveryDetailsDialog :value="Boolean(detailsId)" :delivery="detailsDelivery" :loading="detailsLoading"
                             :error="detailsError" courier @input="!$event && closeDetails()" />
    </template>
  </v-container>
</template>

<script>
import CourierMission from '@/components/delivery/CourierMission.vue'
import DeliveryDetailsDialog from '@/components/delivery/DeliveryDetailsDialog.vue'
import { courierIdentity } from '@/store/courier'
const { isCourierUser } = require('@/helpers/staffRoles')
const { deliveryMoney } = require('@/helpers/deliveryPresentation')
export default {
  components: { CourierMission, DeliveryDetailsDialog },
  layout: 'courier',
  middleware: ['auth', 'courier'],
  data: () => ({ refreshing: false, equipment: null, equipmentBusy: false, equipmentError: '',
    detailsId: null, detailsRequest: null, detailsLoading: false, detailsError: '' }),
  computed: {
    courier() { return this.$store.state.courier },
    actorKey() { return courierIdentity(this.$store.state) },
    authorized() { return this.$store.state.authenticated !== false && isCourierUser(this.$store.state.users.user) },
    scopeReady() { return this.authorized && this.courier.identity === this.actorKey },
    availabilityBusy() { return Boolean(this.courier.busy.availability || this.courier.busy['availability:']) },
    missionBusy() { return Object.values(this.courier.busy).some(Boolean) },
    activeMissions() {
      const rows = this.courier.missions.filter(row => !['delivered', 'failed', 'canceled'].includes(row.deliveryStatus))
      const order = [...this.courier.order, ...rows.map(row => row.id).filter(id => !this.courier.order.includes(id))]
      return rows.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))
    },
    closedMissions() { return this.courier.missions.filter(row => ['delivered', 'failed', 'canceled'].includes(row.deliveryStatus)) },
    detailsDelivery() { return this.scopeReady && this.activeMissions.find(row => row.id === this.detailsId) || null },
    pendingEntries() { return Object.entries(this.courier.pending).filter(([, pending]) => pending.status === 'unresolved').map(([deliveryId, pending]) => ({ deliveryId, pending })) },
  },
  watch: {
    actorKey() {
      this.closeDetails()
      this.equipment = null
      this.equipmentError = ''
      this.equipmentBusy = false
      this.refresh()
    },
  },
  mounted() { this.refresh() },
  methods: {
    closeDetails() {
      this.detailsId = null
      this.detailsRequest = null
      this.detailsLoading = false
      this.detailsError = ''
    },
    async openDetails(deliveryId) {
      if (!this.scopeReady || !this.activeMissions.some(row => row.id === deliveryId)) return
      const identity = this.actorKey
      const request = Symbol('delivery details')
      this.detailsId = deliveryId
      this.detailsRequest = request
      this.detailsLoading = true
      this.detailsError = ''
      const detail = await this.$store.dispatch('courier/read', { resource: 'detail', deliveryId })
      if (this._isDestroyed || identity !== this.actorKey || this.detailsRequest !== request) return
      this.detailsLoading = false
      if (!detail) this.detailsError = 'Impossible de lire la commande. Actualisez les missions et réessayez.'
    },
    async refresh() {
      const identity = this.actorKey
      await this.$store.dispatch('courier/initialize')
      if (identity !== this.actorKey || this._isDestroyed) return
      if (!this.authorized) return this.$router.replace('/login')
      this.refreshing = true
      try {
        for (const action of ['loadMissions', 'loadAvailability', 'loadCashBalance']) {
          if (identity !== this.actorKey || this._isDestroyed) return
          await this.$store.dispatch(`courier/${action}`)
        }
        if (identity === this.actorKey && this.scopeReady && !this._isDestroyed) await this.loadEquipment()
      } finally { if (identity === this.actorKey) this.refreshing = false }
    },
    async loadEquipment(request = false) {
      if (this.equipmentBusy) return
      const identity = this.actorKey
      this.equipmentBusy = true
      this.equipmentError = ''
      try {
        const result = await this.$store.dispatch('courier/terminalEquipment', request)
        if (identity === this.actorKey && !this._isDestroyed && result) this.equipment = result
      } catch (error) {
        if (identity === this.actorKey && !this._isDestroyed) this.equipmentError = request
          ? 'Vérifiez que la demande a été reçue en actualisant la page.'
          : 'État du terminal indisponible. Actualisez la page.'
      } finally {
        if (identity === this.actorKey && !this._isDestroyed) this.equipmentBusy = false
      }
    },
    setAvailability(value) { return this.$store.dispatch('courier/setAvailability', value) },
    reorder(deliveryId, direction) { return this.$store.dispatch('courier/reorder', { deliveryId, direction }) },
    recover({ deliveryId, pending }) { return this.$store.dispatch(`courier/${pending.operation}`, { deliveryId }) },
    money: deliveryMoney,
    date(value) { const date = new Date(value); return Number.isFinite(date.getTime()) ? date.toLocaleString('fr-FR') : '' },
  },
}
</script>

<style scoped>
.courier-workspace { max-width: 1120px; padding: 24px 24px 32px; color: var(--se-color-text); }
.courier-heading { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 20px; }
.courier-heading h1 { font-size: var(--se-font-page-title); font-weight: 700; overflow-wrap: anywhere; }
.courier-workspace h2 { font-size: var(--se-font-title-sm); font-weight: 600; margin-bottom: 12px; }
.courier-route h2 span { color: var(--se-color-text-muted); font-variant-numeric: tabular-nums; }
.courier-availability { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px 20px; margin-bottom: 24px; padding: 12px 16px; border: 1px solid var(--se-color-border); border-radius: 12px; background: var(--se-color-surface-muted); }
.courier-availability h2 { margin-bottom: 4px; }
.courier-availability p { margin: 0; color: var(--se-color-text-muted); }
.courier-availability ::v-deep .v-input { margin-top: 0; min-height: 44px; }
.courier-columns { display: grid; grid-template-columns: minmax(0, 2fr) minmax(260px, 1fr); align-items: start; gap: 24px; }
.courier-tools { min-width: 0; padding: 16px 20px; border-radius: 12px; background: var(--se-color-surface-muted); }
.courier-equipment { border-top: 1px solid var(--se-color-border); margin-top: 16px; padding-top: 16px; }
.courier-missions { display: grid; gap: 16px; }
.courier-mission-row { display: grid; grid-template-columns: minmax(0, 1fr); align-items: start; }
.courier-mission-row--ordered { grid-template-columns: 44px minmax(0, 1fr); }
.courier-order { display: flex; flex-direction: column; }
.courier-closed { margin-top: 24px; }
.courier-recovery { margin-bottom: 20px; padding: 12px 16px; border: 1px solid var(--se-color-border); border-radius: 12px; }
.courier-cash-amount { font-size: 24px; font-weight: 600; font-variant-numeric: tabular-nums; }
.courier-cash-summary { margin-bottom: 16px; }
.courier-cash-summary > div, .courier-remittances li, .courier-recovery-row { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px 16px; margin-bottom: 12px; }
.courier-cash-summary dd { margin: 0; font-variant-numeric: tabular-nums; }
.courier-remittances { list-style: none; padding: 0; }
.courier-closed > .v-card { margin-bottom: 12px; }
.courier-empty { display: flex; align-items: flex-start; gap: 12px; padding: 20px; border: 1px dashed var(--se-color-border); border-radius: 12px; color: var(--se-color-text-muted); }
.courier-empty p { margin: 0; }
.courier-workspace ::v-deep .v-btn { min-height: 44px; letter-spacing: 0; text-transform: none; max-width: 100%; white-space: normal; }
.courier-workspace ::v-deep .v-btn__content { white-space: normal; overflow-wrap: anywhere; }
.courier-workspace ::v-deep .v-btn--icon { width: 44px; height: 44px; flex: 0 0 44px; }
.courier-workspace ::v-deep .v-btn:focus-visible { outline: 2px solid var(--se-color-primary); outline-offset: 2px; }
@media (max-width: 799px) {
  .courier-columns { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 599px) {
  .courier-workspace { padding: 16px 12px 24px; }
}
</style>
