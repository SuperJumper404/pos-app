<template>
  <v-dialog :value="true" :persistent="busy" max-width="560" scrollable @input="!$event && close()">
    <v-card>
      <v-card-title class="d-flex justify-space-between">
        <div>
          <div class="text-h6">Diviser le paiement</div>
          <div class="text-body-2">Commande #{{ (snapshot && snapshot.orderNumber) || order.ordernumber || order.id }}</div>
        </div>
        <v-btn icon aria-label="Fermer" :disabled="busy" @click="close">
          <v-icon>mdi-close</v-icon>
        </v-btn>
      </v-card-title>
      <v-divider />
      <v-card-text class="pt-4">
        <v-alert v-if="error" dense outlined type="error" role="alert">{{ error }}</v-alert>
        <v-alert v-if="terminalNotice" dense outlined type="warning">{{ terminalNotice }}</v-alert>
        <v-progress-linear v-if="!snapshot && !error" indeterminate color="primary" />
        <template v-if="snapshot && !snapshot.receiptId">
          <dl class="split-totals" aria-live="polite">
            <div>
              <dt>Total</dt>
              <dd>{{ money(snapshot.totalCents) }}</dd>
            </div>
            <div>
              <dt>Encaissé</dt>
              <dd>{{ money(snapshot.totalCents - snapshot.remainingCents) }}</dd>
            </div>
            <div class="split-balance">
              <dt>Reste à encaisser</dt>
              <dd>{{ money(snapshot.remainingCents) }}</dd>
            </div>
          </dl>
          <ul v-if="snapshot.parts.length" class="split-parts">
            <li v-for="part in snapshot.parts" :key="part.requestId">
              <div>
                <strong>{{ part.paymentMethod }}</strong>
                <span :class="{ 'success--text text--darken-2': part.status === 'succeeded' }">{{ partStatus(part) }}</span>
              </div>
              <strong>{{ money(part.amountCents) }}</strong>
            </li>
          </ul>
          <v-alert v-if="pending" dense text type="info" class="mb-0 mt-4">
            {{ pending.status === 'creating' ? 'Le paiement est en cours de préparation.' : 'Présentez la carte sur le TPE Stripe et attendez la confirmation.' }}
          </v-alert>
          <div v-else-if="snapshot.remainingCents > 0 && !retry" class="split-fields mt-4">
            <v-text-field
              v-model="amount"
              outlined dense hide-details="auto" suffix="€" inputmode="decimal"
              label="Montant de la part" :disabled="busy"
            />
            <v-select
              v-model="method" :items="methods" outlined dense hide-details="auto"
              label="Moyen de paiement" :disabled="busy"
            />
            <p v-if="method && method !== stripeMethod" class="text-caption mb-0 split-help">
              Enregistrez cette part après avoir reçu le paiement.
            </p>
            <p v-else-if="method === stripeMethod" class="text-caption mb-0 split-help">
              Présentez la carte sur {{ readerLabel }} après l’envoi.
            </p>
            <div v-if="!stripeReady && !readerLoading" class="split-help">
              <p class="text-caption mb-0">{{ readerNotice }}</p>
              <v-btn v-if="stripeSelected" text small color="primary" class="px-0 text-none" @click="loadReader">
                Revérifier le TPE
              </v-btn>
            </div>
          </div>
        </template>
      </v-card-text>
      <v-divider />
      <v-card-actions class="split-actions px-4 py-3">
        <v-btn text class="text-none" :disabled="busy" @click="close">Fermer</v-btn>
        <div class="split-buttons">
          <v-btn v-if="snapshot && snapshot.receiptId" depressed color="primary" class="text-none" @click="emitReceipt(snapshot.receiptId)">
            Voir le ticket
          </v-btn>
          <template v-else-if="pending">
            <v-btn v-if="pending.canCancel" outlined class="text-none" :disabled="busy" @click="cancelPart">Annuler la part</v-btn>
            <v-btn v-if="pending.status === 'creating'" depressed color="primary" class="text-none" :loading="busy" @click="resumePart">
              Reprendre
            </v-btn>
            <v-progress-circular v-else indeterminate color="primary" size="22" width="2" aria-label="Paiement en attente" />
          </template>
          <v-btn v-else-if="retry" depressed color="primary" class="text-none" :loading="busy" @click="addPart(retry)">Réessayer cette part</v-btn>
          <v-btn v-else-if="!express && snapshot && snapshot.remainingCents === 0" depressed color="primary" class="text-none" :loading="busy" @click="finish">
            Clôturer et voir le ticket
          </v-btn>
          <v-btn v-else-if="snapshot" depressed color="primary" class="text-none" :loading="busy" :disabled="!validPart" @click="submit">
            {{ method === stripeMethod ? 'Envoyer au TPE' : 'Enregistrer la part' }}
          </v-btn>
          <v-btn v-else-if="error" depressed color="primary" class="text-none" @click="refresh">Réessayer</v-btn>
          <v-btn v-if="canDiscard" text color="error" class="text-none" :disabled="busy" @click="discardOrder">
            Annuler la commande
          </v-btn>
        </div>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script>
