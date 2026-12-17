<template>
  <v-container>
    <v-dialog v-model="dialog" persistent max-width="760">
      <v-card class="cashregister-payout-modal se-modal">
        <div class="cashregister-payout-hero">
          <div class="cashregister-payout-hero__icon">
            <v-icon>mdi-cash-register</v-icon>
          </div>
          <div class="cashregister-payout-hero__copy">
            <h2 class="se-modal-heading">{{ actionTitle }} : {{ id }}</h2>
          </div>
          <v-btn
            icon
            :disabled="loadingBtn || terminalBusy"
            width="44"
            height="44"
            aria-label="Fermer la modal d'encaissement"
            @click="btnNo"
          >
            <v-icon>mdi-close</v-icon>
          </v-btn>
        </div>

        <v-card-text class="cashregister-payout-body">
          <section class="cashregister-payout-total">
            <span>Commandes a encaisser</span>
            <div class="cashregister-payout-total__orders">
              {{ displayOrderNumbers }}
            </div>
            <small v-if="requiresPaymentMethod">
              Verifiez l'encaissement avant de valider.
            </small>
            <small v-else>
              Ces commandes sont déjà payées. Vous pouvez les clôturer.
            </small>
          </section>

          <div class="cashregister-payout-summary">
            <div class="cashregister-payout-summary__item">
              <span>À encaisser</span>
              <strong>{{ formatCurrency(effectiveDueAmount) }}</strong>
            </div>
            <div class="cashregister-payout-summary__item">
              <span>Déjà payé</span>
              <strong>{{ formatCurrency(paymentSummary.paidAmount) }}</strong>
            </div>
            <div
              v-if="discountAmount > 0"
              class="cashregister-payout-summary__item cashregister-payout-summary__item--discount"
            >
              <span>
                <v-icon x-small>mdi-tag-percent-outline</v-icon>
                {{ discountLabel }}
              </span>
              <strong>-{{ formatCurrency(discountAmount) }}</strong>
            </div>
          </div>

          <section
            v-if="requiresPaymentMethod"
            class="cashregister-payout-methods"
          >
            <div class="cashregister-payout-section-title">
              Moyen de paiement
            </div>
            <v-radio-group
              v-model="selectedPaymentMethod"
              :disabled="paymentControlsLocked"
              class="cashregister-payout-methods__group"
              hide-details
              row
            >
              <label
                v-for="method in paymentMethods"
                :key="method"
                role="radio"
                :tabindex="paymentControlsLocked ? -1 : 0"
                :aria-disabled="paymentControlsLocked"
                :aria-checked="selectedPaymentMethod === method"
                :class="[
                  'cashregister-payout-method payment-choice',
                  `payment-choice--${paymentMethodTone(method)}`,
                  { 'cashregister-payout-method--active': selectedPaymentMethod === method, 'payment-choice--active': selectedPaymentMethod === method },
                ]"
                @click="selectPaymentMethod(method)"
                @keydown.enter="selectPaymentMethod(method)"
                @keydown.space.prevent="selectPaymentMethod(method)"
              >
                <v-radio
                  :value="method"
                  class="cashregister-payout-method__radio"
                  hide-details
                ></v-radio>
                <v-icon>{{ paymentMethodIcon(method) }}</v-icon>
                <span>{{ paymentMethodLabel(method) }}</span>
              </label>
            </v-radio-group>
          </section>
          <TerminalPaymentStatus
            v-if="showTerminalStatus"
            :state="terminalState"
            :reader-label="terminalPayment ? terminalReaderLabel(terminalPayment) : (currentReader ? currentReader.label : '')"
            :amount="terminalPayment ? formatCurrency(terminalPayment.amountCents / 100) : formatCurrency(effectiveDueAmount)"
            :message="terminalNotice"
            :busy="terminalBusy"
            :canceling="terminalCanceling"
            :can-cancel="canCancelTerminalPayment"
            @retry="retryTerminalPayment"
            @cancel="cancelTerminalPayment"
          />
        </v-card-text>

        <v-card-actions class="cashregister-payout-actions se-modal-actions">
          <v-btn
            v-if="requiresPaymentMethod && !expressPrepayment"
            :disabled="paymentControlsLocked || hasDeliveryOrders"
            outlined
            color="warning"
            class="cashregister-payout-action se-modal-action se-modal-action--warning text-none"
            @click="openDiscountDialog"
          >
            <v-icon left small>mdi-percent</v-icon>
            Remise
          </v-btn>
          <v-btn
            v-if="deliveryEditOrder && canOpenDeliveryWorkspace"
            text
            class="se-modal-action se-modal-action--secondary text-none"
            :disabled="paymentControlsLocked"
            :to="{ path: '/livraison', query: { deliveryEdit: String(deliveryEditOrder.delivery_id) } }"
          >
            <v-icon left small>mdi-map-marker-outline</v-icon>Modifier l’adresse de livraison
          </v-btn>
          <v-btn
            v-if="canDiscardExpressTerminal"
            color="error"
            text
            class="text-none"
            @click="discardExpressTerminal"
          >
            Annuler la commande
          </v-btn>
          <v-spacer></v-spacer>

          <v-btn
            :loading="loadingBtn || terminalBusy"
            :disabled="confirmDisabled"
            color="success"
            depressed
            class="cashregister-payout-action cashregister-payout-action--confirm se-modal-action se-modal-action--success text-none"
            @click="requestReceiptChoice"
            >{{ actionButtonLabel }}
            <v-icon small right>mdi-cash-multiple</v-icon></v-btn
          >
          <v-btn
            :disabled="loadingBtn || terminalBusy"
            outlined
            color="primary"
            class="cashregister-payout-action se-modal-action se-modal-action--secondary text-none"
            @click="btnNo"
          >
            {{ showTerminalStatus || expressPrepayment ? 'Fermer' : 'Annuler' }} <v-icon small right>mdi-close-circle</v-icon>
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="receiptDialog" max-width="560" persistent>
      <v-card class="cashregister-receipt-modal">
        <v-card-title class="cashregister-receipt-modal__title se-modal-title">
          Ticket de caisse
        </v-card-title>
        <v-card-text>
          <p class="cashregister-receipt-modal__copy">
            Voulez-vous imprimer un ticket pour
            <span class="cashregister-payout-order__numbers">
              {{ receiptOrderNumbers }}
            </span>
            ?
          </p>
          <div class="cashregister-receipt-grid">
            <v-btn
              color="primary"
              class="cashregister-receipt-tile text-none"
              :disabled="receiptPrinting || loadingBtn"
              depressed
              dark
              @click="confirmReceiptChoice(true)"
            >
              <template v-if="receiptPrinting">
                <v-icon class="mb-2 mdi-spin">mdi-loading</v-icon>
                <span>Impression...</span>
              </template>
              <template v-else>
                <v-icon class="mb-2">mdi-printer-outline</v-icon>
                <span>Imprimer ticket</span>
              </template>
            </v-btn>
            <v-btn
              color="grey lighten-3"
              class="cashregister-receipt-tile text-none"
              depressed
              :disabled="receiptPrinting || loadingBtn"
              @click="confirmReceiptChoice(false)"
            >
              <v-icon class="mb-2">mdi-receipt-text-remove-outline</v-icon>
              <span>Pas de ticket</span>
            </v-btn>
          </div>
        </v-card-text>
      </v-card>
    </v-dialog>

    <v-dialog v-model="discountDialog" max-width="520">
      <v-card>
        <v-card-title class="cashregister-discount-title se-modal-title">
          <v-icon color="warning" left>mdi-percent</v-icon>
          Remise globale
        </v-card-title>
        <v-card-text>
          <v-btn-toggle
            v-model="discountDraftType"
            mandatory
            color="primary"
            class="d-flex mb-4"
          >
            <v-btn value="percent" class="flex-grow-1 text-none">
              Pourcentage
            </v-btn>
            <v-btn value="amount" class="flex-grow-1 text-none">
              Montant en euros
            </v-btn>
          </v-btn-toggle>
          <div v-if="discountDraftType === 'percent'" class="d-flex flex-wrap">
            <v-btn
              v-for="percentage in discountPercentages"
              :key="percentage"
              outlined
              color="primary"
              class="mr-2 mb-2 text-none"
              @click="discountDraftValue = percentage"
            >
              {{ percentage }} %
            </v-btn>
          </div>
          <v-text-field
            v-model="discountDraftValue"
            :label="discountDraftType === 'percent' ? 'Pourcentage' : 'Montant de la remise'"
            :suffix="discountDraftType === 'percent' ? '%' : 'EUR'"
            type="number"
            min="0"
            step="0.01"
            outlined
            autofocus
          ></v-text-field>
          <div class="cashregister-payout-summary">
            <div class="cashregister-payout-summary__item">
              <span>Avant remise</span>
              <strong>{{ formatCurrency(paymentSummary.dueAmount) }}</strong>
            </div>
            <div class="cashregister-payout-summary__item">
              <span>Apres remise</span>
              <strong>{{ formatCurrency(discountPreview.total) }}</strong>
            </div>
          </div>
        </v-card-text>
        <v-card-actions>
          <v-btn text class="text-none" @click="clearDiscount">
            Supprimer
          </v-btn>
          <v-spacer />
          <v-btn text class="text-none" @click="discountDialog = false">
            Annuler
          </v-btn>
          <v-btn color="primary" class="text-none" @click="applyDiscount">
            Appliquer
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </v-container>
</template>
<script>
import { getPaymentMethodOptions, getPaymentMethodTone } from '@/helpers/paymentMethods'
import price from '@/helpers/price'
import TerminalPaymentStatus from '@/components/cashregister/TerminalPaymentStatus.vue'
import { calculateDiscount } from '@/helpers/discount'
import { canOperateDelivery } from '@/helpers/staffRoles'
import {
  buildCashierReceiptPayload,
} from '@/helpers/cashierReceipt'
import {
  buildCardTicketPayload,
} from '@/helpers/cardTicket'
import {
  sendReceiptBundle,
} from '@/helpers/receiptBundle'
import {
  buildCashierSettlementReceiptPayload,
  sendCashierSettlementReceipt,
} from '@/helpers/cashierSettlementReceipt'
const {
  isCashPaymentMethod,
  sendCashDrawerOpen,
} = require('@/helpers/cashDrawer')
const {
  archiveOrdersSafely,
  getCashRegisterPaymentSummary,
  normalizeOrderIds,
  resolveRetryDueOrderIds,
  matchesCashRegisterTerminalAttempt,
  cashRegisterTerminalPayload,
  terminalAttemptKey,
  terminalRecoveryCollection,
  terminalReceiptSnapshot,
  terminalReceiptWithDetails,
  terminalAttemptTotalCents,
  hasTerminalAttemptIdentity,
} = require('@/helpers/cashRegister')
const {
  isTerminalMethod,
  isTerminalPaymentPending,
  terminalErrorMessage,
  terminalPaymentMessage,
  hasSettledTerminalAllocations,
  terminalReaderLabel,
  terminalProvider,
  terminalPaymentMethod,
  terminalPaymentReference,
} = require('@/helpers/stripeTerminal')

