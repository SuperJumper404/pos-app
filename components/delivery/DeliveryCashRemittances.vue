<template>
  <section class="cash-workspace" aria-labelledby="delivery-cash-title">
    <h2 id="delivery-cash-title">Remettre les espèces à la caisse</h2>
    <p class="section-help">Sélectionnez la personne qui remet l’argent encaissé lors des livraisons, puis comptez et saisissez le montant reçu.</p>
    <v-select :value="courierId" :items="holders" item-text="username" item-value="id" label="Personne qui remet les espèces" class="holder-select" outlined dense clearable :disabled="sending || adjustSending" :loading="busy && !holders.length" no-data-text="Aucune personne disponible" @change="selectHolder" />
    <v-alert v-if="balanceError" type="error" text>
      {{ balanceError }}
      <v-btn outlined class="se-order-action text-none ml-2" @click="loadBalance(courierId)">Réessayer</v-btn>
    </v-alert>
    <v-progress-linear v-if="balanceLoading" indeterminate aria-label="Chargement du solde d’espèces" />
    <template v-if="balance">
      <div class="cash-handover">
        <div class="cash-expected">
          <h3>À remettre à la caisse</h3>
          <strong>{{ money(balance.remainingDueCents) }}</strong>
          <p v-if="balance.remainingDueCents === 0">Aucune somme à remettre pour le moment.</p>
          <p v-else-if="ownBalance">Un autre membre de l’équipe doit enregistrer votre remise.</p>
        </div>
        <v-form v-if="(balance.remainingDueCents > 0 && !ownBalance) || pending" class="cash-receipt" @submit.prevent="confirmRemittance(Boolean(pending && pending.status === 'conflict'))">
          <v-text-field v-model="received" label="Montant reçu" suffix="€" inputmode="decimal" outlined dense :error-messages="receivedError" :disabled="locked || balanceLoading || Boolean(balanceError)" />
          <p v-if="remittanceDifference !== null" class="cash-difference" :class="{ 'cash-difference--warning': remittanceDifference !== 0 }" role="status">
            <template v-if="remittanceDifference < 0">Manque à la remise de {{ money(-remittanceDifference) }}</template>
            <template v-else-if="remittanceDifference > 0">Excédent à la remise de {{ money(remittanceDifference) }}</template>
            <template v-else>Le montant reçu correspond au montant attendu.</template>
          </p>
          <v-btn type="submit" color="primary" depressed class="se-order-action text-none" :loading="sending" :disabled="!remittanceValid || sending || (pending && pending.status === 'conflict' && !pending.reloaded)">{{ locked ? 'Vérifier la remise' : pending ? 'Confirmer avec le solde actualisé' : 'Enregistrer la remise' }}<v-icon small right>mdi-cash-check</v-icon></v-btn>
        </v-form>
      </div>
      <v-alert v-if="pending" type="warning" text class="mt-4">{{ pending.status === 'conflict' ? 'Le solde a changé. Vérifiez le montant à remettre avant de confirmer.' : 'La remise attend une confirmation. Vérifiez son résultat avant d’enregistrer une nouvelle remise.' }}</v-alert>
      <v-alert v-if="result" type="success" text role="status" class="mt-4"><strong>Remise enregistrée #{{ result.remittanceId }}</strong><div>{{ money(result.receivedCents) }} reçus sur {{ money(result.expectedCents) }} attendus.</div><div>Écart de {{ money(result.discrepancyCents) }} · solde restant de {{ money(result.remainingDueCents) }}.</div></v-alert>
      <h3 class="cash-history-title">Historique des remises</h3>
      <v-data-table v-bind="tableLabels" :headers="remittanceHeaders" :items="balance.remittances" item-key="remittanceId" class="se-order-table" dense :items-per-page="10" no-data-text="Aucune remise enregistrée pour cette personne.">
        <template #[`item.expectedCents`]="{ item }">{{ money(item.expectedCents) }}</template><template #[`item.receivedCents`]="{ item }">{{ money(item.receivedCents) }}</template><template #[`item.discrepancyCents`]="{ item }">{{ money(item.discrepancyCents) }}</template>
      </v-data-table>
      <details class="cash-ledger">
        <summary>Détail du solde d’espèces</summary>
        <dl class="cash-summary">
          <div><dt>Espèces encaissées</dt><dd>{{ money(balance.collectedCents) }}</dd></div>
          <div><dt>Remises reçues</dt><dd>{{ money(balance.receivedCents) }}</dd></div>
          <div><dt>Écarts cumulés</dt><dd>{{ money(balance.discrepancyCents) }}</dd></div>
          <div><dt>Excédent à rapprocher</dt><dd>{{ money(balance.surplusCents) }}</dd></div>
        </dl>
        <h3 class="mb-2">Encaissements par livraison</h3>
        <v-data-table v-bind="tableLabels" :headers="sourceHeaders" :items="balance.collections" item-key="collectionId" class="se-order-table" dense :items-per-page="10" no-data-text="Aucun encaissement en espèces.">
          <template #[`item.collectedCents`]="{ item }">{{ money(item.collectedCents) }}</template><template #[`item.allocatedCents`]="{ item }">{{ money(item.allocatedCents) }}</template><template #[`item.refundedCents`]="{ item }">{{ money(item.refundedCents) }}</template><template #[`item.remainingDueCents`]="{ item }">{{ money(item.remainingDueCents) }}</template>
        </v-data-table>
        <h3 class="mt-4 mb-2">Restitutions aux clients</h3>
        <v-data-table v-bind="tableLabels" :headers="refundHeaders" :items="balance.refunds" item-key="refundId" class="se-order-table" dense :items-per-page="10" no-data-text="Aucune restitution confirmée."><template #[`item.amountCents`]="{ item }">{{ money(item.amountCents) }}</template><template #[`item.dueReductionCents`]="{ item }">{{ money(item.dueReductionCents) }}</template></v-data-table>
        <h3 class="mt-4 mb-2">Corrections de solde</h3>
        <v-data-table v-bind="tableLabels" :headers="adjustmentHeaders" :items="balance.adjustments" item-key="adjustmentId" class="se-order-table" dense :items-per-page="10" no-data-text="Aucune correction enregistrée."><template #[`item.deltaDueCents`]="{ item }">{{ money(item.deltaDueCents) }}</template></v-data-table>
      </details>
      <details v-if="admin" class="cash-ledger">
        <summary>Corriger le solde d’espèces</summary>
        <div class="cash-adjustment">
          <v-select v-model="collectionId" :items="collectionOptions" label="Encaissement concerné" outlined dense clearable :disabled="adjustLocked" />
          <v-select v-model="remittanceId" :items="remittanceOptions" label="Remise concernée" outlined dense clearable :disabled="adjustLocked" />
          <v-text-field v-model="delta" label="Montant à ajouter ou retirer" suffix="€" inputmode="decimal" outlined dense :disabled="adjustLocked" />
          <v-textarea v-model="reason" label="Motif de la correction" rows="2" outlined maxlength="2000" :disabled="adjustLocked" />
          <v-alert v-if="adjustPending" type="warning" text>Une correction attend une confirmation. Vérifiez le solde avant de poursuivre.</v-alert>
          <v-btn color="primary" depressed class="se-order-action text-none" :disabled="!adjustValid || adjustSending || (adjustPending && adjustPending.status === 'conflict' && !adjustPending.reloaded)" :loading="adjustSending" @click="confirmAdjustment(Boolean(adjustPending && adjustPending.status === 'conflict'))">{{ adjustLocked ? 'Vérifier la correction' : 'Confirmer la correction' }}</v-btn>
        </div>
      </details>
    </template>
    <p v-else-if="courierId == null && !busy && !holders.length" class="section-help">Aucune personne ne peut remettre d’espèces pour cet établissement.</p>
  </section>
