<template>
  <v-container fluid class="delivery-workspace">
    <template v-if="scopeReady">
      <section v-if="tab === 0" class="delivery-overview" aria-labelledby="delivery-overview-title">
        <div class="delivery-overview__lead">
          <span class="delivery-overview__icon delivery-overview__icon--primary"><v-icon aria-hidden="true">mdi-truck-fast-outline</v-icon></span>
          <div>
            <h2 id="delivery-overview-title">Flux de livraison</h2>
            <p>{{ overviewStatus }}</p>
          </div>
        </div>
        <ul class="delivery-overview__stats">
          <li v-for="stat in overviewStats" :key="stat.label" class="delivery-overview__stat">
            <span class="delivery-overview__icon" :class="'delivery-overview__icon--' + stat.tone"><v-icon small aria-hidden="true">{{ stat.icon }}</v-icon></span>
            <div>
              <strong>{{ operator.missionsLoaded ? stat.value : '—' }}</strong>
              <span class="delivery-overview__label">{{ stat.label }}</span>
            </div>
          </li>
        </ul>
      </section>
      <v-tabs v-model="tab" show-arrows class="delivery-tabs" aria-label="Tâches de livraison">
        <v-tab v-for="item in visibleTabs" :key="item.value"><v-icon left small>{{ item.icon }}</v-icon>{{ item.text }}</v-tab>
      </v-tabs>
      <div class="delivery-panel" :class="{ 'delivery-panel--dispatch': tab === 0 }">
        <v-alert v-if="error" type="error" text role="alert" :class="{ 'ma-3': tab === 0 }">{{ error }}</v-alert>
        <DeliveryDispatch v-show="tab === 0" :key="`dispatch:${actorKey}`" @edit="startDeliveryEdit" />
        <DeliveryCashRemittances v-show="tab === 1" :key="`cash:${actorKey}`" />
        <DeliverySettings v-if="admin" v-show="tab === 2" :key="`settings:${actorKey}`" />
      </div>
      <DeliveryOrderEdit v-if="deliveryToEdit" ref="deliveryOrderEdit" :key="deliveryToEdit.id"
                         :delivery="deliveryToEdit" @close="closeDeliveryEdit" @saved="deliveryEditSaved" />
    </template>
    <v-skeleton-loader v-else-if="authorized" type="list-item, table-tbody" aria-label="Chargement des livraisons" />
  </v-container>
</template>

<script>
import DeliveryDispatch from '@/components/delivery/DeliveryDispatch.vue'
import DeliveryOrderEdit from '@/components/delivery/DeliveryOrderEdit.vue'
import DeliveryCashRemittances from '@/components/delivery/DeliveryCashRemittances.vue'
import DeliverySettings from '@/components/delivery/DeliverySettings.vue'
import { operatorIdentity } from '@/store/delivery'
const { canEditDeliveryOrder, groupDeliveryMissions } = require('@/helpers/deliveryPresentation')
const { isDeliveryAdmin, canOperateDelivery } = require('@/helpers/staffRoles')