const parseCardReceiptDetails = (value) => {
  if (!value) return {}
  if (typeof value === 'object' && !Array.isArray(value)) return value
  try {
    const parsed = JSON.parse(value)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed
      : {}
  } catch (error) {
    return {}
  }
}

const normalizedRouteTableId = (value) => {
  const numeric = Number(value)
  return Number.isSafeInteger(numeric) && numeric > 0 ? numeric : value || null
}

const linkedTerminalPaymentId = (order) => Number(order.stripe_terminal_payment_id || order.pending_terminal_payment_id)

const samePayoutRouteIdentity = (left, right) => {
  const leftIds = normalizeOrderIds(left.query.orders).sort((a, b) => a - b)
  const rightIds = normalizeOrderIds(right.query.orders).sort((a, b) => a - b)
  return left.params.id === right.params.id &&
    left.query.mode === right.query.mode &&
    left.query.expressPrepayment === right.query.expressPrepayment &&
    left.query.settlementKey === right.query.settlementKey &&
    String(left.query.tableId || '') === String(right.query.tableId || '') &&
    leftIds.join(',') === rightIds.join(',')
}

export default {
  components: { TerminalPaymentStatus },
  mixins: [price],
  beforeRouteLeave(to, from, next) {
    if (this.loadingBtn && this.dialog) return next(false)
    this.disposeTerminalFlow()
    next()
  },
  beforeRouteUpdate(to, from, next) {
    if (this.loadingBtn) {
      const archiveRetry = samePayoutRouteIdentity(to, this.$route)
      return next(archiveRetry ? undefined : false)
    }
    next()
  },
  middleware: 'auth',
  data() {
    return {
      id: this.$route.params.id,
      dialog: this.$route.query.modals,
      selectionMode: this.$route.query.mode === 'selection',
      tableMode: ['table', 'selection'].includes(this.$route.query.mode),
      tableId: normalizedRouteTableId(this.$route.query.tableId),
      tableName: this.$route.params.id,
      settlementKey: this.$route.query.settlementKey || null,
      tableSettlement: null,
      tableSettlementDraft: null,
      tableSettlementRequestId: 0,
      ordersToArchive: normalizeOrderIds(this.$route.query.orders),
      loadingBtn: false,
      ordersLoaded: false,
      expressTerminalOrder: null,
      selectedPaymentMethod: null,
      pendingPaymentMethod: null,
      receiptDialog: false,
      receiptPrinting: false,
      discountDialog: false,
      discountType: null,
      discountValue: null,
      discountDraftType: 'percent',
      discountDraftValue: 0,
      retryActive: false,
      retryDueOrderIds: [],
      terminalState: 'idle',
      terminalPayment: null,
      terminalAttempt: null,
      terminalReceiptOrders: [],
      terminalSettlements: {},
      terminalNotice: '',
      terminalBusy: false,
      terminalCanceling: false,
      terminalChecking: true,
      terminalReaderReady: false,
      deliveryTerminalReader: null,
      terminalPollTimer: null,
      terminalPollCount: 0,
      terminalGeneration: 0,
      terminalDisposed: false,
    }
  },
  computed: {
    collectOnly() {
      return this.$route.query.collectOnly === '1' && this.$route.query.terminal === '1'
    },
    expressPrepayment() {
      return this.collectOnly && this.$route.query.expressPrepayment === '1' &&
        this.ordersToArchive.length === 1 && this.ordersToArchive[0] === Number(this.id)
    },
    canDiscardExpressTerminal() {
      return this.expressPrepayment && this.ordersLoaded && this.expressTerminalOrder?.payment_status === 'unpaid' &&
        !this.expressTerminalOrder.pending_terminal_payment_id && !this.paymentControlsLocked
    },
    payoutReturnPath() {
      const path = this.$route.query.returnTo
      return this.collectOnly && typeof path === 'string' &&
        /^(\/caisse\/menu|\/menus|\/cart|\/orders\/detail\/\d+)$/.test(path)
        ? path : '/cashregister'
    },
    cashierIdentity() {
      const user = this.$store.get('users/user')
      return this.$store.get('authenticated') && user && user.id && user.shopid
        ? `${user.shopid}:${user.id}` : null
    },
    cashierToken() { return this.$store.get('users/user')?.token },
    terminalStorageKey() {
      return `cashregister-terminal:${this.cashierIdentity}`
    },
    tableSettlementStorageKey() {
      return `cashregister-table-settlement:${this.cashierIdentity}`
    },
    activeTerminalProvider() {
      return terminalProvider(this.$store.get('shop/active_payment_provider'))
    },
    terminalDeliverySelection() {
      const dueIds = this.retryActive ? this.retryDueOrderIds : this.paymentSummary.dueOrderIds
      const dueOrders = this.selectedOrders.filter((order) => dueIds.includes(Number(order.id)))
      const deliveryCount = dueOrders.filter((order) => order.fulfillment_type === 'delivery' || order.delivery_id != null).length
      if (!deliveryCount) return null
      return deliveryCount === dueOrders.length ? 'delivery' : 'mixed'
    },
    selectedTerminalProvider() {
      return this.terminalDeliverySelection === 'delivery' ? 'stripe' : this.activeTerminalProvider
    },
    usesDeliveryTerminalReader() {
      return this.terminalDeliverySelection === 'delivery' && this.activeTerminalProvider === 'mollie'
    },
    currentReader() {
      if (this.usesDeliveryTerminalReader) return this.deliveryTerminalReader
      const reader = this.$store.get('stripeTerminal/currentReader')
      return reader && terminalProvider(reader) === this.selectedTerminalProvider ? reader : null
    },
    terminalAvailable() {
      const user = this.$store.get('users/user')
      return Boolean((this.activeTerminalProvider !== 'mollie' || this.terminalDeliverySelection !== 'mixed') &&
        this.terminalReaderReady && this.cashierIdentity && this.currentReader &&
        this.currentReader.isActive &&
        this.currentReader.assignedUserId === Number(user.id))
    },
    paymentMethods() {
      const manual = (this.shop_payment_methods || []).filter((method) => !isTerminalMethod(method))
      const method = terminalPaymentMethod(this.selectedTerminalProvider)
      if (this.collectOnly) return this.terminalAvailable ? [method] : []
      return this.terminalAvailable ? [...manual, method] : manual
    },
    paymentControlsLocked() {
      return this.loadingBtn || this.receiptDialog || this.terminalChecking ||
        this.terminalBusy || ['starting', 'processing', 'recovery', 'succeeded'].includes(this.terminalState)
    },
    showTerminalStatus() {
      return isTerminalMethod(this.selectedPaymentMethod) || this.terminalState !== 'idle'
    },
    canCancelTerminalPayment() {
      return isTerminalPaymentPending(this.terminalPayment)
    },
    shop_payment_methods() {
      return this.$store.get('shop/shop_payment_methods')
    },
    dataOrders() {
      if (this.expressPrepayment) return this.expressTerminalOrder ? [this.expressTerminalOrder] : []
      return this.$store.get('orders/dataOrders') || []
    },
    selectedOrders() {
      const selectedIds = new Set(this.ordersToArchive)
      return this.dataOrders.filter((order) =>
        selectedIds.has(Number(order.id))
      ).map((order) => this.terminalSettlements[order.id] || order)
    },
    displayOrderNumbers() {
      if (!this.selectedOrders.length) {
        return this.ordersLoaded ? 'numero indisponible' : 'chargement...'
      }
      return this.selectedOrders
        .map((order) => `#${order.ordernumber || order.orderNumber || 'numero indisponible'}`)
        .join(', ')
    },
    paymentSummary() {
      return getCashRegisterPaymentSummary(this.selectedOrders)
    },
    hasDeliveryOrders() {
      return this.selectedOrders.some(order => order.fulfillment_type === 'delivery' || order.delivery_id != null)
    },
    deliveryEditOrder() {
      return this.selectedOrders.find(order => order.delivery_id != null &&
        order.payment_status === 'unpaid' && !order.payment_provider &&
        ['unassigned', 'assigned'].includes(order.delivery_status))
    },
    canOpenDeliveryWorkspace() {
      return canOperateDelivery(this.$store.get('users/user'))
    },
    receiptOrderNumbers() {
      if (!this.terminalReceiptOrders.length) return this.displayOrderNumbers
      return this.terminalReceiptOrders
        .map((order) => `#${order.ordernumber || order.orderNumber || 'numero indisponible'}`)
        .join(', ')
    },
    needsTerminalReceipt() {
      return this.selectedOrders.some((order) => linkedTerminalPaymentId(order) > 0 && !this.terminalSettlements[order.id])
    },
    shopInfo() {
      return {
        shop_name: this.$store.get('shop/shop_name'),
        shop_adress: this.$store.get('shop/shop_adress'),
        shop_siret: this.$store.get('shop/shop_siret'),
        shop_naf: this.$store.get('shop/shop_naf'),
        shop_vat_number: this.$store.get('shop/shop_vat_number'),
        receipt_review_qr_url: this.$store.get('shop/receipt_review_qr_url'),
        receipt_review_qr_label: this.$store.get('shop/receipt_review_qr_label'),
        cash_register_number: this.$store.get('shop/cash_register_number'),
        shop_phone: this.$store.get('shop/shop_phone'),
        shop_mail: this.$store.get('shop/shop_mail'),
        shop_description: this.$store.get('shop/shop_description'),
        shop_hours: this.$store.get('shop/shop_hours'),
        shop_payment_methods: this.$store.get('shop/shop_payment_methods'),
        shop_profile_image: this.$store.get('shop/shop_profile_image'),
        shop_status: this.$store.get('shop/shop_status'),
        shop_printer_ip: this.$store.get('shop/shop_printer_ip'),
        smart_print_app: this.$store.get('shop/smart_print_app'),
        activate_tva: this.$store.get('shop/activate_tva'),
      }
    },
    discountPercentages() {
      return this.$store.get('shop/shop_discount_percentages') || [5, 10, 15, 20]
    },
    discountPreview() {
      return calculateDiscount({
        subtotal: this.paymentSummary.dueAmount,
        type: this.discountDraftType,
        value: this.discountDraftValue,
      })
    },
    effectiveDiscount() {
      if (this.discountType === null || this.hasDeliveryOrders || this.expressPrepayment) {
        return calculateDiscount({
          subtotal: this.paymentSummary.dueAmount,
          type: 'none',
          value: 0,
        })
      }
      return calculateDiscount({
        subtotal: this.paymentSummary.dueAmount,
        type: this.discountType,
        value: this.discountValue,
      })
    },
    effectiveDiscountType() {
      return this.effectiveDiscount.amount > 0 ? this.effectiveDiscount.type : 'none'
    },
    effectiveDiscountValue() {
      return this.effectiveDiscount.amount > 0 ? this.effectiveDiscount.value : 0
    },
    discountAmount() {
      return this.effectiveDiscount.amount
    },
    effectiveDueAmount() {
      return this.effectiveDiscount.total
    },
    discountLabel() {
      if (this.effectiveDiscountType === 'percent') {
        return `Remise ${this.effectiveDiscountValue} %`
      }
      if (this.effectiveDiscountType === 'amount') {
        return `Remise ${this.formatCurrency(this.effectiveDiscountValue)}`
      }
      return 'Remise'
    },
    requiresPaymentMethod() {
      if (this.retryActive) return this.retryDueOrderIds.length > 0
      return this.paymentSummary.hasAmountDue
    },
    confirmDisabled() {
      return (
        !this.ordersLoaded ||
        this.loadingBtn ||
        this.receiptDialog ||
        this.terminalChecking ||
        this.terminalBusy ||
        ['starting', 'processing', 'recovery'].includes(this.terminalState) ||
        (isTerminalMethod(this.selectedPaymentMethod) && this.requiresPaymentMethod && !this.terminalReceiptOrders.length && !this.terminalAvailable) ||
        !this.ordersToArchive.length ||
        (this.requiresPaymentMethod && this.selectedPaymentMethod === null)
      )
    },
    actionTitle() {
      if (this.selectionMode) return 'Encaisser la sélection'
      return this.requiresPaymentMethod
        ? 'Encaisser la table'
        : 'Clôturer la table'
    },
    actionButtonLabel() {
      if (this.terminalReceiptOrders.length) return 'Clôturer le paiement'
      return this.requiresPaymentMethod ? 'Encaisser' : 'Clôturer'
    },
  },
  watch: {
    $route(to) {
      if (!to.path.startsWith('/cashregister/payout/')) return
      const currentRoute = {
        params: { id: this.id },
        query: {
          mode: this.selectionMode ? 'selection' : this.tableMode ? 'table' : undefined,
          tableId: this.tableId,
          settlementKey: this.settlementKey,
          orders: this.ordersToArchive,
        },
      }
      if (samePayoutRouteIdentity(to, currentRoute)) return
      this.disposeTerminalFlow()
      const generation = this.terminalGeneration
      Object.assign(this, this.$options.data.call(this), { terminalGeneration: generation })
      return this.initializePayout()
    },
    cashierIdentity() {
      this.clearCashierPayout()
    },
    cashierToken() { this.clearCashierPayout() },
    activeTerminalProvider() {
      if (this.terminalDisposed || !this.ordersLoaded) return
      if (this.terminalState === 'idle' && isTerminalMethod(this.selectedPaymentMethod)) {
        this.selectedPaymentMethod = terminalPaymentMethod(this.selectedTerminalProvider)
      }
      this.refreshPayoutReader()
    },
  },
  mounted() {
    return this.initializePayout()
  },
  beforeDestroy() {
    this.disposeTerminalFlow()
  },
  methods: {
    terminalReaderLabel,
    clearCashierPayout() {
      this.disposeTerminalFlow()
      this.ordersLoaded = false
      this.expressTerminalOrder = null
      this.receiptDialog = false
      this.dialog = false
      this.tableSettlement = null
      this.tableSettlementDraft = null
      this.loadingBtn = false
      this.receiptPrinting = false
    },
    paymentMethodLabel(method) {
      return isTerminalMethod(method) ? terminalReaderLabel(this.currentReader || {}) : method
    },
    selectPaymentMethod(method) {
      if (this.paymentControlsLocked) return
      this.selectedPaymentMethod = method
      this.terminalState = 'idle'
      this.terminalNotice = ''
    },
    stopTerminalPolling() {
      if (this.terminalPollTimer !== null) clearTimeout(this.terminalPollTimer)
      this.terminalPollTimer = null
    },
    disposeTerminalFlow() {
      this.stopTerminalPolling()
      this.terminalGeneration += 1
      this.terminalDisposed = true
    },
    terminalRequestIsCurrent(generation) {
      return !this.terminalDisposed && generation === this.terminalGeneration && Boolean(this.cashierIdentity)
    },
    readTerminalCollection() {
      try {
        return terminalRecoveryCollection(JSON.parse(sessionStorage.getItem(this.terminalStorageKey)))
      } catch (error) { return terminalRecoveryCollection(null) }
    },
    readTableSettlementCollection() {
      try {
        const stored = JSON.parse(sessionStorage.getItem(this.tableSettlementStorageKey))
        return stored && stored.version === 1 && stored.records && typeof stored.records === 'object'
          ? stored
          : { version: 1, records: {} }
      } catch (error) {
        return { version: 1, records: {} }
      }
    },
    readTableSettlementDraft() {
      if (!this.tableMode || !this.settlementKey) return null
      const draft = this.readTableSettlementCollection().records[this.settlementKey]
      const draftIds = normalizeOrderIds(draft && draft.orderIds).sort((a, b) => a - b)
      const routeIds = this.ordersToArchive.slice().sort((a, b) => a - b)
      if (!draft || draft.mode !== 'table' || draft.settlementKey !== this.settlementKey ||
        String(draft.tableId) !== String(this.tableId) || draft.tableName !== this.tableName ||
        draftIds.join(',') !== routeIds.join(',') || !draft.paymentMethod ||
        !['none', 'percent', 'amount'].includes(draft.discountType) ||
        !Number.isFinite(Number(draft.discountValue)) || Number(draft.discountValue) < 0 ||
        (draft.terminalPaymentId != null && !(Number(draft.terminalPaymentId) > 0))) return null
      return { ...draft, orderIds: draftIds, discountValue: Number(draft.discountValue) }
    },
    persistTableSettlementDraft(draft) {
      const stored = this.readTableSettlementCollection()
      stored.records[draft.settlementKey] = draft
      try {
        sessionStorage.setItem(this.tableSettlementStorageKey, JSON.stringify(stored))
        this.tableSettlementDraft = draft
        return true
      } catch (error) {
        this.$store.dispatch(
          'notifications/error',
          "Impossible de sécuriser la reprise de l'encaissement.",
          { root: true }
        )
        return false
      }
    },
    clearTableSettlementDraft() {
      if (!this.settlementKey) return
      const stored = this.readTableSettlementCollection()
      delete stored.records[this.settlementKey]
      try {
        if (Object.keys(stored.records).length) {
          sessionStorage.setItem(this.tableSettlementStorageKey, JSON.stringify(stored))
        } else {
          sessionStorage.removeItem(this.tableSettlementStorageKey)
        }
      } catch (error) {}
      this.tableSettlementDraft = null
    },
    restoreTableSettlementDraft() {
      const draft = this.readTableSettlementDraft()
      if (!draft) return null
      this.tableSettlementDraft = draft
      this.selectedPaymentMethod = draft.paymentMethod
      this.discountType = draft.discountType
      this.discountValue = draft.discountValue
      if (draft.terminalPaymentId) {
        const origin = terminalProvider(draft.paymentMethod) === 'mollie' ? { provider: 'mollie' } : {}
        this.terminalAttempt = {
          orderIds: draft.orderIds.slice(),
          paymentId: draft.terminalPaymentId,
          status: 'succeeded',
          ...origin,
        }
        this.terminalPayment = {
          id: draft.terminalPaymentId,
          orderIds: draft.orderIds.slice(),
          status: 'succeeded',
          ...origin,
        }
        this.terminalState = 'succeeded'
      }
      return draft
    },
    rememberTerminalAttempt(attempt) {
      const saved = this.readTerminalCollection()
      const previousKey = terminalAttemptKey(this.terminalAttempt)
      if (!attempt) {
        if (previousKey) delete saved.records[previousKey]
      } else {
        const key = terminalAttemptKey(attempt)
        if (!key) return
        if (previousKey && this.terminalAttempt.paymentId === attempt.paymentId && attempt.paymentId) {
          delete saved.records[previousKey]
        }
        if (attempt.paymentId) delete saved.records[terminalAttemptKey({ orderIds: attempt.orderIds })]
        saved.records[key] = attempt
      }
      this.terminalAttempt = attempt
      try {
        if (Object.keys(saved.records).length) sessionStorage.setItem(this.terminalStorageKey, JSON.stringify(saved))
        else sessionStorage.removeItem(this.terminalStorageKey)
      } catch (error) {
        // Backend idempotency still protects starts when tab storage is unavailable.
      }
    },
    resolveTerminalArchives(orderIds) {
      const attempt = this.terminalAttempt
      if (!attempt || attempt.status !== 'succeeded') return
      const archivedOrderIds = [...new Set([...(attempt.archivedOrderIds || []), ...orderIds])]
        .filter((id) => attempt.orderIds.includes(id))
      this.rememberTerminalAttempt(attempt.orderIds.every((id) => archivedOrderIds.includes(id))
        ? null : { ...attempt, archivedOrderIds })
    },
    readTerminalAttempt(includeUnrelated = false) {
      const records = Object.values(this.readTerminalCollection().records)
      const cached = this.$store.get('stripeTerminal/activePayment')
      if (cached && isTerminalPaymentPending(cached)) {
        records.push({ orderIds: cached.orderIds, paymentId: cached.id,
          ...(terminalProvider(cached) === 'mollie' && { provider: 'mollie' }) })
      }
      const selected = this.dataOrders.filter((order) => this.ordersToArchive.includes(Number(order.id)))
      const linked = selected.find((order) => linkedTerminalPaymentId(order) > 0 &&
        !this.terminalSettlements[order.id])
      if (linked) {
        const id = linkedTerminalPaymentId(linked)
        return records.find((attempt) => attempt.paymentId === id) || {
          paymentId: id,
          orderIds: selected.filter((order) => linkedTerminalPaymentId(order) === id).map((order) => Number(order.id)),
          ...(terminalProvider(linked) === 'mollie' && { provider: 'mollie' }),
        }
      }
      const due = this.paymentSummary.dueOrderIds
      return records.find((a) => a.paymentId && matchesCashRegisterTerminalAttempt(a, due)) ||
        records.find((a) => matchesCashRegisterTerminalAttempt(a, due)) ||
        records.find((a) => a.paymentId && a.orderIds.some((id) => this.ordersToArchive.includes(id))) ||
        (includeUnrelated ? records.find((a) => a.paymentId && a.status !== 'succeeded') : null) || null
    },
    async refreshRememberedTerminalPayment(paymentId, generation, attempt) {
      await this.terminalDispatch('stripeTerminal/resetPayment')
      if (!this.terminalRequestIsCurrent(generation)) return false
      return this.terminalDispatch('stripeTerminal/refreshPayment', terminalPaymentReference(paymentId, attempt))
    },
    terminalAmountAllowed(attempt) {
      const total = terminalAttemptTotalCents(attempt, this.paymentSummary.dueAmount)
      if (total !== null && total >= 50) return true
      if (hasTerminalAttemptIdentity(attempt)) { this.terminalRecovery(); return false }
      if (matchesCashRegisterTerminalAttempt(attempt, this.paymentSummary.dueOrderIds) &&
        this.readTerminalCollection().records[terminalAttemptKey(attempt)]) {
        this.terminalAttempt = attempt
        this.rememberTerminalAttempt(null)
      }
      this.terminalState = 'idle'
      this.terminalNotice = 'Le montant à encaisser par TPE doit être au moins de 0,50 €. Modifiez la remise ou choisissez un autre moyen.'
      return false
    },
    terminalRecovery() {
      this.stopTerminalPolling()
      this.terminalState = 'recovery'
      const error = this.$store.get('stripeTerminal/error')
      this.terminalNotice = terminalErrorMessage(error && error.code) ||
        'Le paiement doit être vérifié avant de poursuivre.'
    },
    async terminalDispatch(action, payload) {
      try { return await this.$store.dispatch(action, payload) } catch (error) { return false }
    },
    async loadPayoutOrders(generation, refresh) {
      if (!this.expressPrepayment) return this.terminalDispatch('orders/getAllOrder', refresh)
      try {
        const orderId = this.ordersToArchive[0]
        const response = await this.$axios.get(`/baseurl/api/v1/cash-register/terminal-prepayments/${orderId}`, {
          headers: { Authorization: `Bearer ${this.cashierToken || localStorage.getItem('token')}` },
          skipGlobalErrorNotification: true,
        })
        if (!this.terminalRequestIsCurrent(generation)) return false
        const order = response.data.data
        this.expressTerminalOrder = Number(order?.id) === orderId ? order : null
        return Boolean(this.expressTerminalOrder)
      } catch (_) {
        if (this.terminalRequestIsCurrent(generation)) this.expressTerminalOrder = null
        return false
      }
    },
    async discardExpressTerminal() {
      if (!this.canDiscardExpressTerminal || !window.confirm('Annuler cette commande en attente de paiement ?')) return
      const generation = this.terminalGeneration
      this.loadingBtn = true
      try {
        const orderId = this.ordersToArchive[0]
        const response = await this.$axios.post(`/baseurl/api/v1/cash-register/orders/${orderId}/split/discard`, {}, {
          headers: { Authorization: `Bearer ${this.cashierToken || localStorage.getItem('token')}` },
          skipGlobalErrorNotification: true,
        })
        if (!this.terminalRequestIsCurrent(generation)) return
        if (response.data.data?.discarded) {
          this.rememberTerminalAttempt(null)
          this.dialog = false
          await this.$router.push(this.payoutReturnPath)
        }
      } catch (error) {
        if (this.terminalRequestIsCurrent(generation)) {
          this.terminalNotice = error.response?.data?.message || 'Impossible d’annuler cette commande.'
        }
      } finally {
        if (this.terminalRequestIsCurrent(generation)) this.loadingBtn = false
      }
    },
    async refreshPayoutReader() {
      const generation = this.terminalGeneration
      const provider = this.selectedTerminalProvider
      const usesDeliveryReader = this.usesDeliveryTerminalReader
      this.terminalReaderReady = false
      const reader = await this.terminalDispatch('stripeTerminal/getCurrentReader', usesDeliveryReader ? 'stripe' : undefined)
      if (!this.terminalRequestIsCurrent(generation) || provider !== this.selectedTerminalProvider ||
        usesDeliveryReader !== this.usesDeliveryTerminalReader) return
      this.deliveryTerminalReader = usesDeliveryReader && reader ? reader : null
      this.terminalReaderReady = reader !== false
    },
    async initializePayout() {
      const generation = this.terminalGeneration
      this.terminalChecking = true
      const settlementDraft = this.restoreTableSettlementDraft()
      const settlementContext = settlementDraft && this.tableSettlementContext()
      const loaded = await this.loadPayoutOrders(generation)
      if (!this.terminalRequestIsCurrent(generation) ||
        (settlementContext && !this.tableSettlementRequestIsCurrent(settlementContext))) return
      this.ordersLoaded = loaded === true
      if (settlementDraft) {
        this.terminalChecking = false
        await this.finalizeTableSettlement({ draft: settlementDraft, context: settlementContext })
        return
      }
      await this.refreshPayoutReader()
      if (!this.terminalRequestIsCurrent(generation)) return
      this.terminalChecking = false
      if (!this.ordersLoaded) { this.terminalRecovery(); return }
      const recovered = await this.recoverPaidTerminalOrders()
      if (!this.terminalRequestIsCurrent(generation)) return
      if (recovered) { this.offerTerminalReceipt(); return }
      this.terminalAttempt = this.readTerminalAttempt()
      if (this.terminalAttempt) return this.retryTerminalPayment()
      if (this.$route.query.terminal === '1') {
        this.selectedPaymentMethod = terminalPaymentMethod(this.selectedTerminalProvider)
        if (!this.terminalAvailable) {
          this.terminalNotice = terminalErrorMessage('TERMINAL_NO_READER')
          return
        }
        const type = this.$route.query.discountType
        const value = Number(this.$route.query.discountValue)
        if (!this.hasDeliveryOrders && !this.expressPrepayment && ['none', 'amount', 'percent'].includes(type) && Number.isFinite(value) && value >= 0) {
          this.discountType = type
          this.discountValue = value
        }
        return this.startTerminalPayment()
      }
    },
    async startTerminalPayment() {
      if (this.terminalBusy || this.terminalChecking || this.terminalDisposed || !this.terminalAvailable) return
      this.terminalBusy = true
      this.terminalState = 'starting'
      this.terminalPollCount = 0
      this.terminalNotice = ''
      const generation = this.terminalGeneration
      try {
        if (!await this.refreshTerminalOrders(generation)) return
        if (await this.recoverPaidTerminalOrders() || !this.terminalRequestIsCurrent(generation)) return
        // A fresh order snapshot and saved attempt are checked before any POST.
        const saved = this.readTerminalAttempt(true)
        if (!saved && !this.terminalAvailable) {
          this.terminalState = 'idle'
          this.terminalNotice = terminalErrorMessage('TERMINAL_NO_READER')
          return
        }
        const attempt = saved || {
          ...cashRegisterTerminalPayload({
            orderIds: this.retryActive ? this.retryDueOrderIds : this.paymentSummary.dueOrderIds,
            discountType: this.hasDeliveryOrders || this.expressPrepayment || this.discountType === null ? null : this.effectiveDiscountType,
            discountValue: this.effectiveDiscountValue,
          }),
          ...(this.selectedTerminalProvider === 'mollie' && { provider: 'mollie' }),
        }
        if (!attempt.paymentId && !matchesCashRegisterTerminalAttempt(attempt, this.paymentSummary.dueOrderIds)) {
          this.terminalState = 'idle'
          this.terminalNotice = 'La sélection a changé. Vérifiez les commandes avant de poursuivre.'
          return
        }
        if (!attempt.paymentId && !this.terminalAmountAllowed(attempt)) return
        this.rememberTerminalAttempt(attempt.paymentId ? attempt : { ...attempt,
          validatedAmountCents: attempt.validatedAmountCents ?? terminalAttemptTotalCents(attempt, this.paymentSummary.dueAmount) })
        const result = attempt.paymentId
          ? await this.refreshRememberedTerminalPayment(attempt.paymentId, generation, attempt)
          : await this.terminalDispatch('stripeTerminal/startPayment', attempt)
        if (!this.terminalRequestIsCurrent(generation)) return
        await this.acceptTerminalPayment(result, generation)
      } finally {
        if (this.terminalRequestIsCurrent(generation)) {
          this.terminalBusy = false
          this.offerTerminalReceipt()
        }
      }
    },
    async refreshTerminalOrders(generation) {
      const loaded = await this.loadPayoutOrders(generation, { refresh: Date.now() })
      if (!this.terminalRequestIsCurrent(generation)) return false
      this.ordersLoaded = loaded === true
      if (!this.ordersLoaded || this.selectedOrders.length !== this.ordersToArchive.length) {
        this.terminalRecovery()
        return false
      }
      if (this.tableMode && !this.tableOrdersMatchRoute()) {
        this.refuseChangedTable()
        return false
      }
      if (this.retryActive) {
        const retry = resolveRetryDueOrderIds({
          failedOrderIds: this.ordersToArchive,
          fallbackDueOrderIds: this.retryDueOrderIds,
          refreshedOrders: this.dataOrders,
          refreshSucceeded: true,
        })
        if (!retry.reliable) { this.terminalRecovery(); return false }
        this.retryDueOrderIds = retry.dueOrderIds
      }
      return true
    },
    async retryTerminalPayment() {
      if (this.terminalBusy || this.terminalDisposed) return
      const settlementDraft = this.readTableSettlementDraft()
      if (settlementDraft) {
        return this.finalizeTableSettlement({ draft: settlementDraft })
      }
      if (this.tableMode && this.terminalAttempt?.status === 'succeeded' &&
        Number(this.terminalAttempt.paymentId) > 0) {
        this.selectedPaymentMethod = terminalPaymentMethod(this.terminalAttempt)
        this.terminalPayment = this.terminalPayment || {
          id: Number(this.terminalAttempt.paymentId),
          status: 'succeeded',
          orderIds: this.terminalAttempt.orderIds,
          provider: terminalProvider(this.terminalAttempt),
        }
        this.terminalState = 'succeeded'
        return this.requestReceiptChoice()
      }
      this.stopTerminalPolling()
      this.terminalPollCount = 0
      this.terminalBusy = true
      this.terminalState = 'recovery'
      const generation = this.terminalGeneration
      try {
        if (!await this.refreshTerminalOrders(generation)) return
        if (await this.recoverPaidTerminalOrders() || !this.terminalRequestIsCurrent(generation)) return
        const discovered = this.readTerminalAttempt()
        const attempt = discovered && discovered.paymentId ? discovered : this.terminalAttempt || discovered
        if (!attempt) {
          this.terminalState = 'idle'
          this.terminalNotice = ''
          return
        }
        if (!attempt.paymentId && !matchesCashRegisterTerminalAttempt(attempt, this.paymentSummary.dueOrderIds)) {
          this.terminalState = 'idle'
          this.terminalNotice = 'La sélection a changé. Le paiement précédent reste à vérifier séparément.'
          this.terminalAttempt = null
          return
        }
        if (!attempt.paymentId && !this.terminalAmountAllowed(attempt)) return
        this.selectedPaymentMethod = terminalPaymentMethod(attempt)
        this.terminalAttempt = attempt
        if (!attempt.paymentId) this.rememberTerminalAttempt({ ...attempt,
          validatedAmountCents: attempt.validatedAmountCents ?? terminalAttemptTotalCents(attempt, this.paymentSummary.dueAmount) })
        const result = attempt.paymentId
          ? await this.refreshRememberedTerminalPayment(attempt.paymentId, generation, attempt)
          : await this.terminalDispatch('stripeTerminal/startPayment', attempt)
        if (!this.terminalRequestIsCurrent(generation)) return
        await this.acceptTerminalPayment(result, generation)
      } finally {
        if (this.terminalRequestIsCurrent(generation)) {
          this.terminalBusy = false
          this.offerTerminalReceipt()
        }
      }
    },
    async recoverPaidTerminalOrders() {
      const paid = this.dataOrders.filter((order) => this.ordersToArchive.includes(Number(order.id)) &&
        !this.terminalSettlements[order.id] && order.payment_status === 'paid' &&
        isTerminalMethod(order.payment_provider) &&
        Number.isSafeInteger(Number(order.stripe_terminal_payment_id)) && Number(order.stripe_terminal_payment_id) > 0 &&
        Number.isSafeInteger(order.stripe_terminal_amount_cents) && order.stripe_terminal_amount_cents >= 0)
      if (!paid.length) return false
      const paymentId = Number(paid[0].stripe_terminal_payment_id)
      const orders = paid.filter((order) => Number(order.stripe_terminal_payment_id) === paymentId)
      const allocations = orders.map((order) => ({ orderId: Number(order.id), amountCents: order.stripe_terminal_amount_cents }))
      const payment = { id: paymentId, status: 'succeeded', currency: 'eur', allocations,
        provider: terminalProvider(orders[0]),
        readerLabel: terminalReaderLabel(orders[0]),
        orderIds: allocations.map((a) => a.orderId), amountCents: allocations.reduce((sum, a) => sum + a.amountCents, 0) }
      if (!hasSettledTerminalAllocations(payment)) return false
      this.stopTerminalPolling()
      this.terminalState = 'recovery'
      const generation = this.terminalGeneration
      const cached = this.$store.get('stripeTerminal/activePayment')
      if (!cached || cached.id === paymentId) await this.terminalDispatch('stripeTerminal/resetPayment')
      if (!this.terminalRequestIsCurrent(generation)) return true
      this.selectedPaymentMethod = terminalPaymentMethod(payment)
      this.terminalPayment = payment
      this.terminalNotice = terminalPaymentMessage(payment)
      this.terminalAttempt = Object.values(this.readTerminalCollection().records).find((a) => a.paymentId === paymentId) ||
        { paymentId, orderIds: payment.orderIds, ...(payment.provider === 'mollie' && { provider: 'mollie' }) }
      this.setTerminalReceiptOrders(orders, payment)
      return true
    },
    setTerminalReceiptOrders(orders, payment) {
      this.terminalReceiptOrders = terminalReceiptSnapshot(orders, payment).map(settled => {
        const original = orders.find(order => order.id === settled.id)
        if (original.delivery_id == null && !this.expressPrepayment) return settled
        if (Math.round(Number(original.subtotal) * 100) !== Math.round(Number(settled.subtotal) * 100)) {
          throw new TypeError('Le montant réglé diffère du montant de la commande.')
        }
        return { ...settled, subtotal_before_discount: original.subtotal_before_discount,
          discount_type: original.discount_type, discount_value: original.discount_value,
          discount_amount: original.discount_amount }
      })
      this.terminalSettlements = { ...this.terminalSettlements,
        ...Object.fromEntries(this.terminalReceiptOrders.map((order) => [order.id, order])) }
      if (this.retryActive) this.retryDueOrderIds = this.retryDueOrderIds.filter((id) => !payment.orderIds.includes(id))
      this.terminalState = this.terminalReceiptOrders.length ? 'succeeded' : 'idle'
      this.rememberTerminalAttempt({ ...this.terminalAttempt, status: 'succeeded' })
    },
    async acceptTerminalPayment(payment, generation) {
      this.stopTerminalPolling()
      const attempt = this.terminalAttempt
      const rejectedProvider = !payment && attempt && !attempt.paymentId &&
        this.$store.get('stripeTerminal/error')?.code === 'PAYMENT_PROVIDER_CHANGED'
      if (rejectedProvider) {
        this.rememberTerminalAttempt(null)
        this.terminalState = 'idle'
        this.terminalNotice = terminalErrorMessage('PAYMENT_PROVIDER_CHANGED')
        return
      }
      if (!payment || !attempt || !Array.isArray(payment.orderIds) ||
        (attempt.paymentId && payment.id !== attempt.paymentId)) {
        this.terminalRecovery()
        return
      }
      const matching = matchesCashRegisterTerminalAttempt(attempt, payment.orderIds)
      if (!matching && !attempt.paymentId) this.rememberTerminalAttempt(null)
      this.terminalPayment = payment
      this.selectedPaymentMethod = terminalPaymentMethod(payment)
      this.rememberTerminalAttempt({ ...(matching ? attempt : {}), orderIds: payment.orderIds, paymentId: payment.id,
        ...(terminalProvider(payment) === 'mollie' && { provider: 'mollie' }) })
      this.terminalNotice = terminalPaymentMessage(payment)
      const unrelated = !payment.orderIds.some((id) => this.ordersToArchive.includes(id))
      if (unrelated) this.terminalNotice = `Paiement des autres commandes (${payment.orderIds.join(', ')}). ${this.terminalNotice}`
      if (isTerminalPaymentPending(payment)) {
        this.terminalState = payment.status === 'creating' ? 'starting' : 'processing'
        this.scheduleTerminalPoll()
      } else if (payment.status === 'succeeded') {
        if (!hasSettledTerminalAllocations(payment)) { this.terminalRecovery(); return }
        if (!await this.refreshTerminalOrders(generation)) return
        this.setTerminalReceiptOrders(
          this.dataOrders.filter((order) => this.ordersToArchive.includes(Number(order.id))), payment
        )
      } else if (['failed', 'canceled'].includes(payment.status)) {
        this.terminalState = payment.status
        this.rememberTerminalAttempt(null)
        if (this.expressPrepayment && Number(this.expressTerminalOrder?.pending_terminal_payment_id) === payment.id) {
          this.expressTerminalOrder = { ...this.expressTerminalOrder, pending_terminal_payment_id: null }
        }
      } else {
        this.terminalRecovery()
      }
    },
    offerTerminalReceipt() {
      if (this.terminalState === 'succeeded' && this.terminalReceiptOrders.length && !this.receiptDialog) {
        if (this.collectOnly && ['0', '1'].includes(this.$route.query.receipt)) {
          return this.completeTerminalCheckout(this.$route.query.receipt === '1')
        }
        this.requestReceiptChoice()
      }
    },
    scheduleTerminalPoll() {
      if (this.terminalDisposed) return
      if (this.terminalPollCount >= 60) { this.terminalRecovery(); return }
      this.terminalPollTimer = setTimeout(() => this.pollTerminalPayment(), 2000)
    },
    async pollTerminalPayment() {
      this.stopTerminalPolling()
      if (this.terminalDisposed || this.terminalBusy || !this.terminalPayment) return
      const generation = this.terminalGeneration
      this.terminalPollCount += 1
      this.terminalBusy = true
      const payment = await this.terminalDispatch('stripeTerminal/refreshPayment',
        terminalPaymentReference(this.terminalPayment.id, this.terminalPayment))
      if (!this.terminalRequestIsCurrent(generation)) return
      await this.acceptTerminalPayment(payment, generation)
      if (!this.terminalRequestIsCurrent(generation)) return
      this.terminalBusy = false
      this.offerTerminalReceipt()
    },
    async cancelTerminalPayment() {
      if (!this.canCancelTerminalPayment || this.terminalBusy || this.terminalDisposed) return
      this.stopTerminalPolling()
      const generation = this.terminalGeneration
      this.terminalBusy = true
      this.terminalCanceling = true
      this.terminalNotice = 'Annulation demandée. Confirmation en cours.'
      const payment = await this.terminalDispatch('stripeTerminal/cancelPayment',
        terminalPaymentReference(this.terminalPayment.id, this.terminalPayment))
      if (!this.terminalRequestIsCurrent(generation)) return
      await this.acceptTerminalPayment(payment, generation)
      if (!this.terminalRequestIsCurrent(generation)) return
      this.terminalBusy = false
      this.terminalCanceling = false
      if (payment && payment.status === 'canceled') {
        this.btnNo()
        return
      }
      if (isTerminalPaymentPending(payment)) {
        this.terminalNotice = 'Annulation non confirmée. Le paiement est toujours en cours.'
      }
      this.offerTerminalReceipt()
    },
    paymentMethodIcon(method) {
      const options = getPaymentMethodOptions([method], this.currentReader)
      const option = options.find((option) => option.value === method) || options[0]
      return option ? option.icon : 'mdi-credit-card'
    },
    paymentMethodTone: getPaymentMethodTone,
    openDiscountDialog() {
      if (this.hasDeliveryOrders || this.expressPrepayment) return
      if (!this.requiresPaymentMethod || this.paymentControlsLocked) return
      this.discountDraftType =
        !this.discountType || this.discountType === 'none'
          ? 'percent'
          : this.discountType
      this.discountDraftValue =
        !this.discountType || this.discountType === 'none' ? 0 : this.discountValue
      this.discountDialog = true
    },
    applyDiscount() {
      if (this.hasDeliveryOrders || this.expressPrepayment) return
      const preview = this.discountPreview
      if (!preview.value || !preview.amount) {
        this.clearDiscount()
        return
      }
      this.discountType = preview.type
      this.discountValue = preview.value
      this.discountDialog = false
    },
    clearDiscount() {
      this.discountType = 'none'
      this.discountValue = 0
      this.discountDraftValue = 0
      this.discountDialog = false
    },
    orderDiscountPayload(orderId) {
      if (this.hasDeliveryOrders) return {}
      if (this.terminalSettlements[orderId]) return {}
      if (this.discountType === null) return {}
      if (this.effectiveDiscountType === 'none') {
        return {
          discountType: this.effectiveDiscountType,
          discountValue: this.effectiveDiscountValue,
        }
      }
      const order = this.selectedOrders.find(
        (item) => Number(item.id) === Number(orderId)
      )
      if (!order || order.payment_status === 'paid') return {}
      const dueAmount = Number(this.paymentSummary.dueAmount) || 0
      const orderAmount = Number(order.subtotal) || 0
      if (dueAmount <= 0 || orderAmount <= 0) return {}
      const discountValue =
        this.effectiveDiscountType === 'percent'
          ? this.effectiveDiscountValue
          : this.roundPrice((this.discountAmount * orderAmount) / dueAmount)
      return {
        discountType: this.effectiveDiscountType,
        discountValue,
      }
    },
    requestReceiptChoice() {
      if (this.confirmDisabled) return
      if (!this.terminalReceiptOrders.length && this.needsTerminalReceipt) return this.retryTerminalPayment()
      if (isTerminalMethod(this.selectedPaymentMethod) && this.requiresPaymentMethod && !this.terminalReceiptOrders.length) {
        return this.startTerminalPayment()
      }
      this.pendingPaymentMethod = this.requiresPaymentMethod && !this.terminalReceiptOrders.length
        ? this.selectedPaymentMethod
        : null
      this.receiptDialog = true
    },
    confirmReceiptChoice(wantsReceipt) {
      if (this.loadingBtn || this.receiptPrinting || !this.receiptDialog) return
      this.receiptDialog = false
      return this.btnYes(wantsReceipt)
    },
    tableOrdersMatchRoute() {
      if (!this.tableMode || !this.tableId) return false
      const ordersById = new Map(
        this.dataOrders.map((order) => [Number(order.id), order])
      )
      return this.ordersToArchive.every((orderId) => {
        const order = ordersById.get(orderId)
        return order && String(order.service_point_id || order.customerID) === String(this.tableId)
      })
    },
    refuseChangedTable() {
      const message = 'La table a changé. Actualisez les commandes avant de réessayer.'
      this.$store.dispatch('notifications/error', message, { root: true })
      this.terminalNotice = message
    },
    tableSettlementContext() {
      return {
        requestId: ++this.tableSettlementRequestId,
        generation: this.terminalGeneration,
        identity: this.cashierIdentity,
        token: this.cashierToken,
      }
    },
    tableSettlementRequestIsCurrent(context) {
      return this.terminalRequestIsCurrent(context.generation) &&
        context.requestId === this.tableSettlementRequestId &&
        context.identity === this.cashierIdentity && context.token === this.cashierToken
    },
    async refreshTableSettlementOrders(context) {
      if (!this.tableSettlementRequestIsCurrent(context)) return false
      let loaded = false
      try {
        loaded = (await this.$store.dispatch('orders/getAllOrder', {
          refresh: Date.now(),
        })) === true
      } catch (error) {}
      if (!this.tableSettlementRequestIsCurrent(context)) return false
      this.ordersLoaded = loaded
      if (!loaded || !this.tableOrdersMatchRoute()) {
        this.refuseChangedTable()
        return false
      }
      return true
    },
    buildTableSettlementDraft(terminalArchive) {
      const terminalPaymentId = terminalArchive && Number(
        this.terminalPayment?.id || this.terminalAttempt?.paymentId
      )
      const attemptDiscountType = terminalArchive && this.terminalAttempt?.discountType
      const discountType = attemptDiscountType || this.effectiveDiscountType
      const discountValue = attemptDiscountType === 'amount'
        ? Number(this.terminalAttempt.discountValue) / 100
        : attemptDiscountType
          ? Number(this.terminalAttempt.discountValue) || 0
          : this.effectiveDiscountValue
      return {
        mode: 'table',
        settlementKey: this.settlementKey,
        tableId: this.tableId,
        tableName: this.tableName,
        orderIds: this.ordersToArchive.slice().sort((a, b) => a - b),
        paymentMethod: terminalArchive
          ? this.selectedPaymentMethod
          : this.pendingPaymentMethod,
        discountType,
        discountValue,
        ...(terminalPaymentId ? { terminalPaymentId } : {}),
      }
    },
    async finalizeTableSettlement({
      terminalArchive = false,
      draft = null,
      wantsReceipt = false,
      context = this.tableSettlementContext(),
    }) {
      if (!this.tableSettlementRequestIsCurrent(context)) return false
      this.loadingBtn = true
      try {
        let settlementDraft = draft || this.readTableSettlementDraft()
        if (!settlementDraft) {
          if (!terminalArchive && !await this.refreshTableSettlementOrders(context)) return false
          if (!this.tableSettlementRequestIsCurrent(context)) return false
          settlementDraft = this.buildTableSettlementDraft(terminalArchive)
          if (!this.persistTableSettlementDraft(settlementDraft)) return false
        }
        if (!this.tableSettlementRequestIsCurrent(context)) return false
        let result
        try {
          result = await this.$store.dispatch('orders/createTableSettlement', {
            orderIds: settlementDraft.orderIds,
            ...(this.selectionMode ? { selectionOnly: true } : {}),
            paymentMethod: settlementDraft.paymentMethod,
            discountType: settlementDraft.discountType,
            discountValue: settlementDraft.discountValue,
            idempotencyKey: settlementDraft.settlementKey,
            ...(settlementDraft.terminalPaymentId
              ? { terminalPaymentId: settlementDraft.terminalPaymentId }
              : {}),
          })
        } catch (error) { result = null }
        if (!this.tableSettlementRequestIsCurrent(context)) return false
        if (!result || !result.ok) {
          const tableChanged = result && result.code === 'TABLE_ORDERS_CHANGED'
          const message = tableChanged
            ? 'La table a changé. Actualisez les commandes avant de réessayer.'
            : (result && result.message) || "Impossible d'encaisser toute la table. Réessayez."
          this.$store.dispatch('notifications/error', message, { root: true })
          if (settlementDraft.terminalPaymentId) {
            this.terminalRecovery()
            this.terminalNotice = message
          }
          return false
        }

        this.tableSettlement = result.settlement
        const cardTicketPayloads = wantsReceipt
          ? this.buildTerminalCardTicketPayloads(this.terminalReceiptOrders)
          : []
        const archivedCount = Array.isArray(result.settlement?.archivedOrders)
          ? result.settlement.archivedOrders.length
          : settlementDraft.orderIds.length
        this.clearTableSettlementDraft()
        if (settlementDraft.terminalPaymentId) {
          this.rememberTerminalAttempt(null)
          this.terminalReceiptOrders = []
          this.terminalState = 'idle'
        }
        this.retryActive = false
        this.retryDueOrderIds = []
        this.pendingPaymentMethod = null
        this.$store.dispatch(
          'notifications/success',
          `${archivedCount} commande(s) archivée(s) avec succès.`,
          { root: true }
        )
        if (!result.settlement?.idempotentReplay) {
          this.openCashDrawerForCashPayment(settlementDraft.paymentMethod)
        }
        if (wantsReceipt) {
          await this.printTableSettlementReceipt(result.settlement, cardTicketPayloads, context)
        }
        if (!this.tableSettlementRequestIsCurrent(context)) return false
        this.dialog = false
        await Promise.resolve()
          .then(() => this.tableSettlementRequestIsCurrent(context) && this.$router.push('/cashregister'))
          .catch(() => {})
        return true
      } finally {
        if (this.tableSettlementRequestIsCurrent(context)) this.loadingBtn = false
      }
    },
    async buildReceiptOrdersWithDetails(orders) {
      const printableOrders = Array.isArray(orders) ? orders : []
      const ordersWithDetails = []

      for (const order of printableOrders) {
        let details = []
        try {
          const loaded = await this.$store.dispatch(
            'orders/getDetailOrder',
            order.id
          )
          details = loaded ? this.$store.get('orders/detailOrder') || [] : []
        } catch (error) {
          details = []
        }
        ordersWithDetails.push(this.terminalSettlements[order.id] && order.delivery_id == null
          ? terminalReceiptWithDetails(order, details)
          : { ...order, receiptDetails: details.slice() })
      }

      return ordersWithDetails
    },
    async printTableSettlementReceipt(settlement, cardTicketPayloads = [], context = this.tableSettlementContext()) {
      if (!settlement || !this.tableSettlementRequestIsCurrent(context)) return
      this.receiptPrinting = true
      try {
        const payload = buildCashierSettlementReceiptPayload(settlement, this.shopInfo)
        if (cardTicketPayloads.length) payload.cardTicketPayloads = cardTicketPayloads
        const printResult = await sendCashierSettlementReceipt({
          payload,
          smartPrint: this.shopInfo.smart_print_app,
          printerIp: this.$store.get('shop/cashPrintDestination') || this.shopInfo.shop_printer_ip,
          dispatch: (...args) => this.tableSettlementRequestIsCurrent(context)
            ? this.$store.dispatch(...args) : false,
        })
        if (!this.tableSettlementRequestIsCurrent(context)) return
        if (!printResult.ok) {
          this.$store.dispatch(
            'notifications/error',
            "L'impression du ticket a echoue. Vous pourrez le reimprimer depuis l'historique.",
            { root: true }
          )
        }
      } catch (error) {
        if (this.tableSettlementRequestIsCurrent(context)) this.$store.dispatch(
          'notifications/error',
          "L'impression du ticket a echoue. Vous pourrez le reimprimer depuis l'historique.",
          { root: true }
        )
      } finally {
        if (this.tableSettlementRequestIsCurrent(context)) this.receiptPrinting = false
      }
    },
    printReceiptsForOrders(orders, paymentMethod) {
      const printableOrders = Array.isArray(orders) ? orders : []
      if (!printableOrders.length) return
      this.receiptPrinting = true
      try {
        const cardTickets = this.buildTerminalCardTicketPayloads(printableOrders)
        printableOrders.forEach((order, index) => {
          const payload = buildCashierReceiptPayload({
            order,
            details: order.receiptDetails || [],
            shopInfo: this.shopInfo,
            fallbackPaymentMethod: paymentMethod || order.payment,
            fallbackTable: this.id,
          })
          sendReceiptBundle({
            receiptPayload: payload,
            cardTicketPayloads: index === 0 ? cardTickets : [],
            smartPrint: this.shopInfo.smart_print_app,
            printerIp: this.$store.get('shop/cashPrintDestination') || this.shopInfo.shop_printer_ip,
            dispatch: this.$store.dispatch,
          })
        })
      } catch (error) {
        this.$store.dispatch(
          'notifications/error',
          error.message || "L'impression du ticket a echoue.",
          { root: true }
        )
      } finally {
        this.receiptPrinting = false
      }
    },
    buildTerminalCardTicketPayloads(orders) {
      const groups = new Map()
      ;(Array.isArray(orders) ? orders : []).forEach((order) => {
        const paymentId = Number(order && order.stripe_terminal_payment_id)
        if (
          !isTerminalMethod(order?.payment_provider) ||
          !Number.isSafeInteger(paymentId) ||
          paymentId <= 0
        ) {
          return
        }
        if (!groups.has(paymentId)) groups.set(paymentId, [])
        groups.get(paymentId).push(order)
      })

      const payloads = []
      groups.forEach((group, paymentId) => {
        const orderIds = group.map((order) => Number(order.id)).filter(Boolean)
        const orderNumber = group
          .map((order) => order.ordernumber || order.orderNumber || order.id)
          .filter(Boolean)
          .join(' / ')
        const allocatedAmountCents = group.reduce((sum, order) => {
          const cents = Number(order.stripe_terminal_amount_cents)
          return Number.isSafeInteger(cents) && cents >= 0 ? sum + cents : sum
        }, 0)
        const activePayment =
          this.terminalPayment && Number(this.terminalPayment.id) === paymentId
            ? this.terminalPayment
            : {}
        const firstOrder = group[0] || {}
        const order = group.length === 1
          ? group[0]
          : {
              id: orderIds.join('-'),
              ordernumber: orderNumber,
              created: firstOrder.created,
            }
        const payment = {
          ...activePayment,
          readerLabel: terminalReaderLabel({ ...firstOrder, ...activePayment }),
          id: paymentId,
          orderId: order.id,
          orderNumber,
          orderIds,
          amountCents:
            Number.isSafeInteger(activePayment.amountCents)
              ? activePayment.amountCents
              : allocatedAmountCents,
          cardTicket: {
            ...parseCardReceiptDetails(firstOrder.stripe_terminal_card_receipt_details),
            ...(activePayment.cardTicket || {}),
            chargeId:
              activePayment.chargeId ||
              firstOrder.stripe_terminal_charge_id ||
              null,
            terminalPaymentId: paymentId,
            amountCents:
              Number.isSafeInteger(activePayment.amountCents)
                ? activePayment.amountCents
                : allocatedAmountCents,
          },
        }
        payloads.push(
          buildCardTicketPayload({
            payment,
            order,
            shopInfo: this.shopInfo,
          })
        )
      })
      return payloads
    },
    openCashDrawerForCashPayment(paymentMethod) {
      if (!isCashPaymentMethod(paymentMethod)) return false
      try {
        return sendCashDrawerOpen({
          smartPrint: this.shopInfo.smart_print_app,
          printerIp: this.$store.get('shop/cashPrintDestination') || this.shopInfo.shop_printer_ip,
        })
      } catch (error) {
        this.$store.dispatch(
          'notifications/error',
          error.message || 'Impossible d ouvrir le tiroir caisse.',
          { root: true }
        )
        return false
      }
    },
    btnNo() {
      if (this.loadingBtn) return
      if (this.terminalBusy) return
      this.disposeTerminalFlow()
      if (this.tableMode) this.clearTableSettlementDraft()

      this.receiptDialog = false
      this.dialog = false
      Promise.resolve()
        .then(() => this.$router.push(this.payoutReturnPath))
        .catch(() => {})
    },
    async completeTerminalCheckout(wantsReceipt) {
      if (this.loadingBtn || this.terminalState !== 'succeeded' || !this.terminalReceiptOrders.length) return
      this.loadingBtn = true
      try {
        if (wantsReceipt) {
          const orders = await this.buildReceiptOrdersWithDetails(this.terminalReceiptOrders)
          if (this.terminalDisposed) return
          this.printReceiptsForOrders(orders, terminalReaderLabel(this.terminalPayment || {}))
        }
        this.resolveTerminalArchives(this.terminalReceiptOrders.map(order => Number(order.id)))
        if (this.expressPrepayment) {
          this.$store.dispatch('notifications/success', 'Commande encaissée et envoyée en cuisine.')
        }
        this.receiptDialog = false
        this.dialog = false
        await this.$router.push(this.payoutReturnPath)
      } finally { this.loadingBtn = false }
    },
    async btnYes(wantsReceipt = false) {
      if (this.loadingBtn) return
      if (this.collectOnly) return this.completeTerminalCheckout(wantsReceipt)
      const terminalArchive = this.terminalReceiptOrders.length > 0 || Boolean(
        this.tableMode && isTerminalMethod(this.selectedPaymentMethod) &&
        Number(this.terminalPayment?.id || this.terminalAttempt?.paymentId) > 0
      )
      if (this.terminalBusy || this.terminalChecking ||
        ['starting', 'processing', 'recovery'].includes(this.terminalState) ||
        (!terminalArchive && this.needsTerminalReceipt) ||
        (isTerminalMethod(this.selectedPaymentMethod) && this.requiresPaymentMethod && !terminalArchive)) return

      if (this.tableMode && this.ordersToArchive.length) {
        return this.finalizeTableSettlement({ terminalArchive, wantsReceipt })
      }
      this.loadingBtn = true
      const receiptOrders = (terminalArchive ? this.terminalReceiptOrders : this.selectedOrders).slice()
      const orderIds = this.tableMode
        ? this.ordersToArchive.slice()
        : terminalArchive
          ? receiptOrders.map((order) => Number(order.id))
          : this.ordersToArchive.slice()
      const untouchedOrderIds = this.ordersToArchive.filter((id) => !orderIds.includes(id))
      const paymentSummary = this.paymentSummary
      const initialDueOrderIds = this.retryActive
        ? this.retryDueOrderIds.slice()
        : paymentSummary.dueOrderIds.slice()
      const requiresPaymentMethod = !terminalArchive && this.requiresPaymentMethod
      const paymentMethod = requiresPaymentMethod
        ? this.pendingPaymentMethod
        : null

      try {
        if (!orderIds.length) {
          this.$store.dispatch(
            'notifications/error',
            'Aucune commande a archiver.',
            { root: true }
          )
          return
        }

        const receiptOrdersWithDetails = wantsReceipt
          ? await this.buildReceiptOrdersWithDetails(receiptOrders)
          : []

        const archiveSummary = await archiveOrdersSafely(
          orderIds,
          (orderId) =>
            this.$store.dispatch('orders/archiveOrder', {
              id: orderId,
              payment_method: paymentMethod,
              ...this.orderDiscountPayload(orderId),
              notify: false,
            })
        )

        if (terminalArchive) this.resolveTerminalArchives(archiveSummary.successfulOrderIds)

        if (!archiveSummary.allSucceeded) {
          this.ordersToArchive = archiveSummary.failedOrderIds
          if (terminalArchive) this.ordersToArchive = [...this.ordersToArchive, ...untouchedOrderIds]
          this.retryDueOrderIds = initialDueOrderIds.filter((orderId) =>
            this.ordersToArchive.includes(orderId)
          )
          this.retryActive = true

          let refreshSucceeded = false
          try {
            refreshSucceeded =
              (await this.$store.dispatch('orders/getAllOrder', {
                refresh: Date.now(),
              })) === true
          } catch (error) {}

          const retryDueResolution = resolveRetryDueOrderIds({
            failedOrderIds: this.ordersToArchive,
            fallbackDueOrderIds: this.retryDueOrderIds,
            refreshedOrders: this.dataOrders,
            refreshSucceeded,
          })
          this.ordersToArchive = retryDueResolution.orderIds
          this.retryDueOrderIds = retryDueResolution.dueOrderIds
          this.retryActive = this.ordersToArchive.length > 0
          if (terminalArchive) {
            this.retryDueOrderIds = this.retryDueOrderIds.filter((id) => !this.terminalSettlements[id])
            if (retryDueResolution.reliable) this.resolveTerminalArchives(
              archiveSummary.failedOrderIds.filter((id) => !this.ordersToArchive.includes(id))
            )
            this.terminalReceiptOrders = receiptOrders.filter((order) => this.ordersToArchive.includes(Number(order.id)))
            if (!this.terminalReceiptOrders.length) {
              this.terminalState = 'idle'
              this.selectedPaymentMethod = null
            }
          }

          if (!this.ordersToArchive.length) {
            this.$store.dispatch(
              'notifications/success',
              `${orderIds.length} commande(s) archivee(s) avec succes.`,
              { root: true }
            )
            this.dialog = false
            if (this.$route.path !== '/cashregister') {
              await Promise.resolve()
                .then(() => this.$router.push('/cashregister'))
                .catch(() => {})
            }
            return
          }

          await Promise.resolve()
            .then(() =>
              this.$router.replace({
                query: {
                  ...this.$route.query,
                  orders: this.ordersToArchive,
                },
              })
            )
            .catch(() => {})

          this.$store.dispatch(
            'notifications/error',
            `${this.ordersToArchive.length} commande(s) n'ont pas pu etre archivees.`,
            { root: true }
          )
          return
        }

        if (archiveSummary.allSucceeded) {
          this.openCashDrawerForCashPayment(paymentMethod)
        }

        if (wantsReceipt) {
          const successfulIds = new Set(archiveSummary.successfulOrderIds)
          this.printReceiptsForOrders(
            receiptOrdersWithDetails.filter((order) =>
              successfulIds.has(order.id)
            ),
            paymentMethod
          )
        }

        let refreshSucceeded = false
        try {
          refreshSucceeded = (await this.$store.dispatch('orders/getAllOrder', {
            refresh: Date.now(),
          })) === true
        } catch (error) {}

        this.retryActive = false
        this.retryDueOrderIds = []
        this.pendingPaymentMethod = null
        this.$store.dispatch(
          'notifications/success',
          `${archiveSummary.successfulOrderIds.length} commande(s) archivee(s) avec succes.`,
          { root: true }
        )
        if (terminalArchive) {
          this.terminalReceiptOrders = []
          this.terminalState = 'idle'
          this.selectedPaymentMethod = null
          this.clearDiscount()
          if (untouchedOrderIds.length) {
            this.ordersToArchive = untouchedOrderIds
            this.retryActive = !refreshSucceeded
            this.retryDueOrderIds = initialDueOrderIds.filter((id) => untouchedOrderIds.includes(id))
            await Promise.resolve().then(() => this.$router.replace({
              query: { ...this.$route.query, orders: untouchedOrderIds },
            })).catch(() => {})
            return
          }
        }
        this.dialog = false
      } finally {
        this.loadingBtn = false
      }

      if (this.$route.path !== '/cashregister') {
        await Promise.resolve()
          .then(() => this.$router.push('/cashregister'))
          .catch(() => {})
      }
    },
  },
}
</script>
<style scoped>
.cashregister-payout-modal {
  border: 1px solid var(--se-color-border);
  border-radius: var(--se-radius-lg) !important;
  overflow: hidden;
}

