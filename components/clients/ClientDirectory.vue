<template>
  <section class="client-directory" aria-label="Annuaire clients">
    <dl class="client-summary" aria-label="Indicateurs clients">
      <div v-for="metric in metrics" :key="metric.label" class="client-metric" :class="'client-metric--' + metric.tone">
        <dt><v-icon aria-hidden="true">{{ metric.icon }}</v-icon>{{ metric.label }}</dt>
        <dd>{{ metric.value }}</dd>
      </div>
    </dl>
    <v-alert v-if="directory.errors.list" type="error" text role="alert">{{ directory.errors.list }}<v-btn text class="text-none" @click="load">Réessayer</v-btn></v-alert>
    <v-alert v-if="directory.errors.export" type="error" text>{{ directory.errors.export }}</v-alert>
    <v-card outlined light class="client-directory-card">
      <div class="client-directory-toolbar">
        <div class="client-directory-search">
          <v-text-field ref="searchField" v-model="search" outlined dense hide-details clearable autocomplete="off" aria-label="Rechercher un client"
                        aria-keyshortcuts="/" placeholder="Rechercher un nom, un numéro, un e-mail ou une carte" prepend-inner-icon="mdi-magnify"
                        class="se-search-field" @keydown.enter="submitSearch">
            <template #append><kbd aria-hidden="true" class="client-search-key" title="Raccourci de recherche">/</kbd></template>
          </v-text-field>
        </div>
        <div class="client-directory-actions">
          <v-btn outlined color="primary" class="text-none" :disabled="!directory.total" :loading="directory.loading.export" @click="downloadCsv"><v-icon left small>mdi-download</v-icon>Télécharger CSV</v-btn>
          <v-btn color="primary" depressed class="text-none" @click="createDialog = true"><v-icon left small>mdi-account-plus-outline</v-icon>Créer un client</v-btn>
        </div>
      </div>
      <div class="client-directory-filters">
        <div class="client-filter-options" role="group" aria-label="Filtrer les clients">
          <button v-for="option in filters" :key="option.value" class="client-filter" type="button" :aria-pressed="String(filter === option.value)" @click="filter = option.value">{{ option.text }}</button>
        </div>
        <span v-if="hasFilters && settledSearch" class="client-result-count" role="status">{{ directory.total }} {{ directory.total === 1 ? 'résultat' : 'résultats' }}</span>
      </div>
      <v-data-table class="client-directory-table" :headers="headers" :items="directory.items" item-key="id" :server-items-length="directory.total" :options.sync="options" :header-props="{ sortByText: 'Trier par' }"
        :loading="directory.loading.list" :footer-props="footer"
        loading-text="Chargement des clients…" @click:row="openClient">
        <template #no-data>
          <div class="client-directory-empty">
            <v-icon aria-hidden="true">{{ hasFilters ? 'mdi-magnify' : 'mdi-account-multiple-outline' }}</v-icon>
            <p>{{ hasFilters ? 'Aucun client ne correspond à ces critères.' : 'Aucun client enregistré.' }}</p>
            <v-btn v-if="hasFilters" color="primary" text class="text-none" @click="resetFilters">Effacer les filtres</v-btn>
          </div>
        </template>
        <template #[`item.name`]="{ item }">
          <div class="client-identity">
            <span class="client-avatar" aria-hidden="true">
              <span v-if="item.name">{{ initials(item.name) }}</span>
              <v-icon v-else small>mdi-account-outline</v-icon>
            </span>
            <div class="client-identity-text">
              <div class="client-name-row">
                <button type="button" class="client-name" @click.stop="openClient(item)">{{ item.name || 'Client sans nom' }}</button>
                <span v-if="item.verified" class="client-source client-source--verified">Compte vérifié</span>
                <span v-else-if="item.source === 'historical'" class="client-source">Historique</span>
              </div>
              <div v-if="item.phone || item.email" class="client-contact">
                <a v-if="item.phone" :href="`tel:${item.phone}`" @click.stop>{{ item.phone }}</a>
                <span v-if="item.email">{{ item.email }}</span>
              </div>
            </div>
          </div>
        </template>
        <template #[`item.orderCount`]="{ item }"><span class="client-number">{{ item.orderCount }}</span></template>
        <template #[`item.totalSpent`]="{ item }"><strong class="client-number">{{ formatCurrency(item.totalSpent) }}</strong></template>
        <template #[`item.averageSpent`]="{ item }"><span class="client-number">{{ formatCurrency(item.averageSpent) }}</span></template>
        <template #[`item.lastOrderAt`]="{ item }">{{ item.lastVisitLabel }}</template>
        <template #[`item.loyalty`]="{ item }">
          <template v-if="item.loyalty">
            <strong class="client-points">{{ item.loyalty.available }} {{ item.loyalty.available === 1 ? 'point' : 'points' }}</strong>
            <div v-if="item.loyalty.cardPending" class="client-loyalty-note">Sans carte</div>
            <div v-else-if="item.loyalty.reserved" class="client-loyalty-note">{{ item.loyalty.reserved }} réservés</div>
          </template>
          <span v-else class="client-loyalty-note">Sans carte</span>
        </template>
        <template #[`item.actions`]="{ item }">
          <v-btn text color="primary" class="client-row-action text-none" @click.stop="openClient(item)">Consulter<v-icon right small>mdi-chevron-right</v-icon></v-btn>
        </template>
      </v-data-table>
    </v-card>
    <ClientDetail :id="selectedId || ''" :value="Boolean(selectedId)" @input="!$event && (selectedId = null)" @updated="load" @notify="notifyMember" />
    <ClientCreateDialog v-if="createDialog" v-model="createDialog" @saved="openCreatedClient" />
  </section>