export default {
  components: { DeliveryDispatch, DeliveryOrderEdit, DeliveryCashRemittances, DeliverySettings },
  beforeRouteLeave(to, from, next) { next(this.$refs.deliveryOrderEdit?.editLocked ? false : undefined) },
  beforeRouteUpdate(to, from, next) { next(this.$refs.deliveryOrderEdit?.editLocked ? false : undefined) },
  middleware: ['auth', 'delivery'],
  data: () => ({ tab: 0, deliveryToEdit: null, deliveryEditLinkError: '', tabs: [
    { value: 'missions', text: 'Commandes à livrer', icon: 'mdi-bike-fast' },
    { value: 'cash', text: 'Remise d’espèces', icon: 'mdi-cash-multiple' },
    { value: 'settings', text: 'Réglages de livraison', icon: 'mdi-tune-variant' },
  ] }),
  computed: {
    operator() { return this.$store.state.delivery.operator },
    missionGroups() { return groupDeliveryMissions(this.operator.missions) },
    overviewStatus() {
      if (!this.operator.missionsLoaded) return this.operator.error ? 'Aperçu indisponible' : 'Chargement des livraisons…'
      const active = this.missionGroups.operational.length
      return active > 1 ? `${active} livraisons actives` : `${active} livraison active`
    },
    overviewStats() {
      const { unassigned, ongoing, issue, closed } = this.missionGroups
      return [
        { label: 'À attribuer', value: unassigned.length, icon: 'mdi-account-plus-outline', tone: 'warning' },
        { label: 'En cours', value: ongoing.length, icon: 'mdi-bike-fast', tone: 'primary' },
        { label: 'À résoudre', value: issue.length, icon: 'mdi-alert-circle-outline', tone: 'danger' },
        { label: 'Livrées récemment', value: closed.filter(row => row.deliveryStatus === 'delivered').length, icon: 'mdi-check-circle-outline', tone: 'success' },
      ]
    },
    admin() { return isDeliveryAdmin(this.$store.state.users.user) },
    visibleTabs() { return this.admin ? this.tabs : this.tabs.slice(0, 2) },
    actorKey() { return operatorIdentity(this.$store.state) },
    authorized() { return this.$store.state.authenticated !== false && canOperateDelivery(this.$store.state.users.user) },
    scopeReady() { return this.authorized && this.operator.identity === this.actorKey },
    error() { return this.deliveryEditLinkError || this.operator.error },
  },
  watch: {
    actorKey() { this.tab = 0; this.deliveryToEdit = null; this.refresh() },
    '$route.query.deliveryEdit'() { this.openLinkedDeliveryEdit() },
  },
  mounted() { this.refresh() },
  methods: {
    startDeliveryEdit(delivery) {
      if (!this.scopeReady || this.$refs.deliveryOrderEdit?.editLocked ||
          !canEditDeliveryOrder(this.$store.state.users.user, delivery)) return false
      this.tab = 0
      this.deliveryEditLinkError = ''
      this.deliveryToEdit = delivery
      return true
    },
    async openLinkedDeliveryEdit() {
      this.deliveryEditLinkError = ''
      const id = this.$route?.query?.deliveryEdit
      if (!this.scopeReady || typeof id !== 'string' || !/^[1-9]\d*$/.test(id)) return
      const identity = this.actorKey
      const delivery = await this.$store.dispatch('delivery/operatorLoad', { resource: 'detail', deliveryId: id }).catch(() => null)
      if (this._isDestroyed || identity !== this.actorKey || id !== this.$route?.query?.deliveryEdit) return
      if (!this.startDeliveryEdit(delivery)) this.deliveryEditLinkError = 'Cette livraison ne peut plus être modifiée.'
    },
    closeDeliveryEdit() {
      this.deliveryToEdit = null
      if (this.$route?.query?.deliveryEdit !== undefined) {
        const query = { ...this.$route.query }
        delete query.deliveryEdit
        this.$router.replace({ query }).catch(() => {})
      }
    },
    async deliveryEditSaved() {
      this.closeDeliveryEdit()
      await this.$store.dispatch('delivery/operatorLoad', { resource: 'missions' })
    },
    async refresh() {
      const identity = this.actorKey
      await this.$store.dispatch('delivery/operatorInitialize')
      if (identity !== this.actorKey || this._isDestroyed) return
      if (!this.authorized) return this.$router.replace('/login')
      for (const resource of ['missions', 'couriers', 'holders', ...(this.admin ? ['settings'] : [])]) {
        if (identity !== this.actorKey || this._isDestroyed) return
        await this.$store.dispatch('delivery/operatorLoad', { resource })
      }
      if (identity === this.actorKey && !this._isDestroyed) await this.openLinkedDeliveryEdit()
    },
  },
}
</script>