.cashregister-payout-hero {
  align-items: center;
  background: var(--se-color-surface-muted);
  border-bottom: 1px solid var(--se-color-border-soft);
  display: grid;
  gap: 12px;
  grid-template-columns: 48px minmax(0, 1fr) 44px;
  padding: 16px 24px;
}

.cashregister-payout-hero__icon {
  align-items: center;
  background: var(--se-color-primary-soft);
  border-radius: var(--se-radius-lg);
  color: var(--se-color-primary);
  display: inline-flex;
  height: 48px;
  justify-content: center;
  width: 48px;
}

.cashregister-payout-hero__icon .v-icon {
  color: var(--se-color-primary);
}

.cashregister-payout-hero__copy {
  flex: 1;
  min-width: 0;
}

.cashregister-payout-hero h2 {
  margin: 2px 0 0;
}

.cashregister-payout-order {
  color: var(--se-color-text-muted);
  font-size: var(--se-font-small);
  margin: 6px 0 0;
}

.cashregister-payout-order__numbers {
  background: var(--se-color-surface);
  border: 1px solid var(--se-color-border-soft);
  border-radius: var(--se-radius-pill);
  color: var(--se-color-text);
  display: inline-flex;
  font-size: var(--se-font-caption);
  font-weight: var(--se-weight-semibold);
  line-height: 1.4;
  margin-left: 4px;
  padding: 2px 8px;
  vertical-align: middle;
}