import { v4 as uuid } from 'uuid'
import price from '@/helpers/price'
import { parseDeclarationCents } from '@/helpers/cashReconciliation'
import { getPaymentMethodOptions } from '@/helpers/paymentMethods'
import { terminalErrorMessage, terminalProvider, terminalReaderLabel } from '@/helpers/stripeTerminal'

const stripeMethod = 'TPE Stripe'
const manualMethods = ['Carte bancaire', 'Espèces', 'Ticket restaurant', 'Chèque']
const partLabels = {
  creating: 'Préparation en cours',
  processing: 'En attente du terminal',
  succeeded: 'Confirmé',
  canceled: 'Annulé',
  failed: 'Refusé ou indisponible',
}

export default {
  mixins: [price],
  props: {
    order: { type: Object, required: true },
    express: { type: Boolean, default: false },
  },
  data() {
    return {
      snapshot: null, error: '', terminalNotice: '', busy: false, timer: null, reader: null,
      readerLoading: false, readerLookupFailed: false,
      method: '', amount: '', retry: null, stripeMethod, closed: false, actorKey: null,
    }
  },
  computed: {
    retryKey() {
      const user = this.$store.get('users/user')
      return `cashregister:split:${user?.shopid}:${user?.id}:${this.order.id}`
    },
    stripeSelected() {
      return terminalProvider(this.$store.get('shop/active_payment_provider')) === 'stripe'
    },
    stripeReady() {
      const user = this.$store.get('users/user')
      return Boolean(this.stripeSelected && this.reader?.isActive && this.reader.status === 'online' &&
        terminalProvider(this.reader) === 'stripe' && Number(this.reader.assignedUserId) === Number(user?.id))
    },
    readerLabel() {
      return this.reader ? terminalReaderLabel(this.reader) : stripeMethod
    },
    readerNotice() {
      if (!this.stripeSelected) return 'Les paiements sur TPE Stripe sont disponibles quand Stripe est actif pour les TPE.'
      if (this.readerLookupFailed) return 'La vérification du TPE Stripe a échoué.'
      if (!this.reader?.isActive) return 'Aucun TPE Stripe actif n’est affecté à cette caisse. Vérifiez l’affectation dans les réglages.'
      return `${this.readerLabel} est hors ligne. Vérifiez sa connexion puis actualisez.`
    },
    methods() {
      const configured = this.$store.get('shop/shop_payment_methods')
      const manual = getPaymentMethodOptions(configured)
        .filter(option => manualMethods.includes(option.value))
        .map(option => option.value === 'Carte bancaire' ? { ...option, text: 'Carte bancaire · TPE externe' } : option)
      return this.stripeReady ? [{ text: stripeMethod, value: stripeMethod }, ...manual] : manual
    },
    pending() {
      return this.snapshot?.parts?.find(part => ['creating', 'processing'].includes(part.status)) || null
    },
    canDiscard() {
      return this.express && this.snapshot && !this.snapshot.paid && !this.retry &&
        !this.pending && this.snapshot.remainingCents === this.snapshot.totalCents
    },
    validPart() {
      const cents = parseDeclarationCents(this.amount)
      const minimum = this.method === stripeMethod ? 50 : 1
      return this.methods.some(option => option.value === this.method) &&
        cents !== null && cents >= minimum && cents <= this.snapshot?.remainingCents
    },
  },
  mounted() {
    this.actorKey = this.retryKey
    try { this.retry = JSON.parse(sessionStorage.getItem(this.retryKey)) } catch (_) { this.retry = null }
    this.refresh()
    this.loadReader()
  },
  beforeDestroy() {
    this.closed = true
    clearTimeout(this.timer)
  },
  watch: {
    retryKey(next) {
      if (!this.actorKey || next === this.actorKey) return
      this.closed = true
      clearTimeout(this.timer)
      this.$emit('close')
    },
  },
  methods: {
    async loadReader() {
      if (!this.stripeSelected || this.readerLoading) return
      this.readerLoading = true
      try {
        const reader = await this.$store.dispatch('stripeTerminal/getCurrentReader', 'stripe')
        if (this.closed) return
        this.reader = reader || null
        this.readerLookupFailed = reader === false
      } catch (_) {
        this.reader = null
        this.readerLookupFailed = true
      } finally {
        this.readerLoading = false
      }
      if (this.stripeReady && !this.method) this.method = stripeMethod
      if (!this.stripeReady && this.method === stripeMethod) this.method = ''
    },
    money(cents) {
      return this.formatCurrency(cents / 100)
    },
    partStatus(part) {
      return partLabels[part.status] || part.status
    },
    close() {
      if (!this.busy) this.$emit('close')
    },
    emitReceipt(id) {
      this.rememberRetry(null)
      this.$emit('finished', id)
    },
    rememberRetry(part) {
      this.retry = part
      try {
        const key = this.actorKey || this.retryKey
        if (part) sessionStorage.setItem(key, JSON.stringify(part))
        else sessionStorage.removeItem(key)
      } catch (_) { /* The current dialog can retry without session storage. */ }
    },
    async request(path, data) {
      const url = `/baseurl/api/v1/cash-register/orders/${this.order.id}/split${path}`
      const config = {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
        skipGlobalErrorNotification: true,
        timeout: 20000,
      }
      const response = data === undefined ? await this.$axios.get(url, config) : await this.$axios.post(url, data, config)
      if (this.closed || this.actorKey !== this.retryKey) throw new Error('Cet encaissement est fermé.')
      return response.data.data
    },
    updateSnapshot(snapshot) {
      const wasPaid = this.snapshot?.paid
      this.snapshot = snapshot
      if (snapshot.receiptId || snapshot.paid || snapshot.parts?.some(part => part.requestId === this.retry?.requestId)) {
        this.rememberRetry(null)
      }
      if (this.express && snapshot.paid === true && !wasPaid) this.$emit('paid', snapshot)
    },
    scheduleCheck() {
      clearTimeout(this.timer)
      if (this.closed || !this.pending) return
      this.timer = setTimeout(() => this.refresh(), 2500)
    },
    async run(action, fallback) {
      if (this.busy || this.closed) return
      clearTimeout(this.timer)
      this.busy = true
      this.error = ''
      try {
        await action()
      } catch (error) {
        if (!this.closed) this.error = error.response?.data?.message || fallback
      } finally {
        this.busy = false
        this.scheduleCheck()
      }
    },
    refresh() {
      return this.run(async () => {
        const wasPending = this.pending
        this.updateSnapshot(await this.request(''))
        if (wasPending && !this.pending) {
          this.amount = ''
          this.terminalNotice = ''
        }
      }, 'Impossible de vérifier le paiement. Réessayez.')
    },
    submit() {
      if (this.validPart) return this.addPart({
        requestId: uuid(), amountCents: parseDeclarationCents(this.amount), paymentMethod: this.method,
      })
    },
    addPart(part) {
      return this.run(async () => {
        this.terminalNotice = ''
        this.rememberRetry(part)
        try {
          this.updateSnapshot(await this.request('/parts', part))
        } catch (error) {
          if ([400, 404, 409, 422].includes(error.response?.status)) this.rememberRetry(null)
          throw error
        }
        this.rememberRetry(null)
        this.terminalNotice = terminalErrorMessage(this.snapshot.terminalError) || ''
        if (!this.pending) this.amount = ''
      }, 'La réponse de la caisse est indisponible. Réessayez cette même part.')
    },
    resumePart() {
      const { requestId, amountCents, paymentMethod } = this.pending
      return this.addPart({ requestId, amountCents, paymentMethod })
    },
    cancelPart() {
      return this.run(async () => {
        this.updateSnapshot(await this.request(`/parts/${this.pending.requestId}/cancel`, {}))
        this.terminalNotice = terminalErrorMessage(this.snapshot.terminalError) || ''
      }, 'Impossible de vérifier l’annulation de la part.')
    },
    finish() {
      return this.run(async () => {
        const receipt = await this.request('/finish', {})
        this.emitReceipt(receipt.id)
      }, 'Le ticket doit être vérifié. Réessayez de clôturer.')
    },
    discardOrder() {
      if (!this.canDiscard || !window.confirm('Annuler cette commande en attente de paiement ?')) return
      return this.run(async () => {
        const result = await this.request('/discard', {})
        if (result.discarded) this.$emit('discarded')
      }, 'Impossible d’annuler cette commande.')
    },
  },
}
</script>

<style scoped>
.split-totals {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}
.split-totals > div {
  border: 1px solid var(--se-color-border);
  border-radius: var(--se-radius-sm);
  padding: 8px;
}
.split-totals dt, .split-parts span { font-size: 0.75rem; }
.split-totals dd { font-size: 1rem; font-weight: 700; margin: 0; }
.split-totals .split-balance {
  background: var(--se-color-primary-soft);
  color: var(--se-color-primary);
}
.split-parts { list-style: none; padding: 0; margin-top: 12px; }
.split-parts li {
  border-bottom: 1px solid var(--se-color-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 0;
}
.split-parts span { display: block; }
.split-fields { display: grid; grid-template-columns: minmax(100px, 1fr) minmax(150px, 1.4fr); gap: 8px; }
.split-help { grid-column: 1 / -1; }
.split-actions { justify-content: space-between; flex-wrap: wrap; gap: 8px; }
.split-buttons { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }

@media (max-width: 425px) {
  .split-fields { grid-template-columns: 1fr; }
}
</style>
