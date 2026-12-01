<template>
  <v-dialog :value="value" :fullscreen="$vuetify.breakpoint.xsOnly" scrollable max-width="880" @input="$emit('input', $event)">
    <v-card class="client-detail se-modal" role="dialog" aria-labelledby="client-detail-name" aria-modal="true">
      <header class="client-detail-header">
        <div class="client-detail-identity">
          <div class="client-detail-name">
            <h2 id="client-detail-name" class="se-modal-heading">{{ client && client.name || 'Fiche client' }}</h2>
            <span v-if="client && client.verified" class="client-detail-status client-detail-status--verified">
              <v-icon small aria-hidden="true">mdi-check-decagram-outline</v-icon>Compte vérifié
            </span>
            <span v-else-if="client && client.source === 'historical'" class="client-detail-status">Contact historique</span>
          </div>
          <div v-if="client && (client.phone || client.email)" class="client-detail-contact">
            <a v-if="client.phone" :href="`tel:${client.phone}`" class="client-detail-phone">
              <v-icon small aria-hidden="true">mdi-phone-outline</v-icon><span>{{ client.phone }}</span>
            </a>
            <a v-if="client.email" :href="`mailto:${client.email}`" class="client-detail-email">
              <v-icon small aria-hidden="true">mdi-email-outline</v-icon><span>{{ client.email }}</span>
            </a>
          </div>
        </div>
        <v-btn icon class="client-detail-close" aria-label="Fermer la fiche client" @click="$emit('input', false)">
          <v-icon aria-hidden="true">mdi-close</v-icon>
        </v-btn>
      </header>
      <v-card-text class="client-detail-body pa-0" :aria-busy="Boolean(directory.loading.detail)">
        <div v-if="directory.loading.detail || directory.errors.detail" class="client-detail-panel">
          <v-alert v-if="directory.errors.detail" type="error" text>{{ directory.errors.detail }}<v-btn text class="text-none" @click="load">Réessayer</v-btn></v-alert>
          <v-skeleton-loader v-if="directory.loading.detail" type="article, table" />
        </div>
        <template v-else-if="client">
          <div class="client-detail-overview">
            <dl class="client-detail-metrics" aria-label="Résumé des achats">
              <div><dt>Commandes</dt><dd>{{ client.orderCount }}</dd></div>
              <div><dt>Total dépensé</dt><dd>{{ formatCurrency(client.totalSpent) }}</dd></div>
              <div><dt>Panier moyen</dt><dd>{{ formatCurrency(client.averageSpent) }}</dd></div>
              <div><dt>Dernière visite</dt><dd>{{ client.lastVisitLabel || '—' }}</dd></div>
            </dl>
            <v-btn v-if="directory.capabilities.manageLoyalty && client.loyalty" text class="client-detail-loyalty-link text-none" aria-controls="client-detail-tabpanel" @click="openLoyalty">
              <v-icon small aria-hidden="true">mdi-star-circle-outline</v-icon>
              <strong>{{ client.loyalty.available }} {{ client.loyalty.available === 1 ? 'point' : 'points' }}</strong>
              <span>{{ client.loyalty.cardPending ? 'Sans carte' : 'disponibles' }}</span>
              <v-icon small aria-hidden="true">mdi-chevron-right</v-icon>
            </v-btn>
          </div>
          <v-tabs v-model="tab" class="client-detail-tabs" :grow="$vuetify.breakpoint.xsOnly" aria-label="Rubriques de la fiche client">
            <v-tab id="client-detail-tab-0" class="text-none" aria-controls="client-detail-tabpanel"><v-icon small aria-hidden="true">mdi-receipt-text-outline</v-icon>Commandes</v-tab>
            <v-tab v-if="directory.capabilities.manageLoyalty" id="client-detail-tab-1" ref="loyaltyTab" class="text-none" aria-controls="client-detail-tabpanel"><v-icon small aria-hidden="true">mdi-star-outline</v-icon>Fidélité</v-tab>
            <v-tab :id="`client-detail-tab-${addressesTab}`" class="text-none" aria-controls="client-detail-tabpanel"><v-icon small aria-hidden="true">mdi-map-marker-outline</v-icon>Adresses</v-tab>
          </v-tabs>
          <div id="client-detail-tabpanel" class="client-detail-panel" role="tabpanel" :aria-labelledby="`client-detail-tab-${tab}`">
            <section v-if="tab === 0">
              <div v-if="client.firstOrderAt || client.aliases.length" class="client-detail-history-meta">
                <span v-if="client.firstOrderAt">Première commande le {{ formatDate(client.firstOrderAt) }}</span>
                <span v-if="client.aliases.length">Aussi connu sous le nom de {{ client.aliases.join(', ') }}</span>
              </div>
              <v-data-table class="client-detail-table client-detail-orders" :headers="orderHeaders" :items="directory.selected.orders" item-key="id" :mobile-breakpoint="0" :items-per-page="10" :footer-props="footer" :hide-default-footer="directory.selected.orders.length <= 10" no-data-text="Aucune commande archivée pour ce client.">
                <template #[`item.created`]="{ item }">{{ formatDate(item.created) }}</template>
                <template #[`item.total`]="{ item }"><strong>{{ formatCurrency(item.total) }}</strong></template>
                <template #[`item.orderNumber`]="{ item }"><nuxt-link class="client-detail-ticket" :to="`/history/ticket/${item.id}`">#{{ String(item.orderNumber || item.id).replace(/^#/, '') }}</nuxt-link></template>
              </v-data-table>
            </section>
            <section v-else-if="tab === addressesTab" aria-label="Carnet d’adresses de livraison">
              <v-skeleton-loader v-if="directory.loading.addresses" type="list-item-two-line" />
              <v-alert v-else-if="directory.errors.addresses && client.customerId" type="error" text role="alert">
                {{ directory.errors.addresses }}
                <v-btn text class="text-none" @click="loadAddresses">Réessayer</v-btn>
              </v-alert>
              <p v-else-if="!addresses.length" class="client-detail-empty"><v-icon aria-hidden="true">mdi-map-marker-outline</v-icon>Aucune adresse de livraison enregistrée.</p>
              <ul v-else class="client-detail-addresses">
                <li v-for="(address, index) in addresses" :key="address.id" class="client-detail-address">
                  <span class="client-detail-address-icon"><v-icon aria-hidden="true">mdi-map-marker-outline</v-icon></span>
                  <div class="client-detail-address-content">
                    <span v-if="index === 0 && address.lastUsedAt" class="client-detail-status client-detail-status--recent">Dernière adresse utilisée</span>
                    <CustomerAddressSummary :value="address" :loader="displayAddress" :context-key="address.customerId" />
                    <span v-if="address.lastUsedAt" class="client-detail-annotation">Utilisée le {{ formatDate(address.lastUsedAt) }}</span>
                  </div>
                </li>
              </ul>
            </section>
            <section v-else-if="directory.capabilities.manageLoyalty" aria-label="Carte et mouvements de fidélité">
              <p v-if="!client.loyalty" class="client-detail-empty"><v-icon aria-hidden="true">mdi-star-outline</v-icon>Aucun solde de fidélité pour ce client.</p>
              <template v-else>
                <div class="client-detail-loyalty-summary">
                  <div>
                    <strong class="client-detail-point-balance">{{ client.loyalty.available }}</strong>
                    <span>{{ client.loyalty.cardPending ? 'points cumulés' : 'points disponibles' }}</span>
                  </div>
                  <span v-if="client.loyalty.cardPending" class="client-detail-status">Sans carte</span>
                  <span v-else class="client-detail-annotation client-card-number">Carte {{ client.loyalty.cardNumber || client.loyalty.id }}</span>
                </div>
                <p v-if="client.loyalty.cardPending" class="client-detail-annotation mt-3 mb-0">Les points seront disponibles sur la carte dès que le client aura vérifié son numéro.</p>
                <template v-else>
                  <div class="client-detail-loyalty-actions">
                    <dl><div><dt>Solde</dt><dd>{{ client.loyalty.balance }} pts</dd></div><div><dt>Réservés</dt><dd>{{ client.loyalty.reserved }} pts</dd></div></dl>
                    <v-btn outlined class="text-none" @click="notifyMember"><v-icon left small aria-hidden="true">mdi-bell-outline</v-icon>Préparer une notification</v-btn>
                  </div>
                  <v-alert v-if="loyalty.error" type="error" text>{{ loyalty.error }}<v-btn text class="text-none" @click="loadMember">Réessayer</v-btn></v-alert>
                  <h3 class="client-detail-section-title">Historique des points</h3>
                  <v-data-table class="client-detail-table" :headers="pointHeaders" :items="member ? member.history : []" :loading="loyalty.busy" :items-per-page="10" :header-props="{ sortByText: 'Trier par' }" :footer-props="footer" :hide-default-footer="!member || member.history.length <= 10" no-data-text="Aucun mouvement de points.">
                    <template #[`item.createdAt`]="{ item }">{{ formatDate(item.createdAt) }}</template>
                    <template #[`item.kind`]="{ item }">{{ movementLabel(item.kind) }}</template>
                    <template #[`item.points`]="{ item }"><strong>{{ item.points > 0 ? '+' : '' }}{{ item.points }}</strong></template>
                  </v-data-table>
                  <v-form ref="adjustForm" class="client-detail-section mt-6 pt-5" @submit.prevent="adjust">
                    <h3 class="client-detail-section-title">Corriger les points</h3>
                    <v-text-field v-model.number="adjustment" outlined dense type="number" label="Points à ajouter ou retirer" hint="Un nombre négatif retire des points." persistent-hint :rules="[integer]" :disabled="loyalty.busy" />
                    <v-textarea v-model="reason" outlined dense rows="2" label="Motif obligatoire" maxlength="1000" :rules="[required]" :disabled="loyalty.busy" />
                    <v-btn type="submit" outlined color="primary" class="text-none" :loading="loyalty.busy" :disabled="!member">Confirmer la correction</v-btn>
                  </v-form>
                </template>
              </template>
            </section>
            <section v-if="directory.capabilities.reconcile && client.reconciliation.canLink" class="client-detail-section mt-6 pt-5">
              <h2 class="subtitle-1 mb-3">Rattacher cet historique</h2>
              <p>Choisissez la fiche client à laquelle appartiennent ces achats. Les cartes et les points ne sont pas fusionnés.</p>
              <v-autocomplete v-model="target" :items="candidates" item-value="customerId" :item-text="candidateLabel" :search-input.sync="targetSearch" :loading="directory.loading.candidates" outlined dense clearable no-filter label="Rechercher une fiche client existante" no-data-text="Aucune fiche correspondante." :disabled="directory.loading.action" />
              <v-alert v-if="directory.errors.action || directory.errors.candidates" type="error" text>{{ directory.errors.action || directory.errors.candidates }}</v-alert>
              <v-btn color="primary" depressed class="text-none" :disabled="!target || directory.loading.action" :loading="directory.loading.action" @click="link">Rattacher à la fiche choisie</v-btn>
            </section>
            <v-alert v-else-if="client.reconciliation.status === 'ambiguous'" type="info" text class="mt-5">Cette fiche possède déjà des données rattachées. Les comptes et les cartes restent séparés.</v-alert>
          </div>
        </template>
      </v-card-text>
    </v-card>
  </v-dialog>