.cashregister-payout-body {
  display: grid;
  gap: 16px;
  padding: 18px 20px !important;
}

.cashregister-payout-total {
  background: var(--se-color-primary-soft);
  border: 1px solid #cfe4ff;
  border-radius: var(--se-radius-md);
  display: grid;
  gap: 4px;
  padding: 18px;
  text-align: center;
}

.cashregister-payout-total span {
  color: var(--se-color-text-muted);
  font-size: var(--se-font-small);
  font-weight: var(--se-weight-semibold);
}

.cashregister-payout-total strong {
  color: var(--se-color-text);
  font-size: 2rem;
  font-weight: var(--se-weight-bold);
  line-height: 1.1;
}

.cashregister-payout-total__orders {
  color: var(--se-color-text);
  font-size: var(--se-font-title);
  font-weight: var(--se-weight-bold);
  line-height: 1.2;
  overflow-wrap: anywhere;
}

.cashregister-payout-total small {
  color: var(--se-color-text-body);
  font-size: var(--se-font-caption);
  font-weight: var(--se-weight-medium);
}

.cashregister-payout-summary {
  display: grid;
  gap: 12px;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  width: 100%;
}

.cashregister-payout-summary__item {
  background: var(--se-color-surface);
  border: 1px solid var(--se-color-border-soft);
  border-radius: var(--se-radius-md);
  display: grid;
  gap: 5px;
  padding: 12px;
}