</template>

<script>
const { isDeliveryAdmin } = require('@/helpers/staffRoles')
const parseAmount = value => {
  const text = String(value).trim().replace(',', '.')
  if (!/^-?\d+(\.\d{1,2})?$/.test(text)) return null
  const [whole, fraction = ''] = text.replace('-', '').split('.')
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
  return Number.isSafeInteger(cents) ? cents * (text.startsWith('-') ? -1 : 1) : null
}
export default {
  data: () => ({ courierId: null, received: '', result: null, balanceError: '', balanceLoading: false, balanceRequest: 0, collectionId: null, remittanceId: null, delta: '', reason: '',
    tableLabels: { headerProps: { sortByText: 'Trier par' }, footerProps: { itemsPerPageText: 'Lignes par page', itemsPerPageAllText: 'Toutes', pageText: '{0}–{1} sur {2}' } },
    remittanceHeaders: [{ text: 'Date (UTC)', value: 'createdAt' }, { text: 'Remise', value: 'remittanceId' }, { text: 'Attendu', value: 'expectedCents' }, { text: 'Reçu', value: 'receivedCents' }, { text: 'Écart', value: 'discrepancyCents' }],
    sourceHeaders: [{ text: 'Encaissement', value: 'collectionId' }, { text: 'Encaissé', value: 'collectedCents' }, { text: 'Remis à la caisse', value: 'allocatedCents' }, { text: 'Restitué par le livreur', value: 'refundedCents' }, { text: 'Reste à remettre', value: 'remainingDueCents' }],
    adjustmentHeaders: [{ text: 'Date UTC', value: 'createdAt' }, { text: 'Source encaissement', value: 'collectionId' }, { text: 'Source remise', value: 'remittanceId' }, { text: 'Variation', value: 'deltaDueCents' }, { text: 'Motif', value: 'reason' }],
    refundHeaders: [{ text: 'Date (UTC)', value: 'createdAt' }, { text: 'Restitution', value: 'refundId' }, { text: 'Source', value: 'returnSource' }, { text: 'Montant', value: 'amountCents' }, { text: 'Réduction du solde', value: 'dueReductionCents' }] }),
  computed: {
    operator() { return this.$store.state.delivery.operator },
    admin() { return isDeliveryAdmin(this.$store.state.users.user) },
    busy() { return this.operator.loading > 0 },
    holders() { return this.operator.holders },
    balance() { return this.operator.balances[this.courierId] },
    ownBalance() { return this.courierId != null && Number(this.$store.state.users.user.id) === Number(this.courierId) },
    pending() { return this.operator.pending[`remit:${this.courierId}`] },
    locked() { return Boolean(this.pending && ['sending', 'unresolved'].includes(this.pending.status)) },
    sending() { return Boolean(this.pending && this.pending.status === 'sending') },
    receivedCents() { return parseAmount(this.received) },
    receivedError() {
      return !this.locked && this.received && (this.receivedCents === null || this.receivedCents < 0)
        ? 'Saisissez un montant positif ou nul, avec deux décimales au maximum.' : ''
    },
    remittanceDifference() {
      if (this.locked || !this.remittanceValid) return null
      return this.receivedCents - this.balance.remainingDueCents
    },
    remittanceValid() {
      return this.locked || Boolean(!this.balanceLoading && !this.balanceError && this.balance && this.balance.remainingDueCents > 0
        && this.receivedCents !== null && this.receivedCents >= 0 && !this.ownBalance)
    },
    collectionOptions() { return (this.balance && this.balance.collections || []).map(row => ({ text: `#${row.collectionId} / ${this.money(row.remainingDueCents)}`, value: row.collectionId })) },
    remittanceOptions() { return (this.balance && this.balance.remittances || []).map(row => ({ text: `#${row.remittanceId} / ${this.money(row.receivedCents)}`, value: row.remittanceId })) },
    adjustPending() { return this.operator.pending[`adjust:${this.courierId}`] },
    adjustLocked() { return Boolean(this.adjustPending && ['sending', 'unresolved'].includes(this.adjustPending.status)) },
    adjustSending() { return Boolean(this.adjustPending && this.adjustPending.status === 'sending') },
    adjustValid() { return this.adjustLocked || Boolean(this.admin && this.reason.trim() && (this.collectionId || this.remittanceId) && parseAmount(this.delta)) },
  },
  methods: {
    money(cents) { return ((cents || 0) / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' }) },
    async selectHolder(courierId) {
      this.courierId = courierId; this.received = ''; this.result = null; this.collectionId = null; this.remittanceId = null; this.delta = ''; this.reason = ''
      await this.loadBalance(courierId)
    },
    async loadBalance(courierId) {
      const request = ++this.balanceRequest
      this.balanceError = ''
      this.balanceLoading = courierId != null
      if (courierId == null) return
      const result = await this.$store.dispatch('delivery/operatorLoad', { resource: 'balance', courierId })
      if (this._isDestroyed || request !== this.balanceRequest) return
      this.balanceLoading = false
      if (!result) this.balanceError = 'Impossible de charger le solde. Réessayez avant d’enregistrer une remise.'
    },
    async confirmRemittance(reconfirm = false) {
      if (!this.remittanceValid) return
      this.result = await this.$store.dispatch('delivery/operatorCommand', { operation: 'remit', courierId: this.courierId, receivedCents: this.receivedCents, reconfirm })
    },
    async confirmAdjustment(reconfirm = false) {
      if (!this.admin || !this.adjustValid) return
      const result = await this.$store.dispatch('delivery/operatorCommand', { operation: 'adjust', courierId: this.courierId, collectionId: this.collectionId,
        remittanceId: this.remittanceId, deltaDueCents: parseAmount(this.delta), reason: this.reason, reconfirm })
      if (result) { this.delta = ''; this.reason = '' }
    },
  },
}
</script>

<style scoped>
.cash-workspace { max-width: 960px; }
h2 { font-size: 20px; font-weight: 600; }
h3 { font-size: 16px; font-weight: 600; }
.section-help { color: var(--se-color-text-muted); margin: 4px 0 16px; }
.holder-select { max-width: 420px; }
.cash-handover { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); border: 1px solid var(--se-color-border); border-radius: 12px; overflow: hidden; background: var(--se-color-surface); }
.cash-expected, .cash-receipt { padding: clamp(14px, 3vw, 24px); }
.cash-expected { background: var(--se-color-surface-muted); }
.cash-expected strong { display: block; margin: 4px 0; font-size: 28px; line-height: 1.2; font-variant-numeric: tabular-nums; }
.cash-expected p { margin: 8px 0 0; }
.cash-receipt { border-left: 1px solid var(--se-color-border); }
.cash-receipt .v-btn { height: auto; min-height: 44px; max-width: 100%; }
.cash-difference { font-size: 0.875rem; color: var(--se-color-success-ink); margin-bottom: 12px; }
.cash-difference--warning { color: var(--se-color-warning-ink); }
.cash-history-title { margin: 24px 0 8px; }
.cash-ledger { border-top: 1px solid var(--se-color-border); margin-top: 12px; }
.cash-ledger summary { padding: 12px 4px; min-height: 44px; cursor: pointer; font-weight: 600; }
.cash-summary { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 12px; margin: 8px 0 20px; }
.cash-summary dd { font-weight: 600; font-variant-numeric: tabular-nums; }
.cash-adjustment { max-width: 420px; padding: 8px 0 12px; }
::v-deep .v-btn__content { white-space: normal; }
@media (max-width: 599px) {
  .cash-handover { grid-template-columns: 1fr; }
  .cash-receipt { border-left: 0; border-top: 1px solid var(--se-color-border); }
}
</style>