</template>
<script>
import price from '@/helpers/price'
import ClientDetail from '@/components/clients/ClientDetail.vue'
import ClientCreateDialog from '@/components/clients/ClientCreateDialog.vue'
export default {
  components: { ClientDetail, ClientCreateDialog },
  mixins: [price],
  data() {
    const query = this.$store.state.clients.query
    return { search: query.q, filter: query.filter, selectedId: null, createDialog: false, searchTimer: null,
      options: { page: query.page, itemsPerPage: query.pageSize, sortBy: [query.sortBy], sortDesc: [query.sortDesc] },
      footer: { 'items-per-page-options': [10, 25, 50, 100], 'items-per-page-text': 'Clients par page', 'page-text': '{0}–{1} sur {2}' } }
  },
  computed: {
    directory() { return this.$store.state.clients },
    staffScope() { return JSON.stringify(this.$store.state.users.user) },
    searchText() { return (this.search || '').trim() },
    hasFilters() { return this.searchText !== '' || this.filter !== 'all' },
    settledSearch() {
      return !this.directory.loading.list && !this.directory.errors.list
        && this.directory.query.q === this.searchText && this.directory.query.filter === this.filter
    },
    metrics() {
      const data = this.directory.metrics
      return [
        { icon: 'mdi-account-multiple-outline', tone: 'primary', label: 'Nombre de clients', value: data.clientCount ?? '—' },
        { icon: 'mdi-phone-check-outline', tone: 'success', label: 'Commandes avec / sans numéro', value: data.ordersWithPhone == null ? '—' : `${data.ordersWithPhone} / ${data.ordersWithoutPhone}` },
        { icon: 'mdi-account-clock-outline', tone: 'warning', label: 'Clients inactifs depuis 30 jours', value: data.inactiveOver30Days ?? '—' },
        { icon: 'mdi-repeat', tone: 'purple', label: 'Taux de retour', value: data.returnRate == null ? '—' : `${data.returnRate} %` },
      ]
    },
    filters() {
      return [{ text: 'Tous les clients', value: 'all' },
        ...(this.directory.capabilities.manageLoyalty ? [{ text: 'Avec carte', value: 'members' }, { text: 'Sans carte', value: 'nonmembers' }, { text: 'À rapprocher', value: 'unmatched' }] : []),
        { text: 'Inactifs depuis 30 jours', value: 'inactive' }]
    },
    headers() {
      return [{ text: 'Client', value: 'name' }, { text: 'Commandes', value: 'orderCount', align: 'right' }, { text: 'Total dépensé', value: 'totalSpent', align: 'right' },
        { text: 'Panier moyen', value: 'averageSpent', align: 'right' }, { text: 'Dernière visite', value: 'lastOrderAt' },
        ...(this.directory.capabilities.manageLoyalty ? [{ text: 'Fidélité', value: 'loyalty', sortable: false }] : []),
        { text: '', value: 'actions', align: 'right', sortable: false }]
    },
  },
  watch: {
    search() {
      clearTimeout(this.searchTimer)
      if (this.searchText !== this.directory.query.q) this.searchTimer = setTimeout(() => this.firstPage(), 300)
    },
    filter() {
      clearTimeout(this.searchTimer)
      if (this.filter !== this.directory.query.filter || this.searchText !== this.directory.query.q) this.firstPage()
    },
    options: { deep: true, handler() { this.load() } },
    staffScope() { clearTimeout(this.searchTimer); this.selectedId = null; this.createDialog = false; this.search = ''; this.filter = 'all'; this.firstPage() },
  },
  mounted() { window.addEventListener('keydown', this.handleSearchShortcut); this.load() },
  activated() {
    window.addEventListener('keydown', this.handleSearchShortcut)
    if (this.directory.query.q !== this.searchText || this.directory.query.filter !== this.filter) this.firstPage()
  },
  deactivated() { this.stopSearch(); this.selectedId = null; this.createDialog = false; this.$store.dispatch('clients/clearDetail') },
  beforeDestroy() { this.stopSearch(); this.$store.dispatch('clients/clearDetail') },
  methods: {
    async notifyMember(member) { this.selectedId = null; await this.$nextTick(); this.$emit('notify', member) },
    firstPage() { if (this.options.page === 1) this.load(); else this.options = { ...this.options, page: 1 } },
    load() { return this.$store.dispatch('clients/load', { q: this.searchText, filter: this.filter, page: this.options.page,
      pageSize: this.options.itemsPerPage, sortBy: this.options.sortBy[0] || 'lastOrderAt', sortDesc: this.options.sortDesc[0] ?? true }) },
    stopSearch() {
      clearTimeout(this.searchTimer)
      if (typeof window !== 'undefined') window.removeEventListener('keydown', this.handleSearchShortcut)
    },
    handleSearchShortcut(event) {
      if (event.key !== '/' || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || this.selectedId || this.createDialog
        || event.target?.closest?.('input, textarea, select, [contenteditable], [role="combobox"], [role="dialog"]')) return
      event.preventDefault()
      this.$refs.searchField?.focus()
    },
    submitSearch(event) {
      if (event?.isComposing) return
      event?.preventDefault()
      clearTimeout(this.searchTimer)
      if (this.searchText && this.settledSearch && this.directory.total === 1 && this.directory.items.length === 1) {
        this.openClient(this.directory.items[0])
      } else if (!this.directory.loading.list || this.directory.query.q !== this.searchText) {
        this.firstPage()
      }
    },
    async resetFilters() {
      this.search = ''
      this.filter = 'all'
      this.firstPage()
      await this.$nextTick()
      this.$refs.searchField?.focus()
    },
    initials(name) {
      const words = name.trim().split(/\s+/)
      return (words.length > 1 ? [words[0], words[words.length - 1]] : words)
        .map(word => Array.from(word)[0] || '').join('').toLocaleUpperCase('fr-FR')
    },
    openClient(item) { this.selectedId = item.id },
    openCreatedClient(client) { this.createDialog = false; this.openClient(client); this.load() },
    async downloadCsv() {
      const csv = await this.$store.dispatch('clients/exportCsv')
      if (typeof csv !== 'string' || this._isDestroyed) return
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }))
      const link = document.createElement('a')
      link.href = url; link.download = 'clients-fidelite.csv'; document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url)
    },
  },
}
</script>
<style scoped>
.client-directory {
  --directory-padding: var(--se-space-5);
  --directory-accent: var(--se-color-primary-hover);
}
.client-directory .client-summary {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  margin: 0 0 var(--se-space-4);
  border: 1px solid var(--se-color-border);
  border-radius: var(--se-radius-lg);
  background: var(--se-color-surface);
  color: var(--se-color-text);
}
.client-metric {
  --metric-icon-size: 36px;
  position: relative;
  min-width: 0;
  padding: var(--se-space-3) var(--directory-padding);
  padding-left: calc(var(--directory-padding) + var(--metric-icon-size) + var(--se-space-3));
}
.client-metric + .client-metric { border-left: 1px solid var(--se-color-border-soft); }
.client-metric dt { color: var(--se-color-text-muted); font-size: var(--se-font-caption); line-height: var(--se-line-body); }
.client-metric dd {
  margin-top: var(--se-space-1);
  color: var(--se-color-text);
  font-size: var(--se-font-title);
  font-weight: var(--se-weight-semibold);
  font-variant-numeric: tabular-nums;
  line-height: var(--se-line-tight);
}
.client-metric .v-icon {
  position: absolute;
  left: var(--directory-padding);
  top: 50%;
  transform: translateY(-50%);
  width: var(--metric-icon-size);
  height: var(--metric-icon-size);
  border-radius: var(--se-radius-md);
  background: var(--metric-bg);
  color: var(--metric-ink);
  font-size: var(--se-font-title);
}
.client-metric--primary { --metric-bg: var(--se-color-primary-soft); --metric-ink: var(--directory-accent); }
.client-metric--success { --metric-bg: var(--se-color-success-soft); --metric-ink: var(--se-color-success-ink); }
.client-metric--warning { --metric-bg: var(--se-color-warning-soft); --metric-ink: var(--se-color-warning-ink); }
.client-metric--purple { --metric-bg: var(--se-color-brand-purple-soft); --metric-ink: var(--se-color-brand-purple); }
.client-directory .client-directory-card {
  border-color: var(--se-color-border);
  border-radius: var(--se-radius-lg);
}
.client-directory-toolbar, .client-directory-actions, .client-directory-filters, .client-filter-options {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--se-space-3);
}
.client-directory-toolbar { padding: var(--se-space-4) var(--directory-padding) var(--se-space-3); }
.client-directory-search { flex: 1 1 300px; min-width: 0; max-width: 580px; }
.client-directory-search > .se-search-field { width: 100%; max-width: none; min-width: 0; }
.client-directory-search kbd.client-search-key {
  display: grid;
  place-items: center;
  min-width: 22px;
  height: 22px;
  margin: 0 var(--se-space-1);
  border: 1px solid var(--se-color-border);
  border-radius: var(--se-radius-sm);
  background: var(--se-color-surface-muted);
  color: var(--se-color-text-body);
  box-shadow: none;
  font: inherit;
  font-size: var(--se-font-caption);
}
.client-directory-actions { margin-left: auto; }
.client-directory-actions .v-btn, .client-row-action.v-btn { min-height: var(--se-touch-target); letter-spacing: normal; }
.client-directory-filters {
  justify-content: space-between;
  padding: 0 var(--directory-padding) var(--se-space-3);
  border-bottom: 1px solid var(--se-color-border-soft);
}
.client-filter-options { gap: var(--se-space-2); }
.client-filter {
  min-height: 36px;
  padding: var(--se-space-1) var(--se-space-3);
  border: 1px solid var(--se-color-border);
  border-radius: var(--se-radius-pill);
  background: var(--se-color-surface);
  color: var(--se-color-text-body);
  font-size: var(--se-font-meta);
  font-weight: var(--se-weight-medium);
}
.client-filter:hover { background: var(--se-color-surface-muted); border-color: var(--directory-accent); }
.client-filter[aria-pressed='true'] {
  border-color: transparent;
  background: var(--se-color-primary-soft);
  color: var(--directory-accent);
  font-weight: var(--se-weight-semibold);
}
.client-filter:focus-visible, .client-name:focus-visible, .client-contact a:focus-visible, .client-row-action:focus-visible {
  outline: 2px solid var(--directory-accent);
  outline-offset: 2px;
}
.client-result-count { color: var(--se-color-text-muted); font-size: var(--se-font-meta); font-variant-numeric: tabular-nums; }
.client-directory-table ::v-deep .v-data-table-header { background: var(--se-color-surface-muted); }
.client-directory-table ::v-deep .v-data-table-header th { color: var(--se-color-text-body) !important; }
.client-directory-table ::v-deep tbody tr:hover { background: var(--se-color-surface-muted) !important; }
.client-directory-table ::v-deep .v-data-footer { min-height: var(--se-touch-target); }
.client-identity {
  display: flex;
  align-items: center;
  gap: var(--se-space-3);
  max-width: 460px;
  padding: var(--se-space-3) 0;
  text-align: left;
}
.client-avatar {
  display: grid;
  place-items: center;
  flex: 0 0 38px;
  height: 38px;
  border-radius: var(--se-radius-md);
  background: var(--se-color-primary-soft);
  color: var(--directory-accent);
  font-size: var(--se-font-meta);
  font-weight: var(--se-weight-semibold);
}
.client-avatar .v-icon { color: inherit; }
.client-identity-text { min-width: 0; }
.client-name-row, .client-contact { display: flex; flex-wrap: wrap; align-items: center; gap: 0 var(--se-space-2); }
.client-name {
  min-height: 26px;
  color: var(--se-color-text);
  text-align: left;
  font-weight: var(--se-weight-semibold);
  overflow-wrap: anywhere;
}
.client-name:hover, .client-contact a:hover { color: var(--directory-accent); text-decoration: underline; }
.client-contact {
  color: var(--se-color-text-muted);
  font-size: var(--se-font-caption);
  overflow-wrap: anywhere;
}
.client-contact a { color: var(--directory-accent); min-height: 24px; display: inline-flex; align-items: center; text-underline-offset: 2px; }
.client-source {
  padding: 1px var(--se-space-2);
  border-radius: var(--se-radius-pill);
  background: var(--se-color-bg);
  color: var(--se-color-text-body);
  font-size: var(--se-font-caption);
  white-space: nowrap;
}
.client-source--verified { background: var(--se-color-success-soft); color: var(--se-color-success-ink); }
.client-number, .client-points { font-variant-numeric: tabular-nums; white-space: nowrap; }
.client-points { color: var(--se-color-brand-purple); }
.client-loyalty-note { color: var(--se-color-text-muted); font-size: var(--se-font-caption); }
.client-directory-empty { padding: var(--se-space-6) var(--directory-padding); color: var(--se-color-text-muted); }
.client-directory-empty > .v-icon { color: var(--directory-accent); }
.client-directory-empty p { margin: var(--se-space-2) 0 0; }
.client-directory-empty .v-btn { margin-top: var(--se-space-2); }
@media (max-width: 1050px) {
  .client-directory .client-summary { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .client-metric:nth-child(odd) { border-left: 0; }
  .client-metric:nth-child(n+3) { border-top: 1px solid var(--se-color-border-soft); }
}
@media (max-width: 600px) {
  .client-directory { --directory-padding: var(--se-space-3); }
  .client-metric { --metric-icon-size: 30px; }
  .client-directory-search { flex-basis: 100%; }
  .client-directory-search kbd.client-search-key { display: none; }
}
</style>
