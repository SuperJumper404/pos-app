<template>
  <v-container fluid class="settlement-history-page">
    <div v-if="isSettlementLoading" class="settlement-history-cockpit" aria-busy="true">
      <span class="sr-only" role="status">Chargement de l’encaissement…</span>
      <v-skeleton-loader class="settlement-skeleton" type="heading, list-item" />
      <div class="settlement-body">
        <v-skeleton-loader class="settlement-skeleton" type="heading, list-item-two-line, list-item" />
        <v-skeleton-loader class="settlement-skeleton" type="heading, list-item, list-item, list-item" />
      </div>
    </div>

    <v-card v-else-if="settlementStatus === 'not-found'" outlined class="settlement-state-card">
      <v-icon color="primary" size="42">mdi-receipt-text-remove-outline</v-icon>
      <h1>Encaissement introuvable</h1>
      <p>Ce regroupement n'est plus disponible dans l'historique.</p>
      <v-btn outlined color="primary" class="text-none" to="/history">
        <v-icon left small>mdi-arrow-left</v-icon>
        Retour à l’historique
      </v-btn>
    </v-card>

    <v-card v-else-if="settlementStatus === 'forbidden'" outlined class="settlement-state-card">
      <v-icon color="warning" size="42">mdi-shield-lock-outline</v-icon>
      <h1>Accès non autorisé</h1>
      <p>Votre compte ne permet pas de consulter cet encaissement.</p>
      <v-btn outlined color="primary" class="text-none" to="/history">
        <v-icon left small>mdi-arrow-left</v-icon>
        Retour à l’historique
      </v-btn>
    </v-card>

    <v-card v-else-if="settlementStatus === 'error'" outlined class="settlement-state-card">
      <v-icon color="error" size="42">mdi-alert-circle-outline</v-icon>
      <h1>Impossible de charger l'encaissement</h1>
      <p>Vérifiez votre connexion, puis réessayez.</p>
      <v-btn
        color="primary"
        depressed
        class="text-none"
        @click="loadSettlement"
      >
        <v-icon left small>mdi-refresh</v-icon>
        Réessayer
      </v-btn>
    </v-card>

    <v-card v-else-if="!settlement" outlined class="settlement-state-card">
      <h1>Encaissement indisponible</h1>
      <v-btn outlined color="primary" class="text-none" to="/history">
        <v-icon left small>mdi-arrow-left</v-icon>
        Retour à l’historique
      </v-btn>
    </v-card>

    <div v-else class="settlement-history-cockpit">
      <header class="settlement-history-header">
        <div class="settlement-history-header__main">
          <span class="settlement-history-header__icon" aria-hidden="true">
            <v-icon color="primary">mdi-receipt-text-check-outline</v-icon>
          </span>
          <div class="settlement-history-header__identity">
            <h1>{{ paymentParts.length ? 'Paiement en plusieurs parts' : 'Encaissement' }}</h1>
            <p v-if="settlementContext">{{ settlementContext }}</p>
          </div>
        </div>
        <div class="settlement-history-header__actions">
          <v-btn outlined color="primary" class="text-none" to="/history">
            <v-icon left small>mdi-arrow-left</v-icon>
            Historique
          </v-btn>
          <v-btn
            outlined
            color="primary"
            class="text-none"
            :disabled="!urlPDF"
            @click="downloadSettlementPdf"
          >
            <v-icon left small>mdi-download</v-icon>
            Télécharger le PDF
          </v-btn>
          <div class="settlement-history-header__receipt-actions">
            <v-btn
              color="primary"
              depressed
              class="text-none"
              :loading="printLoading"
              :disabled="printLoading"
              @click="printSettlementReceipt"
            >
              <v-icon left small>{{ printModeIcon }}</v-icon>
              Réimprimer {{ printModeLabel }}
            </v-btn>
            <v-btn outlined color="primary" class="text-none" :disabled="!urlPDF" @click="receiptSmsOpen = true">
              <v-icon left small>mdi-message-text-outline</v-icon>
              Envoyer la facture
            </v-btn>
          </div>
        </div>
      </header>

      <ReceiptSmsDialog v-if="receiptSmsOpen" :settlement-id="settlement.id" @close="receiptSmsOpen = false" />

      <div class="settlement-body">
        <section class="settlement-panel" aria-labelledby="settlement-payments-title">
          <div class="settlement-panel__heading">
            <v-icon color="primary" aria-hidden="true">mdi-cash-register</v-icon>
            <h2 id="settlement-payments-title">Paiement</h2>
          </div>
          <div class="settlement-payments">
            <div class="settlement-total">
              <span>Total encaissé</span>
              <strong>{{ formatCurrency(receiptPayload.totalAmount) }}</strong>
            </div>
            <template v-if="paymentParts.length">
              <div v-if="paymentSegments.length > 1" class="settlement-payment-bar" aria-hidden="true">
                <span
                  v-for="(part, index) in paymentSegments"
                  :key="index"
                  :class="`payment-choice--${part.tone}`"
                  :style="{ flexGrow: Number(part.amountCents) }"
                ></span>
              </div>
              <h3 class="settlement-payments__subheading">Paiements reçus</h3>
              <ul class="settlement-payment-list">
                <li v-for="(part, index) in paymentParts" :key="index" class="settlement-payment-row">
                  <span class="settlement-payment-method" :class="`payment-choice--${part.tone}`">
                    <span class="settlement-payment-method__icon">
                      <v-icon small aria-hidden="true">{{ part.icon }}</v-icon>
                    </span>
                    {{ part.label }}
                  </span>
                  <strong>{{ formatCurrency(part.amountCents / 100) }}</strong>
                </li>
              </ul>
            </template>
            <dl v-else class="settlement-payment-list settlement-payment-list--single">
              <div class="settlement-payment-row">
                <dt>Moyen de paiement</dt>
                <dd>{{ paymentLabel }}</dd>
              </div>
              <div class="settlement-payment-row">
                <dt>Sous-total</dt>
                <dd>{{ formatCurrency(receiptPayload.subtotalBeforeDiscount) }}</dd>
              </div>
              <div class="settlement-payment-row">
                <dt>Remise</dt>
                <dd>{{ formatCurrency(receiptPayload.discountAmount) }}</dd>
              </div>
            </dl>
          </div>
        </section>

        <section class="settlement-panel" aria-labelledby="settlement-orders-title">
          <div class="settlement-panel__heading">
            <v-icon color="primary" aria-hidden="true">mdi-format-list-bulleted</v-icon>
            <h2 id="settlement-orders-title">{{ ordersTitle }}</h2>
          </div>
          <p v-if="!receiptPayload.orders.length" class="settlement-empty">Aucune commande associée à cet encaissement.</p>
          <article
            v-for="order in receiptPayload.orders"
            :key="order.id"
            :aria-labelledby="`settlement-order-${order.id}`"
            class="settlement-order"
          >
            <div class="settlement-order__header">
              <div class="settlement-order__identity">
                <h3 :id="`settlement-order-${order.id}`">Commande #{{ order.orderNumber }}</h3>
                <SeStatusChip :status="orderPaymentStatusColor(order)" :label="orderPaymentStatusLabel(order)" />
              </div>
              <v-btn :to="`/history/ticket/${order.id}`" outlined small color="primary" class="text-none se-order-action">
                Voir le ticket
                <v-icon small right>mdi-arrow-right</v-icon>
              </v-btn>
            </div>
            <v-simple-table dense class="settlement-order__table">
              <caption class="sr-only">Articles de la commande #{{ order.orderNumber }}</caption>
              <thead>
                <tr>
                  <th scope="col">Produit</th>
                  <th scope="col" class="text-center">Qté</th>
                  <th scope="col" class="text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(line, index) in order.details" :key="`${order.id}-${index}`">
                  <td>{{ line.name }}</td>
                  <td class="text-center">{{ line.qty }}</td>
                  <td class="text-right settlement-line-total">{{ formatCurrency(line.total) }}</td>
                </tr>
                <tr v-if="!order.details.length">
                  <td colspan="3" class="settlement-empty">Aucun article archivé pour cette commande.</td>
                </tr>
              </tbody>
            </v-simple-table>
          </article>
        </section>
      </div>
    </div>
  </v-container>