.cashregister-payout-summary__item span {
  color: var(--se-color-text-muted);
  font-size: var(--se-font-caption);
  font-weight: var(--se-weight-semibold);
}

.cashregister-payout-summary__item strong {
  color: var(--se-color-text);
  font-size: var(--se-font-body);
}

.cashregister-payout-summary__item--discount {
  background: var(--se-color-warning-soft);
  border-color: #ffdca2;
}

.cashregister-payout-summary__item--discount span {
  align-items: center;
  display: inline-flex;
  gap: 5px;
}

.cashregister-payout-summary__item--discount .v-icon {
  color: var(--se-color-warning);
}

.cashregister-payout-section-title {
  color: var(--se-color-text);
  font-size: var(--se-font-small);
  font-weight: var(--se-weight-bold);
  margin-bottom: 10px;
}

.cashregister-payout-methods__group {
  margin-top: 0;
}

::v-deep .cashregister-payout-methods__group .v-input--radio-group__input {
  display: grid;
  gap: 10px;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  width: 100%;
}

.cashregister-payout-method {
  align-items: center;
  background: var(--se-color-surface);
  border: 1px solid var(--se-color-border);
  border-radius: var(--se-radius-md);
  cursor: pointer;
  display: flex;
  gap: 10px;
  min-height: 56px;
  padding: 10px 12px;
}

