<template>
  <section aria-labelledby="delivery-dispatch-title">
    <h2 id="delivery-dispatch-title">Suivi des livraisons</h2>
    <p class="section-help">Retrouvez les commandes de cet établissement, choisissez un livreur et suivez la remise au client.</p>
    <div v-if="pendingAttempts.length" class="pending-attempts mb-4" aria-label="Actions à vérifier">
      <v-btn v-for="attempt in pendingAttempts" :key="attempt.slot" text :disabled="attempt.pending.status === 'sending'" @click="resumeAttempt(attempt)"><v-icon left>mdi-refresh-alert</v-icon>Reprendre {{ actionLabel(attempt.operation).toLowerCase() }} #{{ attempt.deliveryId }}</v-btn>
    </div>
    <div class="dispatch-toolbar">
      <div class="dispatch-filters" role="group" aria-label="Filtrer les livraisons par état">
        <v-btn v-for="item in filters" :key="item.value" type="button" text class="text-none" :class="{ 'filter-selected': filter === item.value }" :aria-pressed="String(filter === item.value)" @click="filter = item.value">
          {{ item.text }}<span v-if="item.value !== 'closed'" class="filter-count">{{ missionGroups[item.value].length }}</span>
        </v-btn>
      </div>
      <v-text-field v-model="search" class="dispatch-search" prepend-inner-icon="mdi-magnify" label="Rechercher une commande" outlined dense hide-details clearable />
    </div>
    <p v-if="filter === 'closed'" class="section-help mt-3">{{ historyLabel }}</p>
    <v-data-table :headers="headers" :items="filteredMissions" :loading="busy" :items-per-page="20" :mobile-breakpoint="800" :header-props="{ sortByText: 'Trier par' }" :footer-props="{ itemsPerPageText: 'Livraisons par page', itemsPerPageAllText: 'Toutes', pageText: '{0}–{1} sur {2}' }" item-key="id" class="dispatch-table mt-4" :no-data-text="emptyMessage" loading-text="Chargement des livraisons…">
      <template #[`item.orderReference`]="{ item }"><strong>{{ item.orderReference }}</strong><div v-if="item.addressSnapshot && item.addressSnapshot.street" class="destination">{{ addressLabel(item.addressSnapshot) }}</div></template>
      <template #[`item.preparationStatus`]="{ item }">{{ preparationLabel(item.preparationStatus) }}</template>
      <template #[`item.paymentStatus`]="{ item }"><span>{{ paymentLabel(item.paymentStatus) }}</span><div v-if="item.remainingDueCents" class="payment-due">{{ money(item.remainingDueCents) }} à encaisser</div></template>
      <template #[`item.deliveryStatus`]="{ item }"><v-chip small class="delivery-status" :class="'delivery-status--' + item.deliveryStatus">{{ statusLabel(item.deliveryStatus) }}</v-chip></template>
      <template #[`item.courierId`]="{ item }">{{ courierName(item.courierId) }}</template>
      <template #[`item.actions`]="{ item }">
        <div class="row-actions">
          <v-btn v-if="primaryAction(item)" text color="primary" class="text-none" @click="openAction(item, primaryAction(item))">{{ primaryAction(item) === 'assign' ? 'Attribuer' : 'Résoudre' }}</v-btn>
          <v-btn text class="text-none" @click="openDetails(item)">Voir le détail</v-btn>
          <v-menu v-if="secondaryActions(item).length" offset-y>
            <template #activator="{ on, attrs }"><v-btn icon title="Autres actions" :aria-label="'Actions pour ' + item.orderReference" v-bind="attrs" v-on="on"><v-icon>mdi-dots-vertical</v-icon></v-btn></template>
            <v-list dense><v-list-item v-for="action in secondaryActions(item)" :key="action" @click="action === 'refund' ? openRefund(item) : openAction(item, action)"><v-list-item-title>{{ actionLabel(action) }}</v-list-item-title></v-list-item></v-list>
          </v-menu>
        </div>
      </template>
    </v-data-table>
    <v-dialog v-model="detailsOpen" max-width="640" scrollable>
      <v-card v-if="selected"><v-card-title class="se-modal-title">{{ currentDelivery.orderReference }}</v-card-title><v-card-text>
        <p>{{ statusLabel(currentDelivery.deliveryStatus) }} · {{ paymentLabel(currentDelivery.paymentStatus) }} · {{ courierName(currentDelivery.courierId) }}</p>
        <h3>Adresse de livraison</h3>
        <address v-if="currentDelivery.addressSnapshot && currentDelivery.addressSnapshot.street">{{ addressLabel(currentDelivery.addressSnapshot) }}<div v-if="currentDelivery.addressSnapshot.complement">{{ currentDelivery.addressSnapshot.complement }}</div><div v-if="currentDelivery.addressSnapshot.instructions">{{ currentDelivery.addressSnapshot.instructions }}</div></address>
        <p v-else>{{ busy ? 'Chargement de l’adresse…' : 'Adresse de livraison indisponible.' }}</p>
        <div v-if="currentDelivery.addressSnapshot && currentDelivery.addressSnapshot.provider === 'google_places' && currentDelivery.addressSnapshot.street" class="py-2 px-3"><img src="/google-maps-attribution.png" alt="Google Maps" height="18"></div>
        <p v-if="currentDelivery.contactSnapshot" class="mt-3"><strong>Contact client</strong><br>{{ currentDelivery.contactSnapshot.name }} {{ currentDelivery.contactSnapshot.phone }}</p>
        <h3>Articles commandés</h3>
        <v-simple-table dense><tbody><tr v-for="(item, index) in currentDelivery.items || []" :key="index"><td>{{ item.quantity }} x {{ item.name }}<div v-for="(choice, choiceIndex) in item.customizations || []" :key="choiceIndex" class="text-caption">{{ choice.step }} : {{ choice.choice }}</div></td></tr></tbody></v-simple-table>
        <p v-if="currentDelivery.financials" class="mt-4">Total {{ money(Math.round(currentDelivery.financials.grand_total * 100)) }} · À encaisser {{ money(currentDelivery.remainingDueCents) }}</p>
      </v-card-text><v-card-actions><v-spacer /><v-btn text @click="detailsOpen = false">Fermer</v-btn></v-card-actions></v-card>
    </v-dialog>
    <v-dialog :value="actionOpen" max-width="560" persistent>
      <v-card><v-card-title class="se-modal-title">{{ actionLabel(operation) }}</v-card-title><v-card-text>
        <v-alert v-if="operator.error" type="error" text role="alert">{{ operator.error }}</v-alert>
        <p v-if="selected">{{ currentDelivery.orderReference }} · {{ statusLabel(currentDelivery.deliveryStatus) }}</p>
        <v-alert v-if="operation === 'assign' && !availableCouriers.length && !pending" type="info" text>Aucun livreur disponible. Le livreur doit se rendre disponible dans son espace avant de recevoir une commande.</v-alert>
        <v-alert v-if="pending" type="warning" text>{{ pending.status === 'conflict' ? 'Etat serveur relu. Une nouvelle confirmation est requise.' : 'Tentative conservee. La reprise utilise la meme demande.' }}</v-alert>
        <v-select v-if="operation === 'resolveIssue'" v-model="resolutionAction" :items="resolutions" label="Resolution" outlined dense :disabled="locked" />
        <v-select v-if="operation === 'assign' || (operation === 'resolveIssue' && resolutionAction === 'retry')" v-model="courierId" :items="availableCouriers" item-text="username" item-value="id" label="Livreur disponible" outlined dense :disabled="locked" />
        <v-textarea v-if="operation !== 'assign'" v-model="reason" label="Motif" outlined rows="3" maxlength="2000" :disabled="locked" />
        <v-checkbox v-if="operation === 'resolveIssue' && currentDelivery.courierId != null && ['return', 'retry'].includes(resolutionAction)" v-model="physicalTransferConfirmed" label="Transfert physique ou retour au restaurant confirme" :disabled="locked" />
        <v-alert v-if="operation === 'correctTerminal'" type="warning" text>Reouverture en probleme avec le contexte conserve dans le journal. Paiement, stock et especes restent a traiter separement.</v-alert>
      </v-card-text><v-card-actions class="flex-wrap"><v-spacer /><v-btn text :disabled="locked" @click="actionOpen = false">Fermer</v-btn><v-btn color="primary" :loading="sending" :disabled="!actionValid || sending || (pending && pending.status === 'conflict' && !pending.reloaded)" @click="confirmAction(Boolean(pending && pending.status === 'conflict'))">{{ pending && pending.status === 'unresolved' ? 'Reprendre la tentative' : pending && pending.status === 'conflict' ? 'Confirmer le nouvel etat' : 'Confirmer' }}</v-btn></v-card-actions></v-card>
    </v-dialog>
    <v-dialog :value="refundOpen" max-width="600" persistent>
      <v-card><v-card-title class="se-modal-title">Remboursement manuel complet</v-card-title><v-card-text>
        <v-alert v-if="operator.error" type="error" text role="alert">{{ operator.error }}</v-alert>
        <v-progress-linear v-if="refundLoading" indeterminate />
        <v-alert v-if="refundReadFailed && !refundLoading" type="warning" text>Lecture de l'eligibilite indisponible. Aucune nouvelle restitution ne peut etre confirmee.</v-alert>
        <template v-if="refundEligibility && refundEligibility.eligible">
          <p>Montant complet, frais inclus : <strong>{{ money(refundEligibility.amountCents) }}</strong></p>
          <p v-if="refundEligibility.paymentOrigin === 'register'">Encaissement initial en caisse.</p>
          <p v-else-if="refundEligibility.method === 'cash'">Detenteur initial : {{ courierName(refundEligibility.originalCourierId) }}.</p>
          <v-select v-model="returnSource" :items="refundSources" label="Restitution effectuee par" outlined dense :disabled="refundLocked" />
          <p v-if="returnSource === 'register' && refundEligibility.paymentOrigin !== 'register'">Une restitution par la caisse laisse la detention d'especes du livreur initial inchangee.</p>
          <p v-if="returnSource === 'courier'">La restitution reduit uniquement les especes encore detenues par le livreur initial.</p>
          <v-textarea v-model="reason" label="Motif du remboursement" rows="3" outlined maxlength="2000" :disabled="refundLocked" />
          <v-checkbox v-model="refundConfirmed" :label="refundDeclaration" :disabled="refundLocked" />
        </template>
        <v-alert v-else-if="!refundLoading && !refundReadFailed && !refundResult" type="warning" text>Le paiement actuel n'est pas eligible au remboursement manuel complet.</v-alert>
        <v-alert v-if="refundPending" type="warning" text>{{ refundPending.status === 'conflict' ? 'Paiement et solde relus. Verifiez la source puis confirmez a nouveau.' : 'Resultat inconnu. Reprenez la meme tentative avant toute autre restitution.' }}</v-alert>
        <v-alert v-if="refundResult" type="success" text>Restitution enregistree : {{ money(refundResult.amountCents) }}. Declaration restaurant.</v-alert>
        <p v-if="refundResult && refundResult.paymentOrigin === 'register'">Encaissement initial en caisse. Restitution enregistree par le restaurant.</p>
        <template v-if="refundResult && refundResult.method === 'cash' && refundResult.paymentOrigin !== 'register'">
          <p v-if="refundResult.returnSource === 'register'">Restitution par la caisse : detention du livreur initial inchangee.</p>
          <p v-else>Restitution par le livreur initial enregistree.</p>
          <p v-if="refundResult.originalHolderBalance" role="status">Solde restant du detenteur initial {{ courierName(refundResult.originalCourierId) }} : <strong>{{ money(refundResult.originalHolderBalance.remainingDueCents) }}</strong></p>
          <v-alert v-else type="warning" text>Solde du detenteur initial indisponible. Verifiez son solde avant toute autre operation.</v-alert>
        </template>
      </v-card-text><v-card-actions class="flex-wrap"><v-spacer /><v-btn text :disabled="refundLocked" @click="refundOpen = false">Fermer</v-btn><v-btn v-if="!refundResult" color="primary" :loading="refundSending" :disabled="!refundValid || refundSending || (refundPending && refundPending.status === 'conflict' && !refundPending.reloaded)" @click="confirmRefund(Boolean(refundPending && refundPending.status === 'conflict'))">{{ refundLocked ? 'Reprendre la tentative' : refundPending ? 'Confirmer a nouveau' : 'Confirmer la restitution' }}</v-btn></v-card-actions></v-card>
    </v-dialog>
  </section>