</template>

<script>
import moment from 'moment'
import SeStatusChip from '@/components/design-system/SeStatusChip.vue'
import ReceiptSmsDialog from '@/components/receipt/ReceiptSmsDialog.vue'
import price from '@/helpers/price'
import {
  buildCashierSettlementReceiptPayload,
  sendCashierSettlementReceipt,
} from '@/helpers/cashierSettlementReceipt'
import { buildCashierSettlementPdf } from '@/helpers/cashierTicketPdf'
import { getPaymentMethodTone, normalizePaymentMethod, PAYMENT_METHOD_OPTIONS } from '@/helpers/paymentMethods'
const { attemptStorageKey } = require('@/helpers/standaloneTerminal')

const paymentIcons = {
  ...Object.fromEntries(PAYMENT_METHOD_OPTIONS.map(({ tone, icon }) => [tone, icon])),
  terminal: 'mdi-contactless-payment',
}

export default {
  components: { ReceiptSmsDialog, SeStatusChip },
  mixins: [price],
  middleware: 'auth',
  data() {
    return {
      loadPage: true,
      printLoading: false,
      receiptSmsOpen: false,
      urlPDF: '',
      requestVersion: 0,
      settlementScope: null,
    }
  },
  computed: {
    user() { return this.$store.get('users/user') },
    userScope() { return `${attemptStorageKey(this.user) || ''}:${this.user && this.user.token || ''}` },
    settlement() {
      if (this.settlementScope !== this.userScope ||
        this.$store.get('history/cashRegisterSettlementOwner') !== attemptStorageKey(this.user)) return null
      const settlement = this.$store.get('history/cashRegisterSettlement')
      return settlement && settlement.id === Number(this.$route.params.id) ? settlement : null
    },
    settlementStatus() {
      if (this.settlementScope !== this.userScope ||
        this.$store.get('history/cashRegisterSettlementOwner') !== attemptStorageKey(this.user)) return 'idle'
      return this.$store.get('history/cashRegisterSettlementStatus') || 'idle'
    },
    isSettlementLoading() {
      return this.loadPage || this.settlementStatus === 'loading'
    },
    shopInfo() {
      return {
        shop_name: this.$store.get('shop/shop_name'),
        shop_adress: this.$store.get('shop/shop_adress'),
        shop_siret: this.$store.get('shop/shop_siret'),
        shop_phone: this.$store.get('shop/shop_phone'),
        shop_printer_ip: this.$store.get('shop/shop_printer_ip'),
        smart_print_app: this.$store.get('shop/smart_print_app'),
        activate_tva: this.$store.get('shop/activate_tva'),
        receipt_review_qr_url: this.$store.get('shop/receipt_review_qr_url'),
        receipt_review_qr_label: this.$store.get('shop/receipt_review_qr_label'),
      }
    },
    receiptPayload() {
      return buildCashierSettlementReceiptPayload(this.settlement || {}, this.shopInfo)
    },
    settlementContext() {
      const date = this.settlement?.createdAt && moment(this.settlement.createdAt).local()
      return [
        this.settlement?.tableReference,
        date && date.isValid() && date.format('DD/MM/YYYY [à] HH:mm'),
      ].filter(Boolean).join(' · ')
    },
    ordersTitle() {
      const count = this.receiptPayload.orders.length
      return count ? `${count} commande${count === 1 ? ' archivée' : 's archivées'}` : 'Commandes archivées'
    },
    paymentParts() {
      return this.receiptPayload.paymentParts.map((part) => {
        const method = normalizePaymentMethod(part.paymentMethod)
        const tone = method.startsWith('TPE ') ? 'terminal' : getPaymentMethodTone(part.paymentMethod)
        return { ...part, tone, icon: paymentIcons[tone], label: part.paymentMethod || 'Moyen non renseigné' }
      })
    },
    paymentSegments() {
      return this.paymentParts.filter(({ amountCents }) => Number.isFinite(Number(amountCents)) && Number(amountCents) > 0)
    },
    paymentLabel() {
      return this.receiptPayload.paymentMethod || 'Non renseigné'
    },
    printModeLabel() {
      return this.shopInfo.smart_print_app ? 'SmartPrint' : 'Cloud'
    },
    printModeIcon() {
      return this.shopInfo.smart_print_app ? 'mdi-printer-pos' : 'mdi-cloud-print-outline'
    },
  },
  watch: {
    '$route.params.id'() { this.loadSettlement() },
    userScope() { this.clearSettlement() },
  },
  mounted() {
    this.loadSettlement()
  },
  beforeDestroy() {
    this.clearSettlement()
  },
  methods: {
    clearPdf() {
      if (this.urlPDF && typeof URL !== 'undefined') URL.revokeObjectURL(this.urlPDF)
      this.urlPDF = ''
    },
    clearSettlement() {
      this.requestVersion += 1
      this.settlementScope = null
      this.loadPage = false
      this.printLoading = false
      this.receiptSmsOpen = false
      this.clearPdf()
      this.$store.dispatch('history/clearCashRegisterSettlement')
    },
    orderPaymentStatusLabel(order = {}) {
      if (order.refundStatus === 'succeeded' || order.paymentStatus === 'refunded') {
        return 'Remboursée'
      }
      if (
        ['creating', 'pending', 'requires_action'].includes(order.refundStatus) ||
        order.paymentStatus === 'refund_pending'
      ) {
        return 'Remboursement en cours'
      }
      if (order.paymentStatus === 'paid') return 'Payée'
      if (order.paymentStatus === 'requires_payment') return 'Paiement en attente'
      return 'Statut inconnu'
    },
    orderPaymentStatusColor(order = {}) {
      if (order.refundStatus === 'succeeded' || order.paymentStatus === 'refunded') {
        return 'info'
      }
      if (
        ['creating', 'pending', 'requires_action'].includes(order.refundStatus) ||
        order.paymentStatus === 'refund_pending'
      ) {
        return 'warning'
      }
      return order.paymentStatus === 'paid' ? 'success' : 'neutral'
    },
    async loadSettlement() {
      const generation = ++this.requestVersion
      const scope = this.userScope
      this.settlementScope = scope
      this.loadPage = true
      this.printLoading = false
      this.receiptSmsOpen = false
      this.clearPdf()
      try {
        const loaded = await this.$store.dispatch(
          'history/getCashRegisterSettlement',
          this.$route.params.id
        )
        if (generation !== this.requestVersion || scope !== this.userScope || this._isDestroyed) return false
        if (loaded && this.settlement) this.generateSettlementPdf()
        return loaded
      } finally {
        if (generation === this.requestVersion) this.loadPage = false
      }
    },
    async printSettlementReceipt() {
      if (!this.settlement || this.printLoading) return false
      const generation = this.requestVersion
      const scope = this.userScope
      this.printLoading = true
      try {
        const result = await sendCashierSettlementReceipt({
          payload: this.receiptPayload,
          smartPrint: this.shopInfo.smart_print_app,
          printerIp: this.$store.get('shop/cashPrintDestination') || this.shopInfo.shop_printer_ip,
          dispatch: (...args) => generation === this.requestVersion && scope === this.userScope && !this._isDestroyed
            ? this.$store.dispatch(...args) : false,
        })
        if (generation !== this.requestVersion || scope !== this.userScope || this._isDestroyed) return false
        if (!result.ok) {
          this.$store.dispatch('notifications/error', result.message)
        }
        return result.ok
      } catch (error) {
        if (generation === this.requestVersion && scope === this.userScope && !this._isDestroyed) {
          this.$store.dispatch('notifications/error', "L'impression du ticket a echoue.")
        }
        return false
      } finally {
        if (generation === this.requestVersion) this.printLoading = false
      }
    },
    generateSettlementPdf() {
      if (!this.settlement || !this.receiptPayload.orders.length) return
      this.clearPdf()
      this.urlPDF = URL.createObjectURL(buildCashierSettlementPdf(this.receiptPayload))
    },
    downloadSettlementPdf() {
      if (!this.settlement || !this.urlPDF || typeof document === 'undefined') return
      const link = document.createElement('a')
      link.href = this.urlPDF
      link.download = `encaissement-${this.settlement.id}.pdf`
      document.body.appendChild(link)
      link.click()
      link.remove()
    },
  },
}
</script>