</template>
<script>
import price from '@/helpers/price'
import CustomerAddressSummary from '@/components/customer/CustomerAddressSummary.vue'
export default {
  components: { CustomerAddressSummary },
  mixins: [price],
  props: { value: Boolean, id: { type: String, default: '' } },
  data: () => ({ tab: 0, addresses: [], adjustment: null, reason: '', target: null, targetSearch: '', searchTimer: null,
    footer: { 'items-per-page-text': 'Lignes par page', 'page-text': '{0}–{1} sur {2}' },
    orderHeaders: [{ text: 'Commande', value: 'orderNumber' }, { text: 'Date', value: 'created' }, { text: 'Montant', value: 'total', align: 'end' }],
    pointHeaders: [{ text: 'Date', value: 'createdAt' }, { text: 'Mouvement', value: 'kind' }, { text: 'Points', value: 'points' }, { text: 'Motif', value: 'reason' }],
  }),
  computed: {
    directory() { return this.$store.state.clients },
    client() { return this.directory.selected && this.directory.selected.client },
    addressesTab() { return this.directory.capabilities.manageLoyalty ? 2 : 1 },
    loyalty() { return this.$store.state.loyalty },
    member() { return this.client && this.client.loyalty && this.loyalty.selected && this.loyalty.selected.id === this.client.loyalty.id ? this.loyalty.selected : null },
    candidates() {
      const candidates = [...(this.directory.selected?.candidates || []), ...this.directory.candidates]
      return [...new Map(candidates.filter(item => item.customerId && item.source !== 'historical' && item.customerId !== this.client?.customerId).map(item => [item.customerId, item])).values()]
    },
  },
  watch: {
    value: { immediate: true, handler(open, previous) { if (open) { this.tab = 0; this.load() } else if (previous) { clearTimeout(this.searchTimer); this.$store.dispatch('clients/clearDetail'); this.$store.dispatch('loyalty/reset') } } },
    id() { if (this.value) { this.tab = 0; this.load() } },
    tab(value) {
      if (value === this.addressesTab) this.loadAddresses()
      else if (value === 1 && this.client?.loyalty && !this.client.loyalty.cardPending) this.loadMember()
    },
    targetSearch(value) { clearTimeout(this.searchTimer); if (this.value && value && value !== this.target) this.searchTimer = setTimeout(() => this.$store.dispatch('clients/searchCandidates', value), 300) },
  },
  beforeDestroy() { clearTimeout(this.searchTimer); if (this.value) { this.$store.dispatch('clients/clearDetail'); this.$store.dispatch('loyalty/reset') } },
  methods: {
    openLoyalty() {
      this.tab = 1
      this.$nextTick(() => this.$refs.loyaltyTab?.$el.focus())
    },
    notifyMember() { if (this.directory.capabilities.manageLoyalty && this.client?.loyalty && !this.client.loyalty.cardPending) this.$emit('notify', { ...this.client.loyalty, name: this.client.name }) },
    required(value) { return typeof value === 'string' && !!value.trim() || 'Champ obligatoire' },
    integer(value) { return Number.isSafeInteger(value) && value !== 0 || 'Saisissez un entier non nul' },
    async load() { this.addresses = []; this.target = null; this.targetSearch = ''; this.adjustment = null; this.reason = ''; await this.$store.dispatch('clients/detail', this.id) },
    async loadAddresses() {
      const customerId = this.client?.customerId
      if (!customerId) return
      const addresses = await this.$store.dispatch('clients/addresses', customerId)
      if (this.value && this.client?.customerId === customerId && !this._isDestroyed) this.addresses = addresses || []
    },
    displayAddress(address) {
      return this.$store.dispatch('clients/displayAddress', { customerId: address.customerId, addressId: address.id })
    },
    loadMember() { this.$store.dispatch('loyalty/reset'); if (this.client?.loyalty && !this.client.loyalty.cardPending) return this.$store.dispatch('loyalty/memberHistory', this.client.loyalty.id) },
    async adjust() {
      if (!this.member || !this.$refs.adjustForm.validate()) return
      const clientId = this.id
      const result = await this.$store.dispatch('loyalty/adjust', { memberId: this.member.id, points: this.adjustment, reason: this.reason })
      if (result && this.value && this.id === clientId) { this.adjustment = null; this.reason = ''; await this.$store.dispatch('clients/detail', clientId); this.$emit('updated') }
    },
    candidateLabel(item) { return [item.name || 'Client', item.phone || item.email].filter(Boolean).join(' · ') },
    async link() {
      if (!this.target || !this.client) return
      const clientId = this.id; const target = this.target
      for (const contactKey of this.client.reconciliation.contactKeys || []) {
        const result = await this.$store.dispatch('clients/linkContact', { contactKey, customerId: target })
        if (!result || !this.value || this.id !== clientId) return
      }
      await this.$store.dispatch('clients/detail', clientId); this.$emit('updated')
    },
    formatDate(value) { const date = new Date(value); return Number.isNaN(date.getTime()) ? '-' : new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' }).format(date) },
    movementLabel(kind) { return { earn: 'Points gagnés', spend: 'Récompense utilisée', reserve: 'Réservation', release: 'Libération', restore: 'Restitution', refund: 'Remboursement', adjustment: 'Correction', expire: 'Expiration' }[kind] || 'Mouvement' },
  },
}
</script>
<style scoped>
.client-detail {
  --client-pad: var(--se-space-6);
  --client-bg: var(--se-color-surface);
  --client-muted-bg: var(--se-color-surface-muted);
  --client-ink: var(--se-color-text);
  --client-muted: var(--se-color-text-muted);
  --client-border: var(--se-color-border-soft);
  --client-link: var(--se-color-primary-hover);
  --client-link-bg: var(--se-color-primary-soft);
  --client-points: var(--se-color-brand-purple);
  --client-points-bg: var(--se-color-brand-purple-soft);
}
.client-detail.theme--dark {
  --client-bg: var(--v-surface-base, #1e1e1e);
  --client-muted-bg: var(--v-background-base, #272727);
  --client-ink: rgba(255, 255, 255, 0.9);
  --client-muted: rgba(255, 255, 255, 0.72);
  --client-border: rgba(255, 255, 255, 0.16);
  --client-link: #b6d9fc;
  --client-link-bg: #233952;
  --client-points: #e5c7fc;
  --client-points-bg: #3b2b4c;
}
.client-detail-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--se-space-2);
  flex: 0 0 auto;
  padding: var(--se-space-5) var(--client-pad) var(--se-space-3);
}
.client-detail-identity, .client-detail-address-content { min-width: 0; }
.client-detail-name, .client-detail-contact {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--se-space-2) var(--se-space-3);
}
.client-detail .client-detail-name h2 { color: var(--client-ink); margin: 0; }
.client-detail-contact { margin-top: var(--se-space-2); }
.client-detail-close.v-btn--icon {
  width: var(--se-touch-target);
  height: var(--se-touch-target);
  flex: 0 0 auto;
  margin: -4px -8px 0 0;
}
.client-detail-contact a {
  display: inline-flex;
  align-items: center;
  gap: var(--se-space-2);
  min-width: 0;
  min-height: var(--se-touch-target);
  overflow-wrap: anywhere;
  text-underline-offset: 3px;
}
.client-detail-contact .client-detail-phone {
  padding: 0 var(--se-space-3);
  border-radius: var(--se-radius-md);
  color: var(--client-link);
  background: var(--client-link-bg);
  font-weight: var(--se-weight-semibold);
  font-variant-numeric: tabular-nums;
  text-decoration: none;
}
.client-detail-contact .client-detail-email { color: var(--client-muted); text-decoration: none; }
.client-detail-contact .v-icon, .client-detail-status .v-icon { color: inherit; }
.client-detail-contact a:hover, .client-detail-ticket:hover { text-decoration: underline; }
.client-detail-contact a:focus-visible, .client-detail-ticket:focus-visible,
.client-detail-loyalty-link:focus-visible, .client-detail-close:focus-visible {
  outline: 2px solid var(--client-link);
  outline-offset: 2px;
}
.client-detail-status {
  display: inline-flex;
  align-items: center;
  gap: var(--se-space-1);
  padding: 3px var(--se-space-2);
  border-radius: var(--se-radius-pill);
  background: var(--client-muted-bg);
  color: var(--client-ink);
  font-size: var(--se-font-caption);
  font-weight: var(--se-weight-medium);
}
.client-detail-status--verified {
  background: var(--se-color-success-soft);
  color: var(--se-color-success-ink);
}
.client-detail-status--recent {
  align-self: flex-start;
  background: var(--client-link-bg);
  color: var(--client-link);
}
.client-detail-overview { padding: 0 var(--client-pad) var(--se-space-3); }
.client-detail-body { overscroll-behavior: contain; }
.client-detail-metrics {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  overflow: hidden;
  border: 1px solid var(--client-border);
  border-radius: var(--se-radius-md);
  background: var(--client-muted-bg);
}
.client-detail-metrics > div { padding: var(--se-space-3) var(--se-space-4); min-width: 0; }
.client-detail-metrics > div + div { border-inline-start: 1px solid var(--client-border); }
.client-detail-metrics dt, .client-detail-loyalty-actions dt, .client-detail-annotation,
.client-detail-history-meta {
  color: var(--client-muted);
  font-size: var(--se-font-caption);
}
.client-detail-metrics dd {
  color: var(--client-ink);
  font-size: var(--se-font-small);
  font-weight: var(--se-weight-semibold);
  margin-top: var(--se-space-1);
  overflow-wrap: anywhere;
}
.client-detail-metrics dd, .client-detail-loyalty-summary strong,
.client-detail-loyalty-actions dd, .client-detail-table strong, .client-detail-ticket {
  font-variant-numeric: tabular-nums;
}
.client-detail .client-detail-loyalty-link.v-btn {
  min-height: var(--se-touch-target);
  height: auto;
  margin: var(--se-space-2) 0 0;
  padding: 0 var(--se-space-2);
  color: var(--client-points);
  font-size: var(--se-font-meta);
  letter-spacing: 0;
}
.client-detail-loyalty-link ::v-deep .v-btn__content { gap: var(--se-space-2); }
.client-detail-tabs {
  position: sticky;
  top: 0;
  z-index: 1;
  padding: 0 var(--client-pad);
  background: var(--client-bg);
  border-bottom: 1px solid var(--client-border);
}
.client-detail-tabs ::v-deep .v-tab { gap: var(--se-space-2); letter-spacing: 0; }
.client-detail-panel { padding: var(--se-space-4) var(--client-pad) var(--client-pad); }
.client-detail-history-meta {
  display: flex;
  flex-wrap: wrap;
  gap: var(--se-space-1) var(--se-space-4);
  margin-bottom: var(--se-space-3);
  overflow-wrap: anywhere;
}
.client-detail-table {
  border: 1px solid var(--client-border);
  border-radius: var(--se-radius-md);
}
.client-detail-table ::v-deep .v-data-table-header { background: var(--client-muted-bg); }
.client-detail-table ::v-deep .v-data-table-header th { color: var(--client-ink) !important; }
.client-detail-table ::v-deep tbody td { color: var(--client-ink); }
.client-detail-ticket {
  display: inline-flex;
  align-items: center;
  min-height: var(--se-touch-target);
  color: var(--client-link);
  font-weight: var(--se-weight-semibold);
  text-decoration: none;
}
.client-detail-empty {
  display: flex;
  align-items: center;
  gap: var(--se-space-3);
  margin: 0;
  padding: var(--se-space-4);
  border: 1px solid var(--client-border);
  border-radius: var(--se-radius-md);
  color: var(--client-muted);
}
.client-detail .client-detail-addresses { list-style: none; padding: 0; }
.client-detail-address {
  display: flex;
  gap: var(--se-space-3);
  padding: var(--se-space-3) 0;
}
.client-detail-address + .client-detail-address { border-top: 1px solid var(--client-border); }
.client-detail-address-icon {
  display: grid;
  place-items: center;
  flex: 0 0 36px;
  height: 36px;
  border-radius: var(--se-radius-md);
  background: var(--client-link-bg);
  color: var(--client-link);
}
.client-detail-address-icon .v-icon { color: inherit; }
.client-detail-address-content {
  display: flex;
  flex-direction: column;
  gap: var(--se-space-1);
  color: var(--client-ink);
  font-weight: var(--se-weight-medium);
}
.client-detail-address-content ::v-deep .address-summary p { margin: 0; }
.client-detail-loyalty-summary {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--se-space-2);
  border-radius: var(--se-radius-md);
  padding: var(--se-space-3) var(--se-space-4);
  background: var(--client-points-bg);
  color: var(--client-points);
}
.client-detail-point-balance {
  margin-right: var(--se-space-1);
  font-size: var(--se-font-page-title);
  line-height: var(--se-line-tight);
}
.client-detail-loyalty-summary .client-card-number { color: inherit; overflow-wrap: anywhere; }
.client-detail-loyalty-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--se-space-3);
  padding: var(--se-space-3) 0 var(--se-space-4);
}
.client-detail-loyalty-actions dl { display: flex; gap: var(--se-space-5); }
.client-detail-loyalty-actions dd { color: var(--client-ink); font-weight: var(--se-weight-semibold); }
.client-detail-loyalty-actions .v-btn, .client-detail-section .v-btn { min-height: var(--se-touch-target); }
.client-detail-section { border-top: 1px solid var(--client-border); }
.client-detail-section-title {
  margin: 0 0 var(--se-space-3);
  color: var(--client-ink);
  font-size: var(--se-font-body);
  font-weight: var(--se-weight-semibold);
}
@media (max-width: 599px) {
  .client-detail { --client-pad: var(--se-space-4); }
  .client-detail-header { padding-top: var(--se-space-4); }
  .client-detail-contact { row-gap: 0; }
  .client-detail-metrics { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .client-detail-metrics > div { padding-inline: var(--se-space-3); }
  .client-detail-metrics > div:nth-child(odd) { border-inline-start: 0; }
  .client-detail-metrics > div:nth-child(n+3) { border-top: 1px solid var(--client-border); }
  .client-detail-tabs { padding-inline: 0; }
  .client-detail-tabs ::v-deep .v-tab { padding-inline: var(--se-space-2); min-width: 0; }
  .client-detail-orders ::v-deep table th,
  .client-detail-orders ::v-deep table td { padding-inline: var(--se-space-2); }
}
@media (max-width: 359px) {
  .client-detail-tabs ::v-deep .v-tab .v-icon { display: none; }
}
</style>
