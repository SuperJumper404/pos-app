<template>
  <v-container fluid class="clients-page pa-5">
    <h1 class="d-sr-only">Clients</h1>
    <v-tabs v-if="isAdmin" v-model="tab" class="clients-page__tabs mb-5" aria-label="Gestion des clients" show-arrows>
      <v-tab v-for="section in tabs" :id="'clients-tab-' + section.key" :key="section.key" class="text-none" aria-controls="clients-tab-panel">
        <v-icon small left aria-hidden="true">{{ section.icon }}</v-icon>{{ section.label }}
      </v-tab>
    </v-tabs>
    <div id="clients-tab-panel" :role="isAdmin ? 'tabpanel' : null" :aria-labelledby="isAdmin ? 'clients-tab-' + activeTab.key : null">
      <keep-alive>
        <ClientDirectory v-if="tab === 0 || !isAdmin" :key="`clients-${staffScope}`" @notify="notifyMember" />
        <LoyaltyProgram v-else :key="`programme-${staffScope}`" :section="activeTab.key" :recipient="campaignRecipient" @clear-recipient="campaignRecipient = null" />
      </keep-alive>
    </div>
  </v-container>
</template>
<script>
import ClientDirectory from '@/components/clients/ClientDirectory.vue'
import LoyaltyProgram from '@/components/loyalty/LoyaltyProgram.vue'
const { isDeliveryAdmin } = require('@/helpers/staffRoles')
const tabs = [
  { key: 'clients', label: 'Clients', icon: 'mdi-account-multiple-outline' },
  { key: 'programme', label: 'Fidélité', icon: 'mdi-star-outline' },
  { key: 'wallet', label: 'Carte Wallet', icon: 'mdi-card-account-details-outline' },
  { key: 'notifications', label: 'Notifications', icon: 'mdi-bell-outline' },
]
export default {
  components: { ClientDirectory, LoyaltyProgram },
  middleware: 'auth',
  data: () => ({ tabs, tab: 0, campaignRecipient: null }),
  computed: {
    isAdmin() { return isDeliveryAdmin(this.$store.state.users.user) },
    activeTab() { return tabs[this.tab] || tabs[0] },
    staffScope() { return JSON.stringify(this.$store.state.users.user) },
  },
  watch: {
    '$route.query.tab': {
      immediate: true,
      handler(value) {
        this.tab = this.isAdmin ? Math.max(0, tabs.findIndex(section => section.key === value)) : 0
      },
    },
    tab(value) {
      const next = value > 0 ? tabs[value]?.key : undefined
      if (this.$router && this.$route.query.tab !== next) {
        const query = { ...this.$route.query }
        if (next) query.tab = next
        else delete query.tab
        this.$router.replace({ query }).catch(() => {})
      }
    },
    staffScope() { this.$store.dispatch('clients/reset'); this.$store.dispatch('loyalty/reset'); this.tab = 0; this.campaignRecipient = null },
  },
  beforeDestroy() { this.$store.dispatch('clients/reset'); this.$store.dispatch('loyalty/reset') },
  methods: {
    notifyMember(member) {
      if (!this.isAdmin) return
      this.campaignRecipient = member
      this.tab = tabs.findIndex(section => section.key === 'notifications')
    },
  },
}
</script>
<style scoped>
.clients-page { background: var(--se-color-analytics-bg, #f7f9fc); min-height: 100%; }
.clients-page__tabs { border-bottom: 1px solid var(--se-color-border); }
@media (max-width: 600px) {
  .clients-page__tabs ::v-deep .v-tab { min-width: 0; padding-inline: var(--se-space-2); white-space: nowrap; letter-spacing: normal; font-size: var(--se-font-caption); }
  .clients-page__tabs ::v-deep .v-tab .v-icon { display: none; }
}
</style>