<style scoped>
.settlement-history-page {
  background: var(--se-color-bg);
  min-height: 100%;
  padding: var(--se-space-5);
}

.settlement-history-cockpit {
  display: grid;
  gap: var(--se-space-4);
  margin: 0 auto;
  max-width: 1560px;
}

.settlement-history-header,
.settlement-panel,
.settlement-skeleton,
.settlement-state-card {
  background: var(--se-color-surface);
  border: 1px solid var(--se-color-border);
  border-radius: var(--se-radius-md);
}

.settlement-state-card {
  align-items: center;
  display: flex;
  flex-direction: column;
  gap: var(--se-space-3);
  margin: var(--se-space-5) auto;
  max-width: 640px;
  padding: var(--se-space-6);
  text-align: center;
}

.settlement-state-card h1 {
  font-size: var(--se-font-page-title);
  line-height: var(--se-line-tight);
}

.settlement-state-card p,
.settlement-history-header__identity p {
  color: var(--se-color-text-muted);
  margin: 0;
}

.settlement-history-header {
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: var(--se-space-4);
  justify-content: space-between;
  padding: var(--se-space-5);
}

.settlement-history-header__main {
  align-items: center;
  display: flex;
  gap: var(--se-space-3);
  min-width: 0;
}

.settlement-history-header__icon {
  align-items: center;
  background: var(--se-color-primary-soft);
  border-radius: var(--se-radius-md);
  display: inline-flex;
  flex: 0 0 44px;
  height: 44px;
  justify-content: center;
}