</template>

<script>
import { operatorIdentity } from '@/store/delivery'
const { v4: refundReadKey } = require('uuid')
const { isDeliveryAdmin } = require('@/helpers/staffRoles')
export default {
  data: () => ({ filter: 'operational', search: '', selected: null, operation: '', actionOpen: false, detailsOpen: false,
    courierId: null, reason: '', resolutionAction: 'resume', physicalTransferConfirmed: false,
    refundOpen: false, refundLoading: false, refundReadId: null, refundReadFailed: false, returnSource: null, refundConfirmed: false, refundResult: null,
    historyLabel: 'Jusqu’à 100 commandes récentes livrées, annulées ou en échec.',
    filters: [{ text: 'En activité', value: 'operational' }, { text: 'À attribuer', value: 'unassigned' },
      { text: 'En cours', value: 'ongoing' }, { text: 'À résoudre', value: 'issue' }, { text: 'Historique', value: 'closed' }],
    headers: [{ text: 'Commande / destination', value: 'orderReference' }, { text: 'État de la livraison', value: 'deliveryStatus' },
      { text: 'Livreur', value: 'courierId' }, { text: 'Préparation', value: 'preparationStatus' }, { text: 'Paiement', value: 'paymentStatus' },
      { text: 'Actions', value: 'actions', sortable: false }],
    resolutionOptions: [{ text: 'Reprendre', value: 'resume' }, { text: 'Nouvelle tentative', value: 'retry' }, { text: 'Retour restaurant', value: 'return' },
      { text: 'Clore en echec', value: 'fail' }, { text: 'Annuler la livraison', value: 'cancel' }, { text: 'Livree avec impaye', value: 'confirm_unpaid_delivery' }] }),
  computed: {
    identity() { return operatorIdentity(this.$store.state) },
    operator() { return this.$store.state.delivery.operator },
    pendingAttempts() {
      return Object.entries(this.operator.pending).filter(([slot, pending]) => pending && /^(assign|reportIssue|resolveIssue|correctTerminal|refund):/.test(slot))
        .map(([slot, pending]) => ({ slot, pending, operation: slot.split(':')[0], deliveryId: slot.split(':')[1] }))
        .filter(attempt => attempt.operation !== 'correctTerminal' || isDeliveryAdmin(this.$store.state.users.user))
    },
    busy() { return this.operator.loading > 0 },
    missionGroups() {
      const groups = { operational: [], unassigned: [], ongoing: [], issue: [], closed: [] }
      for (const row of this.operator.missions) {
        const status = row.deliveryStatus
        if (['delivered', 'failed', 'canceled'].includes(status)) {
          groups.closed.push(row)
          continue
        }
        groups.operational.push(row)
        if (status === 'unassigned' || status === 'issue') groups[status].push(row)
        if (status === 'assigned' || status === 'in_transit') groups.ongoing.push(row)
      }
      return groups
    },
    filteredMissions() {
      const query = (this.search || '').trim().toLocaleLowerCase()
      return this.missionGroups[this.filter].filter(row =>
        `${row.orderReference} ${this.courierName(row.courierId)} ${this.addressLabel(row.addressSnapshot)}`.toLocaleLowerCase().includes(query))
    },
    emptyMessage() {
      if (this.search && this.search.trim()) return 'Aucune commande trouvée pour cette recherche dans la vue sélectionnée.'
      return {
        operational: 'Aucune livraison active pour cet établissement.',
        unassigned: 'Aucune commande à attribuer.',
        ongoing: 'Aucune commande attribuée ou en route.',
        issue: 'Aucun problème de livraison à résoudre.',
        closed: 'Aucune livraison dans l’historique récent.',
      }[this.filter]
    },
    availableCouriers() { return this.operator.couriers.filter(row => Number(row.status) === 1 && Number(row.available) === 1) },
    currentDelivery() { return this.operator.identity === this.identity ? this.operator.missions.find(row => this.selected && row.id === this.selected.id) || this.selected || {} : {} },
    pending() { return this.selected && this.operator.pending[`${this.operation}:${this.selected.id}`] },
    locked() { return Boolean(this.pending && ['sending', 'unresolved'].includes(this.pending.status)) },
    sending() { return Boolean(this.pending && this.pending.status === 'sending') },
    resolutions() { return this.resolutionOptions.filter(row => (this.currentDelivery.allowedResolutions || []).includes(row.value)) },
    actionValid() { return this.locked || (this.operation === 'assign' ? Number.isSafeInteger(this.courierId) : this.reason.trim().length > 0 &&
      (this.operation !== 'resolveIssue' || this.resolutions.some(row => row.value === this.resolutionAction) &&
        (this.resolutionAction !== 'retry' || Number.isSafeInteger(this.courierId)))) },
    refundEligibility() {
      const check = this.selected && this.operator.eligibilityChecks[this.selected.id]
      return this.operator.identity === this.identity && check && check.status === 'ready' && check.confirmationId === this.refundReadId ? this.operator.eligibility[this.selected.id] : null
    },
    refundPending() { return this.selected && this.operator.pending[`refund:${this.selected.id}`] },
    refundLocked() { return Boolean(this.refundPending && ['sending', 'unresolved'].includes(this.refundPending.status)) },
    refundSending() { return Boolean(this.refundPending && this.refundPending.status === 'sending') },
    refundValid() { return this.refundLocked || Boolean(this.refundOpen && !this.refundLoading && !this.refundReadFailed && this.refundEligibility && this.refundEligibility.eligible && this.returnSource && this.reason.trim() && this.refundConfirmed) },
    refundSources() { return (this.refundEligibility && this.refundEligibility.returnSources || []).map(value => ({ value, text: { register: 'Caisse du restaurant', courier: 'Livreur detenteur initial', external_card: 'TPE independant', cheque: 'Restitution du cheque', meal_voucher: 'Restitution des titres restaurant' }[value] })) },
    refundDeclaration() { return this.refundEligibility && this.refundEligibility.method === 'external_card'
      ? 'Je declare le remboursement complet effectue sur le TPE independant. Aucune verification Stripe.'
      : this.refundEligibility && ['cheque', 'meal_voucher'].includes(this.refundEligibility.method)
        ? 'Je confirme la restitution complete au client du cheque ou des titres restaurant. Aucun mouvement d\'especes.'
        : 'Je confirme que la totalite des especes a ete restituee au client par la source selectionnee.' },
  },
  watch: { identity() { this.resetPrivateState() } },
  beforeDestroy() { this.resetPrivateState() },
  methods: {
    resetPrivateState() { Object.assign(this.$data, this.$options.data.call(this)) },
    currentIdentity(identity) { return !this._isDestroyed && identity === this.identity },
    money(cents) { return ((cents || 0) / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' }) },
    courierName(id) { const row = [...this.operator.couriers, ...this.operator.holders].find(row => String(row.id) === String(id)); return row ? row.username : id ? `Livreur #${id}` : 'Aucun livreur' },
    addressLabel(address) { return address ? [address.street, [address.postalCode, address.city].filter(Boolean).join(' ')].filter(Boolean).join(', ') : '' },
    preparationLabel(value) { return { 0: 'Reçue', 1: 'Reçue', 2: 'En préparation', 3: 'Prête' }[value] || 'Non renseignée' },
    paymentLabel(value) { return { paid: 'Payée', unpaid: 'Non réglée', refunded: 'Remboursée', requires_payment: 'Paiement en attente', pending: 'Paiement en attente' }[value] || 'Non renseigné' },
    statusLabel(value) { return { unassigned: 'À attribuer', assigned: 'Attribuée', in_transit: 'En livraison', issue: 'À résoudre', delivered: 'Livrée', failed: 'Échec', canceled: 'Annulée' }[value] || 'Non renseigné' },
    actionLabel(value) { return { assign: 'Choisir le livreur', reportIssue: 'Signaler un problème', resolveIssue: 'Résoudre le problème', correctTerminal: 'Corriger une livraison clôturée', refund: 'Remboursement manuel complet' }[value] || '' },
    primaryAction(item) {
      const actions = item.allowedActions || []
      if (item.deliveryStatus === 'unassigned' && actions.includes('assign')) return 'assign'
      if (item.deliveryStatus === 'issue' && actions.includes('resolveIssue')) return 'resolveIssue'
      return null
    },
    secondaryActions(item) { return this.actionsFor(item).filter(action => action !== this.primaryAction(item)) },
    actionsFor(item) {
      return [...new Set([...(item.allowedActions || []), ...(isDeliveryAdmin(this.$store.state.users.user) && ['delivered', 'failed', 'canceled'].includes(item.deliveryStatus) ? ['correctTerminal'] : []), ...(item.paymentStatus === 'paid' ? ['refund'] : []),
        ...this.pendingAttempts.filter(attempt => attempt.deliveryId === item.id).map(attempt => attempt.operation)])]
    },
    async resumeAttempt(attempt) {
      const identity = this.identity
      const item = await this.$store.dispatch('delivery/operatorLoad', { resource: 'detail', deliveryId: attempt.deliveryId })
      if (!this.currentIdentity(identity)) return
      const selected = item || { id: attempt.deliveryId, orderReference: `#${attempt.deliveryId}` }
      if (attempt.operation === 'refund') await this.openRefund(selected)
      else this.openAction(selected, attempt.operation)
    },
    async openDetails(item) { this.selected = item; this.detailsOpen = true; await this.$store.dispatch('delivery/operatorLoad', { resource: 'detail', deliveryId: item.id }) },
    openAction(item, operation) {
      this.selected = item; this.operation = operation; this.courierId = item.courierId; this.reason = ''; this.resolutionAction = 'resume'; this.physicalTransferConfirmed = false; this.actionOpen = true
    },
    async confirmAction(reconfirm = false) {
      if (!this.selected || !this.actionValid) return
      const identity = this.identity
      const result = await this.$store.dispatch('delivery/operatorCommand', { operation: this.operation, deliveryId: this.selected.id,
        courierId: this.courierId, reason: this.reason, action: this.resolutionAction, physicalTransferConfirmed: this.physicalTransferConfirmed, reconfirm })
      if (result && this.currentIdentity(identity)) this.actionOpen = false
    },
    async openRefund(item) {
      const identity = this.identity
      const readId = refundReadKey()
      this.selected = item; this.refundOpen = true; this.reason = ''; this.returnSource = null; this.refundConfirmed = false; this.refundResult = null; this.refundLoading = true; this.refundReadFailed = false; this.refundReadId = readId
      const result = await this.$store.dispatch('delivery/operatorLoad', { resource: 'eligibility', deliveryId: item.id, confirmationId: readId })
      if (!this.currentIdentity(identity) || this.refundReadId !== readId || !this.refundOpen) return
      if (result && result.eligible && result.returnSources.length === 1) this.returnSource = result.returnSources[0]
      this.refundReadFailed = !result
      this.refundLoading = false
    },
    async confirmRefund(reconfirm = false) {
      if (!this.selected || !this.refundValid) return
      const identity = this.identity
      const result = await this.$store.dispatch('delivery/operatorCommand', { operation: 'refund', deliveryId: this.selected.id, returnSource: this.returnSource, reason: this.reason, reconfirm, eligibilityReadId: this.refundReadId })
      if (this.currentIdentity(identity)) this.refundResult = result
    },
  },
}
</script>

<style scoped>
h2 { font-size: 20px; font-weight: 600; }
h3 { font-size: 14px; font-weight: 600; }
.section-help, .destination { color: var(--se-color-text-muted); }
.section-help { margin: 4px 0 16px; }
.destination { margin-top: 2px; font-size: 0.875rem; }
.dispatch-toolbar { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px; }
.dispatch-filters { display: flex; flex-wrap: wrap; gap: 4px; }
.dispatch-filters .v-btn { padding: 0 10px; }
.dispatch-filters .filter-selected { color: var(--se-color-primary-hover); background: var(--se-color-primary-soft); }
.filter-count { margin-left: 6px; font-size: 0.875rem; font-variant-numeric: tabular-nums; }
.dispatch-search { flex: 1 1 230px; max-width: 320px; }
.dispatch-table { border: 1px solid var(--se-color-border); border-radius: 12px; }
.dispatch-table .delivery-status.delivery-status--unassigned,
.dispatch-table .delivery-status.delivery-status--issue { background: var(--se-color-warning-soft); color: var(--se-color-warning-ink); }
.dispatch-table .delivery-status.delivery-status--assigned,
.dispatch-table .delivery-status.delivery-status--in_transit { background: var(--se-color-primary-soft); color: var(--se-color-primary-hover); }
.dispatch-table .delivery-status.delivery-status--delivered { background: var(--se-color-success-soft); color: var(--se-color-success-ink); }
.row-actions { display: flex; flex-wrap: wrap; align-items: center; }
.row-actions .v-btn:not(.v-btn--icon) { padding: 0 8px; }
.payment-due { margin-top: 2px; font-size: 0.875rem; color: var(--se-color-warning-ink); }
address { font-style: normal; overflow-wrap: anywhere; }
.pending-attempts { display: flex; flex-wrap: wrap; gap: 8px; }
.pending-attempts .v-btn { max-width: 100%; height: auto; min-height: 44px; }
.pending-attempts ::v-deep .v-btn__content { white-space: normal; overflow-wrap: anywhere; }
::v-deep .v-data-table__wrapper { overflow-x: auto; }
::v-deep td { overflow-wrap: anywhere; }
@media (max-width: 799px) {
  .dispatch-search { max-width: none; }
  .dispatch-table ::v-deep .v-data-table__mobile-row { padding: 6px 12px; gap: 8px; }
  .dispatch-table ::v-deep .v-data-table__mobile-row__header { flex-shrink: 0; max-width: 50%; }
  .row-actions { justify-content: flex-end; }
}
</style>
