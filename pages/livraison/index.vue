<template>
  <v-container fluid class="delivery-workspace">
    <header class="delivery-heading">
      <h1>Livraison</h1>
      <v-btn outlined class="se-order-action text-none" :loading="busy" @click="refresh">Actualiser <v-icon small right>mdi-refresh</v-icon></v-btn>
    </header>
    <template v-if="scopeReady">
      <v-tabs v-model="tab" show-arrows class="delivery-tabs" aria-label="Tâches de livraison">
        <v-tab v-for="item in visibleTabs" :key="item.value"><v-icon left small>{{ item.icon }}</v-icon>{{ item.text }}</v-tab>
      </v-tabs>
      <div class="delivery-panel" :class="{ 'delivery-panel--dispatch': tab === 0 }">
        <v-alert v-if="error" type="error" text role="alert" :class="{ 'ma-3': tab === 0 }">{{ error }}</v-alert>
        <DeliveryDispatch v-show="tab === 0" :key="`dispatch:${actorKey}`" />
        <DeliveryCashRemittances v-show="tab === 1" :key="`cash:${actorKey}`" />
        <DeliverySettings v-if="admin" v-show="tab === 2" :key="`settings:${actorKey}`" />
      </div>
    </template>
    <v-skeleton-loader v-else-if="authorized" type="list-item, table-tbody" aria-label="Chargement des livraisons" />
  </v-container>
</template>

<script>
import DeliveryDispatch from '@/components/delivery/DeliveryDispatch.vue'
import DeliveryCashRemittances from '@/components/delivery/DeliveryCashRemittances.vue'
import DeliverySettings from '@/components/delivery/DeliverySettings.vue'
import { operatorIdentity } from '@/store/delivery'
const { isDeliveryAdmin, canOperateDelivery } = require('@/helpers/staffRoles')

export default {
  components: { DeliveryDispatch, DeliveryCashRemittances, DeliverySettings },
  middleware: ['auth', 'delivery'],
  data: () => ({ tab: 0, tabs: [
    { value: 'missions', text: 'Commandes à livrer', icon: 'mdi-bike-fast' },
    { value: 'cash', text: 'Remise d’espèces', icon: 'mdi-cash-multiple' },
    { value: 'settings', text: 'Réglages de livraison', icon: 'mdi-tune-variant' },
  ] }),
  computed: {
    admin() { return isDeliveryAdmin(this.$store.state.users.user) },
    visibleTabs() { return this.admin ? this.tabs : this.tabs.slice(0, 2) },
    actorKey() { return operatorIdentity(this.$store.state) },
    authorized() { return this.$store.state.authenticated !== false && canOperateDelivery(this.$store.state.users.user) },
    scopeReady() { return this.authorized && this.$store.state.delivery.operator.identity === this.actorKey },
    error() { return this.$store.state.delivery.operator.error },
    busy() { return this.$store.state.delivery.operator.loading > 0 },
  },
  watch: { actorKey() { this.tab = 0; this.refresh() } },
  mounted() { this.refresh() },
  methods: {
    async refresh() {
      const identity = this.actorKey
      await this.$store.dispatch('delivery/operatorInitialize')
      if (identity !== this.actorKey || this._isDestroyed) return
      if (!this.authorized) return this.$router.replace('/login')
      for (const resource of ['missions', 'couriers', 'holders', ...(this.admin ? ['settings'] : [])]) {
        if (identity !== this.actorKey || this._isDestroyed) return
        await this.$store.dispatch('delivery/operatorLoad', { resource })
      }
    },
  },
}
</script>

<style scoped>
.delivery-workspace { padding: var(--se-space-5); color: var(--se-color-text); }
.delivery-heading { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 20px; }
.delivery-heading h1 { font-size: var(--se-font-display); font-weight: var(--se-weight-bold); line-height: var(--se-line-tight); }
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