<style scoped>
.delivery-workspace { padding: var(--se-space-5); color: var(--se-color-text); }
.delivery-overview {
  display: flex;
  flex-wrap: wrap;
  align-items: stretch;
  gap: var(--se-space-3);
  margin-bottom: var(--se-space-5);
}
.delivery-overview__lead, .delivery-overview__stat {
  display: flex;
  align-items: center;
  min-width: 0;
  min-height: 76px;
  gap: var(--se-space-3);
  padding: var(--se-space-3);
  border: 1px solid var(--se-color-border);
  border-radius: var(--se-radius-md);
  background: var(--se-color-surface);
}
.delivery-overview__lead { flex: 1 1 240px; padding-inline: var(--se-space-4); }
.delivery-overview__lead h2 { font-size: var(--se-font-title-sm); line-height: var(--se-line-tight); }
.delivery-overview__lead p { margin: var(--se-space-1) 0 0; color: var(--se-color-text-muted); font-size: var(--se-font-small); }
.delivery-overview .delivery-overview__stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  flex: 3 1 570px;
  min-width: 0;
  gap: var(--se-space-2);
  padding: 0;
  list-style: none;
}
.delivery-overview__icon {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 36px;
  height: 36px;
  border-radius: var(--se-radius-lg);
}
.delivery-overview__lead .delivery-overview__icon { width: 46px; height: 46px; }
.delivery-overview__icon--primary { background: var(--se-color-primary-soft); color: var(--se-color-primary-hover); }
.delivery-overview__icon--warning { background: var(--se-color-warning-soft); color: var(--se-color-warning-ink); }
.delivery-overview__icon--danger { background: var(--se-color-danger-soft); color: var(--se-color-danger); }
.delivery-overview__icon--success { background: var(--se-color-success-soft); color: var(--se-color-success-ink); }
.delivery-overview__icon .v-icon { color: currentColor; }
.delivery-overview__stat strong { display: block; font-size: var(--se-font-title); font-variant-numeric: tabular-nums; line-height: var(--se-line-tight); }
.delivery-overview__label { display: block; margin-top: var(--se-space-1); color: var(--se-color-text-muted); font-size: var(--se-font-caption); font-weight: var(--se-weight-semibold); }
@media (max-width: 700px) {
  .delivery-overview .delivery-overview__stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .delivery-overview__stat { min-height: 64px; gap: var(--se-space-2); }
}
.delivery-tabs { border: 1px solid var(--se-color-border); border-radius: var(--se-radius-md) var(--se-radius-md) 0 0; overflow: hidden; }
.delivery-panel { min-width: 0; padding: 20px; border: 1px solid var(--se-color-border); border-top: 0; border-radius: 0 0 var(--se-radius-md) var(--se-radius-md); background: var(--se-color-surface); }
.delivery-workspace ::v-deep .v-btn { min-height: 44px; letter-spacing: 0; }
.delivery-workspace ::v-deep .v-btn--icon { width: 44px; height: 44px; }
.delivery-workspace ::v-deep .v-tab { min-height: 48px; letter-spacing: 0; text-transform: none; font-weight: 600; }
.delivery-workspace ::v-deep td { font-variant-numeric: tabular-nums; }
.delivery-workspace ::v-deep .v-card { border-radius: 8px; }
.delivery-workspace ::v-deep .v-card__title { font-size: 1.25rem; overflow-wrap: anywhere; }
@media (max-width: 599px) {
  .delivery-panel:not(.delivery-panel--dispatch) { padding: 12px; }
  .delivery-tabs ::v-deep .v-slide-group__content { flex-basis: 100%; transform: none !important; }
  .delivery-tabs ::v-deep .v-slide-group__prev,
  .delivery-tabs ::v-deep .v-slide-group__next,
  .delivery-tabs ::v-deep .v-tab .v-icon { display: none; }
  .delivery-tabs ::v-deep .v-tab { flex: 1 1 0; min-width: 0; padding: 6px 4px; text-align: center; white-space: normal; line-height: 1.25; }
}
@media (max-width: 560px) {
  .delivery-workspace { padding: var(--se-space-3); }
}
.delivery-panel--dispatch { padding: 0; }
</style>