.cashregister-payout-method--active {
  background: var(--se-color-primary-soft);
  border-color: var(--se-color-primary);
}

.cashregister-payout-method:focus-visible {
  outline: 2px solid var(--se-color-primary);
  outline-offset: 2px;
}

.cashregister-payout-method[aria-disabled='true'] {
  cursor: default;
  background: var(--se-color-surface-muted);
}

.cashregister-payout-method__radio {
  margin: 0 !important;
}

.cashregister-payout-method span {
  color: var(--se-color-text);
  font-size: var(--se-font-small);
  font-weight: var(--se-weight-semibold);
  min-width: 0;
  overflow-wrap: anywhere;
}

.cashregister-payout-actions {
  background: var(--se-color-surface-muted);
  border-top: 1px solid var(--se-color-border-soft);
  gap: 10px;
  padding: 14px 20px !important;
}

.cashregister-payout-action {
  border-radius: var(--se-radius-md) !important;
  min-height: 44px;
  letter-spacing: 0;
}

.cashregister-payout-action--confirm {
  min-width: 150px !important;
}

.cashregister-discount-title {
  align-items: center;
  color: var(--se-color-text);
  gap: 6px;
  font-weight: var(--se-weight-bold);
}

.cashregister-receipt-modal {
  border-radius: var(--se-radius-lg) !important;
}

.cashregister-receipt-modal__title {
  color: var(--se-color-text);
  font-weight: var(--se-weight-bold);
}

.cashregister-receipt-modal__copy {
  color: var(--se-color-text-body);
  margin-bottom: 16px;
}

.cashregister-receipt-grid {
  display: grid;
  gap: 12px;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.cashregister-receipt-tile {
  border-radius: var(--se-radius-md) !important;
  min-height: 132px;
}

::v-deep .cashregister-receipt-tile .v-btn__content {
  display: flex;
  flex-direction: column;
}

@media (max-width: 640px) {
  .cashregister-payout-actions {
    align-items: stretch;
    flex-direction: column;
  }

  .cashregister-payout-hero {
    padding: 16px;
  }

  .cashregister-payout-actions .spacer {
    display: none;
  }

  .cashregister-payout-action,
  .cashregister-payout-action--confirm {
    width: 100%;
  }

  .cashregister-receipt-grid {
    grid-template-columns: 1fr;
  }
}
</style>
