<template>
  <section class="dispatch" aria-label="Suivi des livraisons">
    <section class="delivery-overview" aria-labelledby="delivery-overview-title">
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
    <div v-if="pendingAttempts.length" class="pending-attempts mb-4" aria-label="Actions à vérifier">
      <v-btn v-for="attempt in pendingAttempts" :key="attempt.slot" outlined color="primary" class="se-order-action text-none" :disabled="attempt.pending.status === 'sending'" @click="resumeAttempt(attempt)"><v-icon left>mdi-refresh-alert</v-icon>Reprendre {{ actionLabel(attempt.operation).toLowerCase() }} #{{ attempt.deliveryId }}</v-btn>
    </div>
    <div class="dispatch-toolbar se-order-toolbar">
      <div v-if="canManageAvailability" class="dispatch-availability">
        <v-switch
          :input-value="requestedAvailability === null ? deliveryEnabled : requestedAvailability"
          :label="deliveryEnabled ? 'Livraison active' : 'Livraison en pause'"
          color="success"
          :loading="requestedAvailability !== null"
          :disabled="requestedAvailability !== null"
          dense
          hide-details
          inset
          class="dispatch-availability-switch ma-0 pa-0"
          @change="setDeliveryAvailability"
        />
      </div>
      <div class="dispatch-filters" role="group" aria-label="Filtrer les livraisons par état">
        <v-btn v-for="item in filters" :key="item.value" type="button" text class="se-order-action text-none" :class="{ 'filter-selected': filter === item.value }" :aria-pressed="String(filter === item.value)" @click="filter = item.value">
          {{ item.text }}
        </v-btn>
      </div>
      <v-btn v-if="cancelSelection.length" color="error" depressed class="se-order-action text-none"
             :disabled="!selectedCancellable.length" @click="openCancellation">
        Annuler ({{ selectedCancellable.length }}) <v-icon small right>mdi-close-circle-outline</v-icon>
      </v-btn>
      <v-text-field v-model="search" class="dispatch-search se-search-field" prepend-inner-icon="mdi-magnify" placeholder="Rechercher une commande"
                    aria-label="Rechercher une commande" outlined dense hide-details clearable />
    </div>
    <v-alert v-if="availabilityError" type="warning" text role="alert" class="ma-3">{{ availabilityError }}</v-alert>
    <v-alert v-if="cancelFeedback" :type="cancelFeedback.type" text role="status" class="ma-3">{{ cancelFeedback.text }}</v-alert>
    <p v-if="filter === 'closed'" class="section-help">{{ historyLabel }}</p>
    <v-data-table v-model="cancelSelection" :show-select="filter !== 'closed'" :headers="headers" :items="filteredMissions" :loading="busy" :items-per-page="20" :mobile-breakpoint="800" :header-props="{ sortByText: 'Trier par' }" :footer-props="{ itemsPerPageText: 'Livraisons par page', itemsPerPageAllText: 'Toutes', pageText: '{0}–{1} sur {2}' }" item-key="id" class="dispatch-table se-order-table se-order-table--comfortable" :no-data-text="emptyMessage" loading-text="Chargement des livraisons…">
      <template #[`header.data-table-select`]="{ props, on }">
        <v-checkbox :input-value="props.value" :indeterminate="props.indeterminate" :disabled="!filteredMissions.some(row => row.isSelectable)"
                    aria-label="Sélectionner les livraisons annulables de cette page" class="dispatch-checkbox" hide-details @change="on.input(Boolean($event))" />
      </template>
      <template #[`item.data-table-select`]="{ item, isSelected, select }">
        <v-checkbox :input-value="isSelected" :disabled="!item.isSelectable" :aria-label="'Sélectionner la livraison ' + referenceLabel(item.orderReference)"
                    class="dispatch-checkbox" hide-details @change="select(Boolean($event))" />
      </template>
      <template #[`item.orderReference`]="{ item }">
        <strong class="dispatch-reference">{{ referenceLabel(item.orderReference) }}</strong>
        <div v-if="addressLabel(item.addressSnapshot)" class="destination">
          {{ addressLabel(item.addressSnapshot) }}
          <span v-if="item.distanceMeters != null" class="destination-distance" title="Distance à vol d’oiseau depuis le restaurant">
            · {{ distanceLabel(item.distanceMeters) }}
          </span>
        </div>
      </template>
      <template #[`item.preparationStatus`]="{ item }">
        <OrderPreparationStatus :value="item.preparationStatus" show-unknown />
      </template>
      <template #[`item.financials.grand_total`]="{ item }">
        <div class="dispatch-total">{{ totalLabel(item.financials) }}</div>
      </template>
      <template #[`item.paymentStatus`]="{ item }">
        <OrderPaymentStatus :delivery="item" />
      </template>
      <template #[`item.deliveryStatus`]="{ item }"><DeliveryStatus :value="item.deliveryStatus" /></template>
      <template #[`item.courierId`]="{ item }">{{ courierName(item.courierId) }}</template>
      <template #[`item.actions`]="{ item }">
        <div class="row-actions">
          <v-btn v-if="primaryAction(item)" outlined small color="primary" class="se-order-action text-none" @click="openAction(item, primaryAction(item))">
            {{ primaryAction(item) === 'assign' ? 'Attribuer' : 'Résoudre' }}
            <v-icon small right>{{ primaryAction(item) === 'assign' ? 'mdi-account-plus-outline' : 'mdi-alert-circle-outline' }}</v-icon>
          </v-btn>
          <v-btn outlined small class="se-order-action se-order-action--details text-none" :aria-label="'Voir le détail de ' + item.orderReference" @click="openDetails(item)">
            Détails <v-icon small right>mdi-information-outline</v-icon>
          </v-btn>
          <v-menu v-if="secondaryActions(item).length" offset-y>
            <template #activator="{ on, attrs }"><v-btn icon title="Autres actions" :aria-label="'Actions pour ' + item.orderReference" v-bind="attrs" v-on="on"><v-icon>mdi-dots-vertical</v-icon></v-btn></template>
            <v-list dense><v-list-item v-for="action in secondaryActions(item)" :key="action" @click="action === 'refund' ? openRefund(item) : openAction(item, action)"><v-list-item-title>{{ actionLabel(action) }}</v-list-item-title></v-list-item></v-list>
          </v-menu>
        </div>
      </template>
    </v-data-table>
    <DeliveryDetailsDialog :value="detailsOpen" :delivery="detailsDelivery" :loading="detailsLoading" :error="detailsError"
                           :courier-name="courierName(detailsDelivery && detailsDelivery.courierId)" :order-link="detailsOrderLink" @input="!$event && closeDetails()" />
    <v-dialog :value="cancelTargets.length > 0" max-width="520" persistent aria-labelledby="cancel-delivery-title">
      <v-card class="se-modal">
        <v-card-title id="cancel-delivery-title" class="se-modal-title">{{ cancelTargets.length === 1 ? 'Annuler la livraison ?' : `Annuler ${cancelTargets.length} livraisons ?` }}</v-card-title>
        <v-card-text>
          <p>{{ cancelTargets.map(row => referenceLabel(row.orderReference)).join(', ') }}</p>
          <p>Les livraisons iront dans l’historique. Tout remboursement se fait séparément.</p>
          <v-textarea v-model="cancelReason" label="Motif de l’annulation" outlined rows="2" maxlength="2000" :disabled="cancelLoading" />
        </v-card-text>
        <v-card-actions class="se-modal-actions">
          <v-spacer />
          <v-btn outlined class="se-modal-action se-modal-action--secondary text-none" :disabled="cancelLoading" @click="cancelTargets = []">Retour</v-btn>
          <v-btn color="error" depressed class="se-modal-action se-modal-action--danger text-none" :disabled="!cancelReason.trim()" :loading="cancelLoading" @click="confirmCancellation">Confirmer l’annulation</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
    <v-dialog :value="actionOpen" max-width="560" persistent>
      <v-card class="se-modal"><v-card-title class="se-modal-title">{{ actionLabel(operation) }}</v-card-title><v-card-text>
        <v-alert v-if="operator.error" type="error" text role="alert">{{ operator.error }}</v-alert>
        <p v-if="selected">{{ currentDelivery.orderReference }} · {{ statusLabel(currentDelivery.deliveryStatus) }}</p>
        <p v-if="operation === 'cancel'">L’annulation concerne la livraison. Les paiements se traitent séparément.</p>
        <v-alert v-if="operation === 'assign' && !availableCouriers.length && !pending" type="info" text>Aucun livreur disponible. Le livreur doit se rendre disponible dans son espace avant de recevoir une commande.</v-alert>
        <v-alert v-if="pending" type="warning" text>{{ pending.status === 'conflict' ? 'Etat serveur relu. Une nouvelle confirmation est requise.' : 'Tentative conservee. La reprise utilise la meme demande.' }}</v-alert>
        <v-select v-if="operation === 'resolveIssue'" v-model="resolutionAction" :items="resolutions" label="Resolution" outlined dense :disabled="locked" />
        <v-select v-if="operation === 'assign' || (operation === 'resolveIssue' && resolutionAction === 'retry')" v-model="courierId" :items="availableCouriers" item-text="username" item-value="id" label="Livreur disponible" outlined dense :disabled="locked" />
        <v-textarea v-if="operation !== 'assign'" v-model="reason" label="Motif" outlined rows="3" maxlength="2000" :disabled="locked" />
        <v-checkbox v-if="operation === 'resolveIssue' && currentDelivery.courierId != null && ['return', 'retry'].includes(resolutionAction)" v-model="physicalTransferConfirmed" label="Transfert physique ou retour au restaurant confirme" :disabled="locked" />
        <v-alert v-if="operation === 'correctTerminal'" type="warning" text>Reouverture en probleme avec le contexte conserve dans le journal. Paiement, stock et especes restent a traiter separement.</v-alert>
      </v-card-text><v-card-actions class="se-modal-actions"><v-spacer /><v-btn outlined class="se-modal-action se-modal-action--secondary text-none" :disabled="locked" @click="actionOpen = false">Fermer</v-btn><v-btn color="primary" depressed class="se-modal-action text-none" :loading="sending" :disabled="!actionValid || sending || (pending && pending.status === 'conflict' && !pending.reloaded)" @click="confirmAction(Boolean(pending && pending.status === 'conflict'))">{{ pending && pending.status === 'unresolved' ? 'Reprendre la tentative' : pending && pending.status === 'conflict' ? 'Confirmer le nouvel état' : 'Confirmer' }}</v-btn></v-card-actions></v-card>
    </v-dialog>
    <v-dialog :value="refundOpen" max-width="600" persistent>
      <v-card class="se-modal"><v-card-title class="se-modal-title">Remboursement manuel complet</v-card-title><v-card-text>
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
      </v-card-text><v-card-actions class="se-modal-actions"><v-spacer /><v-btn outlined class="se-modal-action se-modal-action--secondary text-none" :disabled="refundLocked" @click="refundOpen = false">Fermer</v-btn><v-btn v-if="!refundResult" color="primary" depressed class="se-modal-action text-none" :loading="refundSending" :disabled="!refundValid || refundSending || (refundPending && refundPending.status === 'conflict' && !refundPending.reloaded)" @click="confirmRefund(Boolean(refundPending && refundPending.status === 'conflict'))">{{ refundLocked ? 'Reprendre la tentative' : refundPending ? 'Confirmer à nouveau' : 'Confirmer la restitution' }}</v-btn></v-card-actions></v-card>
    </v-dialog>
  </section>