.settlement-history-header h1 {
  color: var(--se-color-text);
  font-size: var(--se-font-page-title);
  font-weight: var(--se-weight-bold);
  line-height: var(--se-line-tight);
  margin: 0;
}

.settlement-history-header__identity p {
  font-size: var(--se-font-small);
  margin-top: var(--se-space-1);
}

.settlement-history-header__actions,
.settlement-history-header__receipt-actions {
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: var(--se-space-2);
}

.settlement-history-header__actions .v-btn {
  letter-spacing: 0;
  min-height: 44px;
}

.settlement-history-page .v-btn:focus-visible {
  outline: 2px solid var(--se-color-primary);
  outline-offset: 2px;
}

.settlement-body {
  align-items: start;
  display: grid;
  gap: var(--se-space-4);
  grid-template-columns: minmax(270px, 340px) minmax(0, 1fr);
}

.settlement-panel {
  min-width: 0;
  overflow: hidden;
}

.settlement-panel__heading {
  align-items: center;
  border-bottom: 1px solid var(--se-color-border-soft);
  display: flex;
  gap: var(--se-space-2);
  padding: var(--se-space-4) var(--se-space-5);
}

.settlement-panel__heading h2,
.settlement-order h3,
.settlement-payments__subheading {
  color: var(--se-color-text);
  font-size: var(--se-font-body);
  font-weight: var(--se-weight-semibold);
  line-height: var(--se-line-tight);
  margin: 0;
}

.settlement-payments {
  display: grid;
  gap: var(--se-space-4);
  padding: var(--se-space-4) var(--se-space-5) var(--se-space-5);
}

.settlement-total {
  background: var(--se-color-success-soft);
  border-radius: var(--se-radius-md);
  color: var(--se-color-success-ink);
  display: grid;
  gap: var(--se-space-1);
  padding: var(--se-space-3) var(--se-space-4);
}

.settlement-total span { font-size: var(--se-font-small); }

.settlement-total strong {
  font-size: var(--se-font-display);
  font-variant-numeric: tabular-nums;
  line-height: var(--se-line-tight);
}

.settlement-payment-bar {
  border-radius: var(--se-radius-pill);
  display: flex;
  gap: 2px;
  height: 7px;
  overflow: hidden;
}

.settlement-payment-bar span {
  background: var(--payment-ink, var(--se-color-primary-hover));
  flex-basis: 0;
}

.settlement-payments__subheading { font-size: var(--se-font-small); }

.settlement-payments .settlement-payment-list {
  list-style: none;
  margin: calc(-1 * var(--se-space-2)) 0 0;
  padding: 0;
}

.settlement-payment-row {
  align-items: center;
  border-top: 1px solid var(--se-color-border-soft);
  display: flex;
  gap: var(--se-space-3);
  justify-content: space-between;
  padding: var(--se-space-2) 0;
}