</template>

<script>
import { operatorIdentity } from '@/store/delivery'
import DeliveryDetailsDialog from '@/components/delivery/DeliveryDetailsDialog.vue'
import DeliveryStatus from '@/components/delivery/DeliveryStatus.vue'
import OrderPaymentStatus from '@/components/orders/OrderPaymentStatus.vue'
import OrderPreparationStatus from '@/components/orders/OrderPreparationStatus.vue'
import price from '@/helpers/price'
const { v4: refundReadKey } = require('uuid')
const { canAccessModule, isDeliveryAdmin } = require('@/helpers/staffRoles')
const { deliveryAddressLabel, deliveryStatus } = require('@/helpers/deliveryPresentation')
export default {
  components: { DeliveryDetailsDialog, DeliveryStatus, OrderPaymentStatus, OrderPreparationStatus },
  mixins: [price],
  data: () => ({ filter: 'operational', search: '', selected: null, operation: '', actionOpen: false, detailsOpen: false,
    requestedAvailability: null, availabilityError: '',
    cancelSelection: [], cancelTargets: [], cancelReason: '', cancelLoading: false, cancelFeedback: null,
    detailsDelivery: null, detailsRequest: null, detailsLoading: false, detailsError: '',
    courierId: null, reason: '', resolutionAction: 'resume', physicalTransferConfirmed: false,
    refundOpen: false, refundLoading: false, refundReadId: null, refundReadFailed: false, returnSource: null, refundConfirmed: false, refundResult: null,
    historyLabel: 'Jusqu’à 100 commandes récentes livrées, annulées ou en échec.',
    filters: [{ text: 'En activité', value: 'operational' }, { text: 'À attribuer', value: 'unassigned' },
      { text: 'En cours', value: 'ongoing' }, { text: 'À résoudre', value: 'issue' }, { text: 'Historique', value: 'closed' }],
    headers: [{ text: 'Commande / destination', value: 'orderReference' }, { text: 'État de la livraison', value: 'deliveryStatus' },
      { text: 'Livreur', value: 'courierId' }, { text: 'Préparation', value: 'preparationStatus' },
      { text: 'Total', value: 'financials.grand_total' }, { text: 'Paiement', value: 'paymentStatus' },
      { text: 'Actions', value: 'actions', sortable: false }],
    resolutionOptions: [{ text: 'Reprendre', value: 'resume' }, { text: 'Nouvelle tentative', value: 'retry' }, { text: 'Retour restaurant', value: 'return' },
      { text: 'Clore en echec', value: 'fail' }, { text: 'Annuler la livraison', value: 'cancel' }, { text: 'Livree avec impaye', value: 'confirm_unpaid_delivery' }] }),
  computed: {
    identity() { return operatorIdentity(this.$store.state) },
    operator() { return this.$store.state.delivery.operator },
    canManageAvailability() {
      return this.operator.identity === this.identity && Boolean(this.operator.settings) && isDeliveryAdmin(this.$store.state.users.user)
    },
    deliveryEnabled() { return this.operator.settings?.enabled === true },
    pendingAttempts() {
      return Object.entries(this.operator.pending).filter(([slot, pending]) => pending && /^(assign|cancel|reportIssue|resolveIssue|correctTerminal|refund):/.test(slot))
        .map(([slot, pending]) => ({ slot, pending, operation: slot.split(':')[0], deliveryId: slot.split(':')[1] }))
        .filter(attempt => attempt.operation !== 'correctTerminal' || isDeliveryAdmin(this.$store.state.users.user))
    },
    busy() { return this.operator.loading > 0 },
    detailsOrderLink() {
      const { activeOrderId, archivedOrderId } = this.detailsDelivery || {}
      const user = this.$store.state.users.user
      if (!user || this.operator.identity !== this.identity) return null
      const validId = id => /^[1-9]\d*$/.test(String(id))
      const hasModule = module => canAccessModule(user.access, module, user.module_permissions, user.is_primary_admin)
      if (validId(activeOrderId) && hasModule('orders')) return { path: `/orders/detail/${activeOrderId}`, label: 'Ouvrir en caisse' }
      if (validId(archivedOrderId) && hasModule('history')) return { path: `/history/ticket/${archivedOrderId}`, label: 'Voir le ticket' }
      return null
    },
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
    filteredMissions() {
      const query = (this.search || '').trim().toLocaleLowerCase()
      return this.missionGroups[this.filter].filter(row =>
        `${this.referenceLabel(row.orderReference)} ${this.courierName(row.courierId)} ${this.addressLabel(row.addressSnapshot)}`.toLocaleLowerCase().includes(query))
        .map(row => ({
          ...row,
          isSelectable: (row.allowedActions || []).includes('cancel') && !this.operator.pending[`cancel:${row.id}`],
        }))
    },
    selectedCancellable() {
      const ids = new Set(this.cancelSelection.map(row => row.id))
      return this.filteredMissions.filter(row => row.isSelectable && ids.has(row.id))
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
      (this.operation !== 'cancel' || (this.currentDelivery.allowedActions || []).includes('cancel')) &&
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
  watch: {
    identity() { this.resetPrivateState() },
    'operator.settings'() { this.availabilityError = '' },
    filter() { this.cancelSelection = [] },
    search() { this.cancelSelection = [] },
  },
  beforeDestroy() { this.resetPrivateState() },
  methods: {
    resetPrivateState() { Object.assign(this.$data, this.$options.data.call(this)) },
    currentIdentity(identity) { return !this._isDestroyed && identity === this.identity },
    async setDeliveryAvailability(enabled) {
      if (!this.canManageAvailability || this.requestedAvailability !== null || enabled === this.deliveryEnabled) return
      const identity = this.identity
      this.requestedAvailability = enabled
      this.availabilityError = ''
      try {
        await this.$nextTick()
        if (!this.currentIdentity(identity)) return
        const settings = this.operator.settings
        if (enabled && (!settings.origin || !settings.maxDistanceMeters || !settings.bands.length || settings.fiscalPolicy.vatRate === null)) {
          this.availabilityError = 'Dans Réglages de livraison, enregistrez l’adresse de départ, au moins un palier de frais et la TVA avant d’activer la livraison.'
          return
        }
        const payload = { ...settings, enabled }
        delete payload.originDisplay
        await this.$store.dispatch('delivery/operatorSaveSettings', payload)
      } finally {
        if (this.currentIdentity(identity)) this.requestedAvailability = null
      }
    },
    money(cents) { return ((cents || 0) / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' }) },
    courierName(id) { const row = [...this.operator.couriers, ...this.operator.holders].find(row => String(row.id) === String(id)); return row ? row.username : id ? `Livreur #${id}` : 'Aucun livreur' },
    addressLabel(address) { return deliveryAddressLabel(address || undefined) },
    referenceLabel(reference) {
      const number = String(reference ?? '').trim()
      return number && (number.startsWith('#') ? number : `#${number}`)
    },
    distanceLabel(meters) {
      return new Intl.NumberFormat('fr-FR', { style: 'unit', unit: 'kilometer', maximumFractionDigits: 2 }).format(meters / 1000)
    },
    totalLabel(financials) {
      const total = financials?.grand_total
      return total == null ? '—' : this.formatCurrency(total)
    },
    statusLabel(value) { return deliveryStatus(value).label },
    actionLabel(value) { return { assign: 'Choisir le livreur', cancel: 'Annuler la livraison', reportIssue: 'Signaler un problème', resolveIssue: 'Résoudre le problème', correctTerminal: 'Corriger une livraison clôturée', refund: 'Remboursement manuel complet' }[value] || '' },
    primaryAction(item) {
      const actions = item.allowedActions || []
      if (item.deliveryStatus === 'unassigned' && actions.includes('assign')) return 'assign'
      if (item.deliveryStatus === 'issue' && actions.includes('resolveIssue')) return 'resolveIssue'
      return null
    },
    secondaryActions(item) { return this.actionsFor(item).filter(action => action !== 'cancel' && action !== this.primaryAction(item)) },
    openCancellation() {
      this.cancelReason = ''
      this.cancelFeedback = null
      this.cancelTargets = this.selectedCancellable
    },
    async confirmCancellation() {
      const reason = this.cancelReason.trim()
      if (this.cancelLoading || !reason || !this.cancelTargets.length) return
      const identity = this.identity
      const targets = this.cancelTargets
      const failures = []
      this.cancelLoading = true
      try {
        for (const row of targets) {
          if (!this.currentIdentity(identity)) return
          const result = await this.$store.dispatch('delivery/operatorCommand', {
            operation: 'cancel', deliveryId: row.id, expectedVersion: row.version, reason,
          }).catch(() => null)
          if (!result) failures.push(this.referenceLabel(row.orderReference))
        }
        if (!this.currentIdentity(identity)) return
        const count = targets.length - failures.length
        const success = count === 1 ? '1 livraison annulée.' : `${count} livraisons annulées.`
        this.cancelFeedback = failures.length
          ? { type: 'warning', text: `${count ? success + ' ' : ''}Annulation non confirmée pour ${failures.join(', ')}. Vérifiez leur état avant de réessayer.` }
          : { type: 'success', text: success }
        this.cancelSelection = []
        this.cancelTargets = []
      } finally {
        if (this.currentIdentity(identity)) this.cancelLoading = false
      }
    },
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
    closeDetails() {
      this.detailsOpen = false
      this.detailsDelivery = null
      this.detailsRequest = null
      this.detailsLoading = false
      this.detailsError = ''
    },
    async openDetails(item) {
      const identity = this.identity
      const request = Symbol('delivery details')
      this.detailsOpen = true
      this.detailsDelivery = null
      this.detailsRequest = request
      this.detailsLoading = true
      this.detailsError = ''
      const detail = await this.$store.dispatch('delivery/operatorLoad', { resource: 'detail', deliveryId: item.id })
      if (!this.currentIdentity(identity) || this.detailsRequest !== request) return
      this.detailsLoading = false
      this.detailsDelivery = detail
      if (!detail) this.detailsError = 'Impossible de lire la commande. Actualisez les livraisons et réessayez.'
    },
    openAction(item, operation) {
      this.selected = item; this.operation = operation; this.courierId = item.courierId; this.reason = ''; this.resolutionAction = 'resume'; this.physicalTransferConfirmed = false; this.actionOpen = true
    },
    async confirmAction(reconfirm = false) {
      if (!this.selected || !this.actionValid) return
      const identity = this.identity
      const result = await this.$store.dispatch('delivery/operatorCommand', { operation: this.operation, deliveryId: this.selected.id,
        expectedVersion: this.currentDelivery.version, courierId: this.courierId, reason: this.reason, action: this.resolutionAction, physicalTransferConfirmed: this.physicalTransferConfirmed, reconfirm })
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
.section-help, .destination { color: var(--se-color-text-muted); }
.section-help { margin: 12px 14px; }
.destination { margin-top: 2px; font-size: var(--se-font-meta); }
.destination-distance { display: inline-block; white-space: nowrap; }
.dispatch-reference { color: var(--se-color-text); font-size: var(--se-font-title-sm); }
.dispatch-total { color: var(--se-color-text); font-weight: var(--se-weight-semibold); font-variant-numeric: tabular-nums; white-space: nowrap; }
.delivery-overview {
  display: flex;
  flex-wrap: wrap;
  align-items: stretch;
  gap: var(--se-space-3);
  padding: var(--se-space-3) var(--se-space-4);
  border-bottom: 1px solid var(--se-color-border-soft);
  background: var(--se-color-bg);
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
.dispatch-toolbar { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px; min-height: 64px; padding: 10px 14px; }
.dispatch-availability {
  display: inline-flex; align-items: center; min-height: 44px; padding: 0 14px 0 10px;
  background: var(--se-color-surface-muted); border: 1px solid var(--se-color-border-soft); border-radius: var(--se-radius-pill);
}
.dispatch-availability-switch ::v-deep .v-label { color: var(--se-color-text-body); font-size: var(--se-font-small); font-weight: var(--se-weight-semibold); }
.dispatch-filters { display: flex; flex-wrap: wrap; gap: 4px; }
.dispatch-filters .v-btn { padding: 0 10px; }
.dispatch-filters .filter-selected { color: var(--se-color-primary-hover); background: var(--se-color-primary-soft); }
.dispatch-search { flex: 1 1 230px; max-width: 360px; }
.dispatch-table { border-radius: 0 0 var(--se-radius-md) var(--se-radius-md); }
.dispatch-checkbox { margin: 0; padding: 0; }
.row-actions { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.row-actions .v-btn.se-order-action { min-height: 32px; }
.pending-attempts { display: flex; flex-wrap: wrap; gap: 8px; padding: 12px 14px 0; }
.pending-attempts .v-btn { max-width: 100%; height: auto; min-height: 44px; }
.pending-attempts ::v-deep .v-btn__content { white-space: normal; overflow-wrap: anywhere; }
::v-deep .v-data-table__wrapper { overflow-x: auto; }
::v-deep td { overflow-wrap: anywhere; }
@media (max-width: 799px) {
  .dispatch-search { max-width: none; }
  .dispatch-table ::v-deep .v-data-table__mobile-row { padding: 6px 12px; gap: 8px; height: auto; min-height: 44px; }
  .dispatch-table ::v-deep .v-data-table__mobile-row__header { flex-shrink: 0; max-width: 50%; }
  .row-actions { justify-content: flex-end; }
  .row-actions .v-btn.se-order-action { min-height: 44px; }
}
</style>