.settlement-payment-row:first-child { border-top: 0; }
.settlement-payment-row:last-child { padding-bottom: 0; }

.settlement-payment-method {
  align-items: center;
  display: flex;
  gap: var(--se-space-2);
  min-width: 0;
}

.settlement-payment-method__icon {
  align-items: center;
  background: var(--payment-soft, var(--se-color-primary-soft));
  border-radius: var(--se-radius-sm);
  display: flex;
  flex: 0 0 30px;
  height: 30px;
  justify-content: center;
}

.settlement-payment-method__icon .v-icon { color: var(--payment-ink, var(--se-color-primary-hover)); }

.settlement-payment-method,
.settlement-payment-list--single dt {
  color: var(--se-color-text-body);
  font-size: var(--se-font-small);
}

.settlement-payment-row strong,
.settlement-payment-list--single dd,
.settlement-line-total {
  color: var(--se-color-text);
  font-variant-numeric: tabular-nums;
  font-weight: var(--se-weight-semibold);
  margin: 0;
  text-align: right;
}

.settlement-payment-row strong,
.settlement-line-total { white-space: nowrap; }

.settlement-order + .settlement-order { border-top: 1px solid var(--se-color-border); }

.settlement-order__header,
.settlement-order__identity {
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: var(--se-space-2);
}

.settlement-order__header {
  background: var(--se-color-surface-muted);
  justify-content: space-between;
  padding: var(--se-space-3) var(--se-space-5);
}

.settlement-order__header .v-btn {
  letter-spacing: 0;
  min-height: 36px;
}

.settlement-order__identity ::v-deep .se-status-chip--success {
  color: var(--se-color-success-ink) !important;
}

.settlement-order__identity ::v-deep .se-status-chip--warning {
  color: var(--se-color-warning-ink) !important;
}

.settlement-order__table ::v-deep th:first-child,
.settlement-order__table ::v-deep td:first-child { padding-left: var(--se-space-5); }

.settlement-order__table ::v-deep th:last-child,
.settlement-order__table ::v-deep td:last-child { padding-right: var(--se-space-5); }

.settlement-order__table ::v-deep th,
.settlement-order__table ::v-deep td {
  border-bottom-color: var(--se-color-border-soft) !important;
}

.settlement-empty {
  color: var(--se-color-text-muted);
  font-size: var(--se-font-small);
  margin: 0;
}

p.settlement-empty { padding: var(--se-space-4) var(--se-space-5); }

.sr-only {
  clip-path: inset(50%);
  height: 1px;
  overflow: hidden;
  position: absolute;
  white-space: nowrap;
  width: 1px;
}

@media (max-width: 960px) {
  .settlement-body { grid-template-columns: minmax(0, 1fr); }
}

@media (max-width: 600px) {
  .settlement-history-page { padding: var(--se-space-3); }
  .settlement-history-header { padding: var(--se-space-4); }
  .settlement-history-header__actions,
  .settlement-history-header__receipt-actions {
    align-items: stretch;
    width: 100%;
  }
  .settlement-history-header__actions .v-btn {
    flex: 1 1 132px;
    font-size: var(--se-font-meta);
    height: auto;
    padding: var(--se-space-2);
    white-space: normal;
  }
  .settlement-history-header__actions ::v-deep .v-btn__content {
    flex: 1 1 auto;
    min-width: 0;
    white-space: normal;
  }
  .settlement-history-header h1 { font-size: var(--se-font-title); }
  .settlement-panel__heading,
  .settlement-payments,
  .settlement-order__header {
    padding-left: var(--se-space-4);
    padding-right: var(--se-space-4);
  }
  .settlement-order__table ::v-deep th:first-child,
  .settlement-order__table ::v-deep td:first-child { padding-left: var(--se-space-4); }
  .settlement-order__table ::v-deep th:last-child,
  .settlement-order__table ::v-deep td:last-child { padding-right: var(--se-space-4); }
}
</style>
