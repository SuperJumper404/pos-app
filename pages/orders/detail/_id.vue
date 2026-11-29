<template>
  <v-container>
    <v-card
      v-if="loadPage"
      outlined
      class="mt-5 overflow-y-auto"
      style="height: 350px"
    >
      <Loading />
    </v-card>

    <v-alert v-else-if="detailLoadError" class="mt-5" outlined text type="error">
      {{ detailLoadError }}
    </v-alert>

    <div v-else class="mt-5 order-detail-panel">
      <v-card outlined class="order-detail-header-card">
        <v-card-text v-if="orderSummary" class="order-detail-header">
          <div class="order-detail-header__identity">
            <div class="order-detail-header__field">
              <span class="order-detail-header__label">Commande</span>
              <strong>#{{ orderSummary.ordernumber || '—' }}</strong>
            </div>
            <div class="order-detail-header__field">
              <span class="order-detail-header__label">Client</span>
              <strong>{{ orderSummary.customer || '—' }}</strong>
              <OrderContactPhone :order="orderSummary" />
            </div>
            <div class="order-detail-header__field">
              <span class="order-detail-header__label">Table</span>
              <strong>{{ orderTableLabel }}</strong>
            </div>
            <div class="order-detail-header__field">
              <span class="order-detail-header__label">Statut</span>
              <v-chip
                small
                label
                dark
                :color="detailStatusMeta.color"
                :class="['order-chip', `order-chip--${detailStatusMeta.key}`]"
              >
                <v-icon left size="16" class="order-payment-chip-icon">
                  {{ detailStatusMeta.icon }}
                </v-icon>
                {{ detailStatusMeta.label }}
              </v-chip>
            </div>
            <div
              v-if="orderPaymentStatus"
              class="order-detail-header__field"
            >
              <span class="order-detail-header__label">Paiement</span>
              <v-chip
                small
                label
                dark
                :color="detailPaymentMeta.color"
                class="order-chip order-chip--payment"
              >
                <v-icon left size="16" class="order-payment-chip-icon">
                  {{ detailPaymentMeta.icon }}
                </v-icon>
                {{ detailPaymentMeta.label }}
              </v-chip>
            </div>
            <div class="order-detail-header__field">
              <span class="order-detail-header__label">Nombre d’articles</span>
              <strong>{{ totalItemCount }}</strong>
            </div>
            <div class="order-detail-header__field">
              <span class="order-detail-header__label">Service</span>
              <TakeawayChip
                :value="orderSummary.is_takeaway"
                :fulfillment-type="orderSummary.fulfillment_type"
                show-dine-in
                show-icon
                :icon-size="18"
                small
              />
            </div>
          </div>
        </v-card-text>
      </v-card>

      <v-card v-if="clientProfile" outlined class="mb-3">
        <v-card-title class="subtitle-1">Fiche client</v-card-title>
        <v-card-text>
          <p class="mb-1 font-weight-medium">{{ clientProfile.customer.name || orderSummary.customer || 'Client sans nom' }}</p>
          <p v-if="clientProfile.customer.email" class="mb-1">{{ clientProfile.customer.email }}</p>
          <template v-if="clientProfile.loyalty">
            <p class="mb-1">Carte de fidélité {{ clientProfile.loyalty.cardNumber }}</p>
            <p class="mb-0">{{ clientProfile.loyalty.available }} points disponibles · {{ clientProfile.loyalty.balance }} points au total<span v-if="clientProfile.loyalty.reserved"> · {{ clientProfile.loyalty.reserved }} réservés</span></p>
          </template>
          <p v-else class="mb-0">Sans carte de fidélité · 0 point disponible</p>
        </v-card-text>
      </v-card>
      <LoyaltyPos v-if="orderSummary && [0, 1].includes(userAccess) && !['paid', 'refunded', 'canceled'].includes(orderSummary.payment_status)" :order-id="orderSummary.id" />
      <v-card outlined class="order-detail-list-card">
        <div class="order-detail-list">
          <v-card
            v-for="(itm, i) in detailOrder"
            :key="i"
            outlined
            class="order-detail-item mb-3"
          >
            <div class="order-detail-content">
              <div class="order-detail-image-wrap">
                <v-img
                  :src="productImageSrc(itm.image)"
                  class="order-detail-image"
                  :aspect-ratio="4 / 3"
                  height="96"
                  width="128"
                  max-width="128px"
                ></v-img>
              </div>

              <div class="order-detail-body">
                <div class="order-detail-product-row">
                  <div class="order-detail-product">
                    <div class="order-detail-product-name">
                      {{ itm.name }}
                    </div>
                    <div class="order-detail-product-price">
                      {{ lineItemAmount(itm) }}
                    </div>
                  </div>

                  <div
                    class="order-detail-qty primary white--text"
                    :aria-label="`Quantité : ${itm.qty}`"
                  >
                    <strong>{{ itm.qty }}</strong>
                  </div>
                </div>

                <div
                  v-if="customizationGroups(itm).length"
                  class="order-detail-customizations"
                >
                  <div class="order-detail-customizations__title">
                    <v-icon size="17" color="primary">
                      mdi-tune-variant
                    </v-icon>
                    <span>Choix et suppléments</span>
                  </div>
                  <CustomizationSummary
                    :groups="customizationGroups(itm)"
                  />
                </div>
              </div>
            </div>
          </v-card>
        </div>
      </v-card>

      <v-card
        v-if="discountAmount > 0 || deliveryCharge"
        outlined
        class="order-detail-discount mt-3"
      >
        <v-card-text class="order-detail-discount__content">
          <div class="order-detail-discount__row">
            <span>Sous-total</span>
            <strong>{{ formatCurrency(subtotalBeforeDiscount) }}</strong>
          </div>
          <div v-if="discountAmount > 0" class="order-detail-discount__row order-detail-discount__row--discount">
            <span>{{ discountLabel }}</span>
            <strong>-{{ formatCurrency(discountAmount) }}</strong>
          </div>
          <div class="order-detail-discount__row order-detail-discount__row--total">
            <span>Total</span>
            <strong>{{ formatCurrency(orderTotal) }}</strong>
          </div>
        </v-card-text>
      </v-card>

      <VatBreakdown
        v-if="isTvaActive || deliveryCharge"
        :details="detailOrder"
        :delivery-charge="deliveryCharge"
        class="mt-3"
      />
      <div v-if="deliveryCharge" class="text-body-2 my-3">
        Livraison : {{ formatCurrency(deliveryCharge.feeCents / 100) }}
      </div>
      <section v-if="canRenewDeliveryTracking" class="my-4">
        <v-btn outlined :loading="trackingBusy" @click="renewTracking"><v-icon left>mdi-link-variant</v-icon>Renouveler le lien de suivi</v-btn>
        <a v-if="trackingUrl" :href="trackingUrl" rel="noreferrer" class="ml-3">Suivre la livraison</a>
        <v-btn v-if="trackingUrl" icon title="Copier le lien de suivi" aria-label="Copier le lien de suivi" @click="copyTracking"><v-icon>mdi-content-copy</v-icon></v-btn>
        <v-alert v-if="trackingError" text type="error" role="alert" class="mt-3">{{ trackingError }}</v-alert>
      </section>

      <v-card v-if="orderSummary" outlined class="order-detail-attribution mt-3">
        <v-card-text class="order-detail-attribution__grid">
          <div class="order-detail-attribution__field">
            <span class="order-detail-attribution__label">Prise par</span>
            <strong>{{ orderSummary.taken_by_name || 'Non attribuee' }}</strong>
          </div>
          <div class="order-detail-attribution__field">
            <span class="order-detail-attribution__label">Preparee par</span>
            <strong>{{ orderSummary.prepared_by_name || 'Non attribuee' }}</strong>
          </div>
        </v-card-text>
      </v-card>
    </div>

    <v-alert
      v-if="orderNote"
      class="my-4"
      outlined
      text
      type="info"
      transition="scroll-x-transition"
      border="left"
    >
      Notes : {{ orderNote }}
    </v-alert>

    <v-card color="grey lighten-3" class="mt-5 order-detail-actions-card">
      <v-card-actions class="order-detail-action-bar">
        <v-btn
          v-if="canUseStaffOrderActions && canApproveOrder && !loadPage"
          color="primary"
          depressed
          class="order-detail-action order-detail-action--success text-none"
          :loading="statusActionLoading"
          :disabled="statusActionLoading"
          @click="approveOrder"
        >
          <v-icon class="order-detail-action__icon">mdi-check-circle</v-icon>
          <span class="order-detail-action__label">Valider</span>
        </v-btn>
        <v-btn
          v-if="canUseStaffOrderActions && canFinishOrder && !loadPage"
          color="success"
          depressed
          class="order-detail-action order-detail-action--success text-none"
          :loading="statusActionLoading"
          :disabled="statusActionLoading"
          @click="finishOrder"
        >
          <v-icon class="order-detail-action__icon">mdi-check-circle</v-icon>
          <span class="order-detail-action__label">Prête</span>
        </v-btn>
        <v-btn
          v-if="canCancelOrder && !loadPage"
          color="error"
          depressed
          class="order-detail-action order-detail-action--danger text-none"
          :disabled="statusActionLoading"
          @click="openCancelDialog"
        >
          <v-icon class="order-detail-action__icon">mdi-close-circle</v-icon>
          <span class="order-detail-action__label">{{ cancelActionLabel }}</span>
        </v-btn>
        <v-btn
          v-if="canUseStaffOrderActions && canCollectOrder && !loadPage"
          color="success"
          depressed
          class="order-detail-action order-detail-action--primary text-none"
          :loading="paymentLoading"
          :disabled="paymentLoading"
          @click="openPaymentDialog"
        >
          <v-icon class="order-detail-action__icon">mdi-cash-register</v-icon>
          <span class="order-detail-action__label">Encaisser</span>
        </v-btn>
        <v-btn
          v-if="canUseStaffOrderActions && orderSummary && !loadPage"
          color="primaryPurple"
          depressed
          class="order-detail-action order-detail-action--secondary white--text text-none"
          :loading="orderPrintLoading"
          :disabled="orderPrintLoading"
          @click="printOrderTicket"
        >
          <v-icon class="order-detail-action__icon" color="white">mdi-printer-outline</v-icon>
          <span class="order-detail-action__label">Imprimer commande</span>
        </v-btn>
        <v-btn
          v-if="canUseStaffOrderActions && canOpenOrderEditModal && !loadPage"
          color="success"
          depressed
          class="order-detail-action order-detail-action--secondary text-none"
          :loading="startLoading"
          :disabled="startLoading"
          @click="requestOrderEdit"
        >
          <v-icon class="order-detail-action__icon">mdi-pencil</v-icon>
          <span class="order-detail-action__label">Modifier</span>
        </v-btn>
        <v-btn
          v-if="canUseStaffOrderActions && canStartComplementaryOrder && !loadPage"
          color="success"
          depressed
          class="order-detail-action order-detail-action--secondary text-none"
          :loading="startLoading"
          :disabled="startLoading"
          @click="requestComplementaryOrder"
        >
          <v-icon class="order-detail-action__icon">mdi-plus</v-icon>
          <span class="order-detail-action__label">Ajouter une commande complémentaire</span>
        </v-btn>
        <v-btn
          color="primary"
          depressed
          class="order-detail-action order-detail-action--back text-none"
          @click="$router.go(-1)"
        >
          <v-icon class="order-detail-action__icon">mdi-arrow-left</v-icon>
          <span class="order-detail-action__label">Retour</span>
        </v-btn>
      </v-card-actions>
    </v-card>

    <v-dialog v-model="replaceCartDialog" max-width="480">
      <v-card class="se-modal">
        <v-card-title class="se-modal-title">Remplacer le panier actuel ?</v-card-title>
        <v-card-text>
          Le panier en cours sera remplacé par les produits de cette commande.
        </v-card-text>
        <v-card-actions class="se-modal-actions">
          <v-spacer></v-spacer>
          <v-btn text class="se-modal-action se-modal-action--secondary text-none" @click="cancelReplaceCart">
            Garder le panier
          </v-btn>
          <v-btn color="primary" class="se-modal-action se-modal-action--primary text-none" @click="confirmReplaceCart">
            Continuer
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="cancelOrderDialog" max-width="420" persistent>
      <v-card class="se-modal">
        <v-card-title class="se-modal-title">{{ cancelActionLabel }}</v-card-title>
        <v-card-text>{{ cancelActionMessage }}</v-card-text>
        <v-card-actions class="se-modal-actions">
          <v-spacer />
          <v-btn
            class="se-modal-action se-modal-action--secondary text-none"
            :disabled="statusActionLoading"
            @click="closeCancelDialog"
          >
            Retour
          </v-btn>
          <v-btn
            depressed
            class="se-modal-action se-modal-action--danger text-none"
            :loading="statusActionLoading"
            :disabled="statusActionLoading"
            @click="confirmCancelOrder"
          >
            <v-icon left>mdi-cancel</v-icon>
            {{ cancelActionLabel }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="paymentDialog" max-width="640">
      <v-card class="payment-picker">
        <v-card-title class="se-modal-title">Encaisser</v-card-title>
        <v-card-text>
          <div class="order-payment-total mb-4">
            <span>Total à payer</span>
            <strong>{{ formatCurrency(effectiveOrderTotal) }}</strong>
          </div>
          <div
            v-if="effectiveDiscountAmount > 0"
            class="order-payment-total order-payment-discount mb-4"
          >
            <span>{{ effectiveDiscountLabel }}</span>
            <strong>-{{ formatCurrency(effectiveDiscountAmount) }}</strong>
          </div>
          <div class="order-payment-grid">
            <v-btn
              v-for="method in paymentMethods"
              :key="method.value"
              class="order-payment-tile payment-choice text-none font-weight-bold"
              :class="`payment-choice--${method.tone}`"
              :disabled="paymentLoading"
              :loading="paymentLoading && selectedPaymentMethod === method.value"
              depressed
              @click="submitOrderPayment(method.value)"
            >
              <v-icon class="mb-2">{{ method.icon }}</v-icon>
              <span>{{ method.text }}</span>
            </v-btn>
          </div>
          <div class="payment-picker-utilities">
            <v-btn
              class="payment-picker-utility text-none"
              :disabled="paymentLoading || isDeliveryOrder"
              depressed
              @click="openOrderDiscountDialog"
            >
              <v-icon left>mdi-percent</v-icon>
              <span>{{ effectiveDiscountLabel }}</span>
            </v-btn>
          </div>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn text class="text-none" @click="paymentDialog = false">
            Retour
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="deliveryEditDialog" :persistent="deliveryEditBusy || Boolean(deliveryEditAttempt)" max-width="640">
      <v-card class="se-modal">
        <v-card-title class="se-modal-title">Modifier le prix de la livraison</v-card-title>
        <v-card-text>
          <v-alert v-if="deliveryEditError" type="error" text>{{ deliveryEditError }}</v-alert>
          <template v-if="deliveryEdit">
            <v-select v-model="deliveryEditDiscountType" :items="[{ text: 'Aucune remise', value: 'none' }, { text: 'Pourcentage', value: 'percent' }, { text: 'Montant', value: 'amount' }]" label="Remise produits" outlined :disabled="deliveryEditBusy || Boolean(deliveryEditAttempt)" />
            <v-text-field v-if="deliveryEditDiscountType !== 'none'" v-model.number="deliveryEditDiscountValue" label="Valeur" type="number" min="0" step="0.01" outlined :disabled="deliveryEditBusy || Boolean(deliveryEditAttempt)" />
            <DeliveryCheckout
              ref="deliveryEditor"
              value="delivery"
              :shop-id="Number(orderSummary.shopid)"
              :cart="deliveryEditCart"
              :discount="deliveryEditDiscount"
              :disabled="deliveryEditBusy || Boolean(deliveryEditAttempt)"
              :locked="Boolean(deliveryEditAttempt)"
              @address="acceptDeliveryEditAddress"
              @quote="deliveryEditQuote = $event; deliveryEditReady = false"
              @ready="deliveryEditConfirmed"
            />
          </template>
        </v-card-text>
        <v-card-actions class="se-modal-actions">
          <v-btn text class="se-modal-action se-modal-action--secondary text-none" :disabled="deliveryEditBusy || Boolean(deliveryEditAttempt)" @click="deliveryEditDialog = false">Annuler</v-btn>
          <v-spacer />
          <v-btn color="primary" class="se-modal-action se-modal-action--primary text-none" :loading="deliveryEditBusy" :disabled="!deliveryEditAttempt && !deliveryEditReady" @click="confirmDeliveryEdit">
            <v-icon left>mdi-check</v-icon>{{ deliveryEditAttempt ? 'Reprendre' : 'Enregistrer' }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
    <v-dialog v-model="orderDiscountDialog" max-width="520">
      <v-card>
        <v-card-title class="se-modal-title">Remise globale</v-card-title>
        <v-card-text>
          <div class="text-body-2 mb-3">
            La remise s'applique à toute la commande non encaissée.
          </div>
          <v-btn-toggle
            v-model="orderDiscountDraftType"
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
          <div
            v-if="orderDiscountDraftType === 'percent'"
            class="d-flex flex-wrap"
          >
            <v-btn
              v-for="percentage in discountPercentages"
              :key="percentage"
              outlined
              color="primary"
              class="mr-2 mb-2 text-none"
              @click="orderDiscountDraftValue = percentage"
            >
              {{ percentage }} %
            </v-btn>
          </div>
          <v-text-field
            v-model="orderDiscountDraftValue"
            :label="orderDiscountDraftType === 'percent' ? 'Pourcentage' : 'Montant de la remise'"
            :suffix="orderDiscountDraftType === 'percent' ? '%' : '€'"
            type="number"
            min="0"
            step="0.01"
            outlined
            autofocus
          ></v-text-field>
          <div class="order-discount-preview">
            <div class="d-flex justify-space-between">
              <span>Total avant remise</span>
              <strong>{{ formatCurrency(orderDiscountBaseTotal) }}</strong>
            </div>
            <div class="d-flex justify-space-between warning--text">
              <span>Remise</span>
              <strong>- {{ formatCurrency(orderDiscountPreview.amount) }}</strong>
            </div>
            <div class="d-flex justify-space-between text-h6 mt-2">
              <span>Total à payer</span>
              <strong>{{ formatCurrency(orderDiscountPreview.total) }}</strong>
            </div>
          </div>
        </v-card-text>
        <v-card-actions>
          <v-btn text class="text-none" @click="clearOrderDiscount">
            Supprimer
          </v-btn>
          <v-spacer />
          <v-btn
            text
            class="text-none"
            @click="paymentDialog = true; orderDiscountDialog = false"
          >
            Annuler
          </v-btn>
          <v-btn color="primary" class="text-none" @click="applyOrderDiscount">
            Appliquer
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="receiptDialog" max-width="560" persistent>
      <v-card>
        <v-card-title class="se-modal-title">Ticket de caisse</v-card-title>
        <v-card-text>
          <div class="order-receipt-grid">
            <v-btn
              color="primary"
              class="order-receipt-tile text-none"
              :disabled="receiptPrinting"
              depressed
              dark
              @click="confirmOrderReceipt(true)"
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
              class="order-receipt-tile text-none"
              depressed
              :disabled="receiptPrinting"
              @click="confirmOrderReceipt(false)"
            >
              <v-icon class="mb-2">mdi-receipt-text-remove-outline</v-icon>
              <span>Pas de ticket</span>
            </v-btn>
          </div>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn
            text
            class="text-none"
            :disabled="receiptPrinting"
            @click="receiptDialog = false"
          >
            Retour
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <OrderEditModal
      v-model="orderEditDialog"
      :order-number="String((orderSummary && orderSummary.ordernumber) || '')"
      @completed="handleOrderEditCompleted"
    />
  </v-container>
</template>

<script>
import OrderEditModal from '@/components/orders/OrderEditModal'
import OrderContactPhone from '@/components/orders/OrderContactPhone.vue'
import TakeawayChip from '@/components/orders/TakeawayChip'
import VatBreakdown from '@/components/orders/VatBreakdown'
import DeliveryCheckout from '@/components/delivery/DeliveryCheckout.vue'
import LoyaltyPos from '@/components/loyalty/LoyaltyPos.vue'
import { deliveryChargeFor } from '@/helpers/vat'
import { buildTrackingApi } from '@/helpers/deliveryTracking.js'
import CustomizationSummary from '@/components/products/CustomizationSummary'
import price from '@/helpers/price'
import { calculateDiscount } from '@/helpers/discount'
import { groupCustomizationSelections } from '@/helpers/customizations'
import { getPaymentMethodOptions } from '@/helpers/paymentMethods'
import { isProviderRefundable } from '@/helpers/paymentStatus'
import terminalCheckout from '@/mixins/terminalCheckout'
import {
  buildCashierReceiptPayload,
} from '@/helpers/cashierReceipt'
import {
  sendReceiptBundle,
} from '@/helpers/receiptBundle'
import {
  buildOrderTicketPayload,
  sendOrderTicket,
} from '@/helpers/orderTicket'
import { isQrClientAccess } from '@/helpers/checkoutAccess'
const {
  canEditOrder: isOrderEditable,
  canStartComplementaryOrder: canCreateComplementaryOrder,
  canUseOrderEditModal,
} = require('@/helpers/orderEdit')
const {
  getPaymentStatusText,
  getPaymentStatusColor,
} = require('@/helpers/paymentStatus')

export default {
  components: {
    OrderEditModal,
    OrderContactPhone,
    TakeawayChip,
    VatBreakdown,
    DeliveryCheckout,
    LoyaltyPos,
    CustomizationSummary,
  },
  mixins: [price, terminalCheckout],
  beforeRouteLeave(to, from, next) {
    next(this.deliveryEditBusy || this.deliveryEditAttempt ? false : undefined)
  },
  beforeRouteUpdate(to, from, next) {
    next(this.deliveryEditBusy || this.deliveryEditAttempt ? false : undefined)
  },
  layout() {
    return parseInt(localStorage.getItem('access')) === 0
      ? 'default'
      : 'clientside'
  },
  middleware: 'auth',
  data() {
    return {
      id: this.$route.params.id,
      loadPage: false,
      loadedOrderId: null,
      detailLoadError: '',
      detailRequestId: 0,
      actionRequestId: 0,
      startLoading: false,
      orderEditDialog: false,
      deliveryEditDialog: false,
      trackingBusy: false,
      trackingUrl: null,
      trackingKey: null,
      trackingError: '',
      deliveryEditBusy: false,
      deliveryEdit: null,
      deliveryEditQuote: null,
      deliveryEditResolution: null,
      deliveryEditReady: false,
      deliveryEditBasis: '',
      deliveryEditAttempt: null,
      deliveryEditError: '',
      deliveryEditDiscountType: 'none',
      deliveryEditDiscountValue: 0,
      replaceCartDialog: false,
      pendingStart: null,
      paymentDialog: false,
      orderDiscountDialog: false,
      orderDiscountType: null,
      orderDiscountValue: null,
      orderDiscountDraftType: 'percent',
      orderDiscountDraftValue: 0,
      receiptDialog: false,
      selectedPaymentMethod: null,
      pendingPaymentMethod: null,
      paymentLoading: false,
      receiptPrinting: false,
      orderPrintLoading: false,
      statusActionLoading: false,
      cancelOrderDialog: false,
    }
  },

  computed: {
    clientProfile() {
      const user = this.$store.state.users && this.$store.state.users.user || {}
      const order = this.orderSummary
      if (this.$store.state.authenticated === false || user.session_subject !== 'staff' || user.access == null || ![0, 1, 4, 5].includes(Number(user.access)) || !order || Number(user.shopid) !== Number(order.shopid)) return null
      const profile = order.clientProfile
      return profile && profile.customer && Number(profile.customer.shopId) === Number(user.shopid) ? profile : null
    },
    trackingScope() {
      const user = this.$store.state.users?.user || {}
      return JSON.stringify([user.shopid, user.id, user.access, user.session_subject, this.orderSummary?.delivery_id])
    },
    canRenewDeliveryTracking() {
      const { canOperateDelivery } = require('@/helpers/staffRoles')
      const user = this.$store.state.users?.user
      return Boolean(this.$store.state.authenticated !== false && this.isDeliveryOrder && canOperateDelivery(user) &&
        String(user.shopid) === String(this.orderSummary.shopid))
    },
    staticURL() {
      return this.$store.get('staticURL').replace(/\/+$/, '')
    },
    detailOrder() {
      if (this.loadPage || this.loadedOrderId !== String(this.id)) return []
      return this.$store.get('orders/detailOrder') || []
    },
    orderSummary() {
      return this.detailOrder[0] || null
    },
    canEditOrder() {
      return isOrderEditable(this.orderSummary || {})
    },
    userAccess() {
      const user = this.$store.get('users/user') || {}
      const access =
        user.access === undefined || user.access === null
          ? localStorage.getItem('access')
          : user.access
      return Number(access)
    },
    isQrClientOrderDetail() {
      return isQrClientAccess(this.userAccess)
    },
    canUseStaffOrderActions() {
      return !this.isQrClientOrderDetail
    },
    canOpenOrderEditModal() {
      if (this.isDeliveryOrder) return this.canEditDelivery
      return canUseOrderEditModal(this.userAccess, this.orderSummary || {})
    },
    isDeliveryOrder() {
      return this.orderSummary && (this.orderSummary.fulfillment_type === 'delivery' || this.orderSummary.delivery_id != null)
    },
    deliveryCharge() {
      return deliveryChargeFor(this.orderSummary || {})
    },
    canEditDelivery() {
      const order = this.orderSummary || {}
      return Boolean(this.isDeliveryOrder && [0, 1].includes(this.userAccess) && order.payment_status === 'unpaid' &&
        !order.payment_provider && [1, 2, 3].includes(Number(order.status)) && ['unassigned', 'assigned'].includes(order.delivery_status))
    },
    deliveryEditCart() {
      return (this.deliveryEdit?.items || []).map(item => ({ product_id: item.product_id, quantity: item.quantity,
        selected_product_step_choice_ids: item.selections.map(selection => selection.product_customization_step_choice_id) }))
    },
    deliveryEditDiscount() {
      return { type: this.deliveryEditDiscountType, value: this.deliveryEditDiscountType === 'none' ? 0 : Number(this.deliveryEditDiscountValue) }
    },
    canStartComplementaryOrder() {
      return (
        this.canUseStaffOrderActions &&
        canCreateComplementaryOrder(this.orderSummary || {})
      )
    },
    hasLocalCart() {
      const cart = this.$store.get('cart/dataCart')
      return Array.isArray(cart) && cart.length > 0
    },
    hasUnsafeCheckoutAttempt() {
      const status = this.$store.get('cart/clientOrderStatus') || 'idle'
      return (
        Boolean(this.$store.get('cart/clientOrderOrderId')) ||
        ['pending', 'uncertain', 'stripe_prepared'].includes(status)
      )
    },
    orderNote() {
      const remark = this.detailOrder[0] && this.detailOrder[0].remark
      return typeof remark === 'string' ? remark.trim() : ''
    },
    orderPaymentStatus() {
      return this.detailOrder[0] || null
    },
    orderTableLabel() {
      const order = this.orderSummary || {}
      const table =
        order.service_point_name ||
        order.table_name ||
        order.table ||
        order.service_point ||
        ''
      if (String(table).trim()) return table
      return order.is_takeaway ? 'À emporter' : 'Comptoir'
    },
    orderStatusText() {
      const labels = {
        1: 'En attente',
        2: 'En préparation',
        3: 'Terminée',
        4: 'Annulée',
      }
      return (
        labels[Number(this.orderSummary && this.orderSummary.status)] ||
        'Inconnue'
      )
    },
    orderStatusColor() {
      const colors = {
        1: 'grey darken-1',
        2: 'success',
        3: 'primary',
        4: 'warning darken-1',
      }
      return (
        colors[Number(this.orderSummary && this.orderSummary.status)] ||
        'grey'
      )
    },
    detailStatusMeta() {
      switch (Number(this.orderSummary && this.orderSummary.status)) {
        case 2:
          return {
            key: 'preparing',
            label: 'En préparation',
            color: 'success',
            icon: 'mdi-silverware-fork-knife',
          }
        case 3:
          return {
            key: 'done',
            label: 'Terminée',
            color: 'primary',
            icon: 'mdi-check-decagram-outline',
          }
        case 4:
          return {
            key: 'canceled',
            label: 'Annulée',
            color: 'warning',
            icon: 'mdi-close-octagon-outline',
          }
        default:
          return {
            key: 'received',
            label: 'En attente',
            color: 'grey',
            icon: 'mdi-timer-sand',
          }
      }
    },
    detailPaymentMeta() {
      return this.paymentMeta(this.orderPaymentStatus || {})
    },
    currentUser() {
      return this.$store.get('users/user') || {}
    },
    canApproveOrder() {
      return Boolean(this.orderSummary && Number(this.orderSummary.status) === 1)
    },
    canFinishOrder() {
      return Boolean(this.orderSummary && Number(this.orderSummary.status) === 2)
    },
    canCancelOrder() {
      return Boolean(
        this.orderSummary &&
          ![3, 4].includes(Number(this.orderSummary.status))
      )
    },
    isProviderRefund() {
      return isProviderRefundable(this.orderSummary)
    },
    cancelActionLabel() {
      return this.isQrClientOrderDetail || !this.isProviderRefund
        ? 'Annuler'
        : 'Rembourser'
    },
    cancelActionMessage() {
      return !this.isQrClientOrderDetail && this.isProviderRefund
        ? 'Êtes-vous sûr de vouloir rembourser cette commande ?'
        : 'Êtes-vous sûr de vouloir annuler cette commande ?'
    },
    totalItemCount() {
      return this.detailOrder.reduce((total, item) => {
        const quantity = Number(item && item.qty)
        return total + (Number.isFinite(quantity) ? quantity : 0)
      }, 0)
    },
    isTvaActive() {
      return [true, 1, '1', 'true'].includes(
        this.$store.get('shop/activate_tva')
      )
    },
    shopInfo() {
      return {
        shop_name: this.$store.get('shop/shop_name'),
        shop_adress: this.$store.get('shop/shop_adress'),
        shop_phone: this.$store.get('shop/shop_phone'),
        shop_siret: this.$store.get('shop/shop_siret'),
        shop_naf: this.$store.get('shop/shop_naf'),
        shop_vat_number: this.$store.get('shop/shop_vat_number'),
        receipt_review_qr_url: this.$store.get('shop/receipt_review_qr_url'),
        receipt_review_qr_label: this.$store.get('shop/receipt_review_qr_label'),
        cash_register_number: this.$store.get('shop/cash_register_number'),
        shop_printer_ip: this.$store.get('shop/shop_printer_ip'),
        smart_print_app: this.$store.get('shop/smart_print_app'),
        activate_tva: this.$store.get('shop/activate_tva'),
      }
    },
    paymentMethods() {
      return getPaymentMethodOptions(
        this.$store.get('shop/shop_payment_methods'), this.checkoutTerminalReader
      )
    },
    discountPercentages() {
      return this.$store.get('shop/shop_discount_percentages') || [5, 10, 15, 20]
    },
    canCollectOrder() {
      return Boolean(
        this.canUseStaffOrderActions &&
          this.orderSummary &&
          ['unpaid', 'requires_payment'].includes(
            this.orderSummary.payment_status
          )
      )
    },
    subtotalBeforeDiscount() {
      const subtotal = this.orderSummary && this.orderSummary.subtotal_before_discount
      return this.roundPrice(subtotal != null ? Number(subtotal) + (this.deliveryCharge ? this.deliveryCharge.feeCents / 100 : 0) : this.orderTotal)
    },
    discountAmount() {
      const savedAmount = this.orderSummary && this.orderSummary.discount_amount
      if (savedAmount != null) {
        return Math.max(0, this.roundPrice(savedAmount))
      }
      return Math.max(0, this.roundPrice(this.subtotalBeforeDiscount - this.orderTotal))
    },
    discountLabel() {
      const order = this.orderSummary || {}
      const value = Number(order.discount_value)
      if (order.discount_type === 'percent' && Number.isFinite(value)) {
        return `Remise (${value} %)`
      }
      if (order.discount_type === 'amount' && Number.isFinite(value)) {
        return `Remise (${this.formatCurrency(value)})`
      }
      return 'Remise'
    },
    orderDiscountBaseTotal() {
      return this.roundPrice(this.orderTotal)
    },
    orderDiscountPreview() {
      return calculateDiscount({
        subtotal: this.orderDiscountBaseTotal,
        type: this.orderDiscountDraftType,
        value: this.orderDiscountDraftValue,
      })
    },
    effectiveDiscount() {
      if (!this.orderDiscountType || this.isDeliveryOrder) {
        return calculateDiscount({
          subtotal: this.orderDiscountBaseTotal,
          type: 'none',
          value: 0,
        })
      }
      return calculateDiscount({
        subtotal: this.orderDiscountBaseTotal,
        type: this.orderDiscountType,
        value: this.orderDiscountValue,
      })
    },
    effectiveDiscountType() {
      return this.effectiveDiscount.amount > 0 ? this.effectiveDiscount.type : 'none'
    },
    archiveDiscountType() {
      if (this.isDeliveryOrder) return null
      return this.orderDiscountType === null ? null : this.effectiveDiscountType
    },
    effectiveDiscountValue() {
      return this.effectiveDiscount.amount > 0 ? this.effectiveDiscount.value : 0
    },
    archiveDiscountValue() {
      if (this.isDeliveryOrder) return null
      return this.orderDiscountType === null ? null : this.effectiveDiscountValue
    },
    effectiveDiscountAmount() {
      return this.effectiveDiscount.amount
    },
    effectiveOrderTotal() {
      return this.effectiveDiscount.total
    },
    effectiveDiscountLabel() {
      if (this.effectiveDiscountType === 'percent') {
        return `Remise (${this.effectiveDiscountValue} %)`
      }
      if (this.effectiveDiscountType === 'amount') {
        return `Remise (${this.formatCurrency(this.effectiveDiscountValue)})`
      }
      return 'Remise'
    },
    orderTotal() {
      return this.roundPrice(
        this.orderSummary && this.orderSummary.subtotal != null
          ? this.orderSummary.subtotal
          : this.detailOrder.reduce(
              (total, item) => total + this.parsePrice(item && item.total),
              0
            )
      )
    },
  },
  watch: {
    trackingScope() { this.trackingUrl = null; this.trackingKey = null; this.trackingError = ''; this.trackingBusy = false },
    '$route.params.id'(id) {
      this.loadOrderDetail(id)
    },
  },
  async mounted() {
    if (this.canUseStaffOrderActions) {
      await this.$store.dispatch('shop/getCurrentShopInfo')
    }
    this.loadOrderDetail(this.id)
  },
  methods: {
    async renewTracking() {
      if (!this.canRenewDeliveryTracking || this.trackingBusy) return
      this.trackingBusy = true
      this.trackingError = ''
      if (!this.trackingKey) this.trackingKey = require('uuid').v4()
      const requestId = this.detailRequestId
      const scope = this.trackingScope
      try {
        const result = await buildTrackingApi({ baseURL: process.env.privateURL }).rotate({ deliveryId: String(this.orderSummary.delivery_id),
          idempotencyKey: this.trackingKey, bearer: localStorage.getItem('token') })
        if (this._isDestroyed || requestId !== this.detailRequestId || scope !== this.trackingScope || !this.canRenewDeliveryTracking) return
        this.trackingKey = null
        this.trackingUrl = result.trackingUrl
        if (!this.trackingUrl) this.trackingError = 'Ce renouvellement a deja ete traite. Demandez un nouveau lien.'
      } catch (_) {
        if (requestId === this.detailRequestId && scope === this.trackingScope) this.trackingError = 'Suivi indisponible. Reprenez le renouvellement pour verifier son resultat.'
      } finally { if (requestId === this.detailRequestId && scope === this.trackingScope) this.trackingBusy = false }
    },
    async copyTracking() {
      try { await navigator.clipboard.writeText(new URL(this.trackingUrl, window.location.origin).href) }
      catch (_) { this.trackingError = 'Le lien ne peut pas etre copie. Ouvrez le suivi pour le partager.' }
    },
    async loadOrderDetail(id) {
      const requestedId = String(id)
      const requestId = this.detailRequestId + 1
      this.detailRequestId = requestId
      this.trackingUrl = null
      this.trackingKey = null
      this.trackingError = ''
      this.trackingBusy = false
      this.actionRequestId += 1
      this.startLoading = false
      this.$store.dispatch('orderEdit/invalidateBegin')
      this.id = id
      this.loadPage = true
      this.loadedOrderId = null
      this.detailLoadError = ''
      this.orderEditDialog = false
      this.replaceCartDialog = false
      this.pendingStart = null
      this.paymentDialog = false
      this.receiptDialog = false
      this.selectedPaymentMethod = null
      this.pendingPaymentMethod = null
      this.cancelOrderDialog = false
      this.statusActionLoading = false

      try {
        const loaded = await this.$store.dispatch('orders/getDetailOrder', id)
        if (requestId !== this.detailRequestId) return
        if (!loaded) {
          this.detailLoadError =
            this.$store.get('orders/message') ||
            'Impossible de charger la commande.'
          return
        }
        this.loadedOrderId = requestedId
      } finally {
        if (requestId === this.detailRequestId) {
          this.loadPage = false
          if (this.$route.query?.deliveryEdit === '1' && this.canEditDelivery) await this.openDeliveryEdit()
        }
      }
    },
    requestOrderEdit() {
      if (this.isDeliveryOrder) return this.openDeliveryEdit()
      if (!this.canOpenOrderEditModal) return
      this.requestOrderStart('edit')
    },
    acceptDeliveryEditAddress(resolution) {
      this.deliveryEditReady = false
      if (resolution && (resolution.complement || resolution.instructions)) {
        this.deliveryEditResolution = null
        this.deliveryEditError = 'La modification des complements et consignes ne peut pas etre enregistree dans ce parcours.'
        return
      }
      this.deliveryEditResolution = resolution
      this.deliveryEditError = ''
    },
    deliveryEditConfirmed(ready) {
      this.deliveryEditReady = ready
      this.deliveryEditBasis = ready ? JSON.stringify({ quote: this.deliveryEditQuote, resolution: this.deliveryEditResolution, discount: this.deliveryEditDiscount }) : ''
    },
    async openDeliveryEdit() {
      if (!this.canEditDelivery || this.deliveryEditBusy) return
      if (this.deliveryEditAttempt) { this.deliveryEditDialog = true; return }
      const orderId = this.orderSummary.id
      this.deliveryEditDialog = true
      this.deliveryEditBusy = true
      this.deliveryEditError = ''
      this.deliveryEdit = null
      this.deliveryEditReady = false
      this.deliveryEditQuote = null
      this.deliveryEditResolution = null
      try {
        const response = await this.$axios.get(`/baseurl/api/v1/orders/${orderId}/edit`, {
          headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
        })
        if (this.orderSummary?.id !== orderId) return
        this.deliveryEdit = response.data.data
        this.deliveryEditDiscountType = this.deliveryEdit.order.discount_type || 'none'
        this.deliveryEditDiscountValue = Number(this.deliveryEdit.order.discount_value || 0)
      } catch (_) {
        this.deliveryEditError = 'Cette livraison ne peut plus etre modifiee. Rechargez la commande.'
      } finally { this.deliveryEditBusy = false }
    },
    async confirmDeliveryEdit() {
      if (this.deliveryEditBusy || !this.deliveryEdit) return
      if (!this.deliveryEditAttempt) {
        if (!this.canEditDelivery || !this.deliveryEditReady || !this.deliveryEditQuote || !this.deliveryEditResolution ||
          Date.parse(this.deliveryEditQuote.expiresAt) <= Date.now() || this.deliveryEditBasis !== JSON.stringify({
            quote: this.deliveryEditQuote, resolution: this.deliveryEditResolution, discount: this.deliveryEditDiscount,
          })) return
        const key = Array.from(crypto.getRandomValues(new Uint8Array(16)), value => value.toString(16).padStart(2, '0')).join('')
        this.deliveryEditAttempt = {
          content_revision: this.deliveryEdit.content_revision,
          expected_total: this.deliveryEditQuote.grandTotalCents / 100,
          items: this.deliveryEditCart,
          delivery_quote_token: this.deliveryEditQuote.quoteToken,
          address_resolution_token: this.deliveryEditResolution.addressResolutionToken,
          delivery_expected_version: this.deliveryEdit.order.delivery_version,
          delivery_idempotency_key: key,
          discount_type: this.deliveryEditDiscount.type,
          discount_value: this.deliveryEditDiscount.value,
        }
      }
      this.deliveryEditBusy = true
      try {
        await this.$axios.patch(`/baseurl/api/v1/orders/${this.deliveryEdit.order.id}/items`, this.deliveryEditAttempt, {
          headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
        })
        this.deliveryEditAttempt = null
        this.deliveryEditDialog = false
        await this.loadOrderDetail(this.id)
      } catch (error) {
        if (error.response && error.response.status >= 400 && error.response.status < 500) {
          this.deliveryEditAttempt = null
          this.deliveryEditReady = false
          this.deliveryEditError = error.response.data?.data?.code === 'DELIVERY_ADDRESS_CHANGE_NOT_ALLOWED'
            ? "Conservez l'adresse deja validee pour garder les complements et consignes enregistres."
            : 'La commande ou les frais ont change. Rechargez puis confirmez un nouveau devis.'
        } else {
          this.deliveryEditError = 'Reponse indisponible. Reprenez pour verifier cette modification.'
        }
      } finally { this.deliveryEditBusy = false }
    },
    requestComplementaryOrder() {
      if (!this.canStartComplementaryOrder) return
      this.requestOrderStart('complementary')
    },
    requestOrderStart(type) {
      this.pendingStart = type
      if (this.hasUnsafeCheckoutAttempt) {
        this.pendingStart = null
        this.$store.dispatch(
          'notifications/error',
          'Terminez ou vérifiez le paiement en cours avant de modifier une commande.'
        )
        this.$router.push('/cart')
        return
      }
      if (this.hasLocalCart) {
        this.pendingStart = type
        this.replaceCartDialog = true
        return
      }
      this.startPendingOrder()
    },
    isCurrentOrderDetail(orderId, actionRequestId) {
      return (
        !this.loadPage &&
        this.loadedOrderId === String(orderId) &&
        String(this.$route.params.id) === String(orderId) &&
        this.actionRequestId === actionRequestId
      )
    },
    cancelReplaceCart() {
      this.replaceCartDialog = false
      this.pendingStart = null
    },
    confirmReplaceCart() {
      this.replaceCartDialog = false
      this.startPendingOrder()
    },
    startPendingOrder() {
      const type = this.pendingStart
      this.pendingStart = null
      if (type === 'edit') return this.startOrderEdit()
      if (type === 'complementary') return this.startComplementaryOrder()
    },
    async startOrderEdit() {
      const orderId = this.loadedOrderId
      const actionRequestId = this.actionRequestId + 1
      this.actionRequestId = actionRequestId
      if (
        !this.isCurrentOrderDetail(orderId, actionRequestId) ||
        !this.canOpenOrderEditModal
      ) {
        return
      }
      this.startLoading = true
      try {
        this.$store.dispatch('orders/setComplementaryOrder', null)
        const result = await this.$store.dispatch('orderEdit/begin', orderId)
        if (
          !result ||
          !result.ok ||
          !this.isCurrentOrderDetail(orderId, actionRequestId)
        ) {
          return
        }
        this.orderEditDialog = true
      } finally {
        if (this.actionRequestId === actionRequestId) {
          this.startLoading = false
        }
      }
    },
    async startComplementaryOrder() {
      const orderId = this.loadedOrderId
      const actionRequestId = this.actionRequestId + 1
      this.actionRequestId = actionRequestId
      if (
        !this.isCurrentOrderDetail(orderId, actionRequestId) ||
        !this.canStartComplementaryOrder
      ) {
        return
      }
      const order = this.orderSummary || {}
      this.startLoading = true
      try {
        await this.$store.dispatch('cart/abandonCheckout', { safe: true })
        if (!this.isCurrentOrderDetail(orderId, actionRequestId)) return
        await this.$store.dispatch('orderEdit/cancel')
        if (!this.isCurrentOrderDetail(orderId, actionRequestId)) return
        this.$store.dispatch('cart/setTocart', null)
        this.$store.dispatch('cart/setTotal', 0)
        this.$store.dispatch('cart/setIndex', 0)
        this.$store.dispatch('orders/setComplementaryOrder', {
          customer: order.customer || '',
          customerID: order.customerID == null ? null : order.customerID,
        })
        this.$router.push('/menus')
      } finally {
        if (this.actionRequestId === actionRequestId) {
          this.startLoading = false
        }
      }
    },
    handleOrderEditCompleted() {
      this.loadOrderDetail(this.id)
    },
    async updateOrderStatus(status) {
      if (
        !this.canUseStaffOrderActions ||
        this.statusActionLoading ||
        !this.orderSummary
      ) return false
      this.statusActionLoading = true
      try {
        const result = await this.$store.dispatch('orders/updateOrder', {
          id: this.orderSummary.id,
          data: {
            operator: this.currentUser.id,
            status,
          },
        })
        if (!result) {
          this.$store.dispatch(
            'notifications/error',
            this.$store.get('orders/message') ||
              'Impossible de modifier le statut de la commande.'
          )
          return false
        }
        await this.loadOrderDetail(this.id)
        return true
      } finally {
        this.statusActionLoading = false
      }
    },
    async approveOrder() {
      if (!this.canApproveOrder) return
      const updated = await this.updateOrderStatus(2)
      if (updated && this.shouldAutoPrintOrderTickets()) {
        this.printOrderTicket()
      }
    },
    finishOrder() {
      if (!this.canFinishOrder) return
      return this.updateOrderStatus(3)
    },
    shouldAutoPrintOrderTickets() {
      return [true, 1, '1', 'true'].includes(
        this.$store.get('shop/auto_print_order_tickets')
      )
    },
    openCancelDialog() {
      if (!this.canCancelOrder || this.statusActionLoading) return
      this.cancelOrderDialog = true
    },
    closeCancelDialog() {
      if (this.statusActionLoading) return
      this.cancelOrderDialog = false
    },
    async confirmCancelOrder() {
      if (!this.canCancelOrder || this.statusActionLoading) return
      this.statusActionLoading = true
      try {
        let result
        if (!this.isQrClientOrderDetail && this.isProviderRefund) {
          result = await this.$store.dispatch('orders/refundStripeOrder', {
            id: this.orderSummary.payment_order_id || this.orderSummary.id,
            paymentProvider: this.orderSummary.payment_provider,
          })
        } else {
          result = await this.$store.dispatch('orders/updateOrder', {
            id: this.orderSummary.id,
            data: {
              operator: this.currentUser.id,
              status: 4,
            },
          })
        }
        if (!result) return
        this.cancelOrderDialog = false
        await this.loadOrderDetail(this.id)
      } finally {
        this.statusActionLoading = false
      }
    },
    openPaymentDialog() {
      if (!this.canCollectOrder || this.paymentLoading) return
      this.selectedPaymentMethod = null
      this.paymentDialog = true
    },
    openOrderDiscountDialog() {
      if (this.isDeliveryOrder) return
      if (!this.canCollectOrder || this.paymentLoading) return
      this.orderDiscountDraftType =
        this.orderDiscountType && this.orderDiscountType !== 'none'
          ? this.orderDiscountType
          : 'percent'
      this.orderDiscountDraftValue =
        this.orderDiscountType && this.orderDiscountType !== 'none'
          ? this.orderDiscountValue
          : 0
      this.paymentDialog = false
      this.orderDiscountDialog = true
    },
    applyOrderDiscount() {
      if (this.isDeliveryOrder) return
      const preview = this.orderDiscountPreview
      if (!preview.value || !preview.amount) {
        this.clearOrderDiscount()
        return
      }
      this.orderDiscountType = preview.type
      this.orderDiscountValue = preview.value
      this.orderDiscountDialog = false
      this.paymentDialog = true
    },
    clearOrderDiscount() {
      this.orderDiscountType = 'none'
      this.orderDiscountValue = 0
      this.orderDiscountDraftValue = 0
      this.orderDiscountDialog = false
      this.paymentDialog = true
    },
    submitOrderPayment(paymentMethod) {
      if (!this.canCollectOrder || this.paymentLoading) return
      this.selectedPaymentMethod = paymentMethod
      this.pendingPaymentMethod = paymentMethod
      this.paymentDialog = false
      this.receiptDialog = true
    },
    async confirmOrderReceipt(wantsReceipt) {
      if (this.paymentLoading || this.receiptPrinting) return
      const paymentMethod = this.pendingPaymentMethod
      const order = this.orderSummary
      const details = this.detailOrder.slice()
      if (!paymentMethod || !order || !this.canCollectOrder) {
        this.receiptDialog = false
        return
      }

      this.paymentLoading = true
      this.receiptDialog = false
      try {
        if (this.isCheckoutTerminalMethod(paymentMethod)) {
          await this.$router.push(this.terminalCheckoutLocation(order.id, wantsReceipt, {
            type: this.archiveDiscountType, value: this.archiveDiscountValue,
          }))
          return
        }
        const collected = await this.$store.dispatch('orders/collectOrderPayment', {
          id: order.id,
          payment_method: paymentMethod,
          discountType: this.archiveDiscountType,
          discountValue: this.archiveDiscountValue,
          notify: false,
        })
        if (!collected) {
          this.$store.dispatch(
            'notifications/error',
            this.$store.get('orders/message') ||
              "Impossible d'encaisser la commande."
          )
          this.receiptDialog = true
          return
        }

        if (wantsReceipt) {
          this.receiptPrinting = true
          try {
            sendReceiptBundle({
              receiptPayload: buildCashierReceiptPayload({
                order,
                details,
                shopInfo: this.shopInfo,
                fallbackPaymentMethod: paymentMethod,
              }),
              smartPrint: this.shopInfo.smart_print_app,
              printerIp: this.shopInfo.shop_printer_ip,
              dispatch: this.$store.dispatch,
            })
          } catch (error) {
            this.$store.dispatch(
              'notifications/error',
              error.message || "L'impression du ticket a échoué."
            )
          } finally {
            this.receiptPrinting = false
          }
        }

        this.$store.dispatch(
          'notifications/success',
          'Commande encaissée avec succès.'
        )
        await this.loadOrderDetail(this.id)
      } finally {
        this.paymentLoading = false
        this.pendingPaymentMethod = null
        this.selectedPaymentMethod = null
      }
    },
    printOrderTicket() {
      if (
        !this.canUseStaffOrderActions ||
        this.orderPrintLoading ||
        !this.orderSummary
      ) return
      this.orderPrintLoading = true
      try {
        sendOrderTicket({
          payload: buildOrderTicketPayload({
            order: this.orderSummary,
            details: this.detailOrder,
            shopInfo: this.shopInfo,
          }),
          smartPrint: this.shopInfo.smart_print_app,
          printerIp: this.shopInfo.shop_printer_ip,
          kitchenPrinterMode: this.$store.get('shop/kitchen_printer_mode'),
          kitchenPrinterIp: this.$store.get('shop/kitchen_printer_ip'),
          dispatch: this.$store.dispatch,
        })
      } catch (error) {
        this.$store.dispatch(
          'notifications/error',
          error.message || "L'impression du ticket a échoué."
        )
      } finally {
        this.orderPrintLoading = false
      }
    },
    customizationGroups(item) {
      const value = item || {}
      const snapshots = [
        value.customization_selections,
        value.customizationSelections,
        value.customization_snapshots,
        value.customizationSnapshots,
      ].find((selections) => Array.isArray(selections) && selections.length)
      return groupCustomizationSelections(snapshots || value.customizationList)
    },
    productImageSrc(image) {
      const fileName = image || 'default.png'
      return `${this.staticURL}/api/v1/imgproducts/${fileName}`
    },
    lineItemAmount(item) {
      const amount =
        item.total !== undefined && item.total !== null
          ? item.total
          : item.price
      return this.formatCurrency(amount)
    },
    paymentStatusText(item) {
      return getPaymentStatusText(item)
    },
    paymentStatusColor(item) {
      return getPaymentStatusColor(item)
    },
    paymentMeta(item) {
      switch (item.payment_status) {
        case 'paid':
          return {
            label: getPaymentStatusText(item),
            color: getPaymentStatusColor(item),
            icon: 'mdi-check-circle-outline',
          }
        case 'unpaid':
          return {
            label: getPaymentStatusText(item),
            color: getPaymentStatusColor(item),
            icon: /comptoir/i.test(item.payment || '')
              ? 'mdi-cash-register'
              : 'mdi-cash-clock',
          }
        case 'requires_payment':
          return {
            label: getPaymentStatusText(item),
            color: getPaymentStatusColor(item),
            icon: 'mdi-timer-sand',
          }
        case 'refunded':
          return {
            label: getPaymentStatusText(item),
            color: getPaymentStatusColor(item),
            icon: 'mdi-cash-refund',
          }
        case 'failed':
          return {
            label: getPaymentStatusText(item),
            color: getPaymentStatusColor(item),
            icon: 'mdi-alert-circle-outline',
          }
        default:
          return {
            label: getPaymentStatusText(item),
            color: getPaymentStatusColor(item),
            icon: 'mdi-credit-card-outline',
          }
      }
    },
  },
}
</script>

<style scoped>
.order-detail-panel {
  max-height: 70vh;
  overflow-y: auto;
}

.order-detail-header-card,
.order-detail-list-card,
.order-detail-attribution {
  border-radius: 12px !important;
}

.order-detail-discount {
  border-radius: 12px !important;
}

.order-detail-discount__content {
  display: grid;
  gap: 8px;
  padding: 14px 20px;
}

.order-detail-discount__row {
  align-items: center;
  color: rgba(0, 0, 0, 0.68);
  display: flex;
  font-size: 14px;
  justify-content: space-between;
  gap: 16px;
}

.order-detail-discount__row strong {
  color: rgba(0, 0, 0, 0.87);
  white-space: nowrap;
}

.order-detail-discount__row--discount {
  color: #00e676;
}

.order-detail-discount__row--discount strong {
  color: #00e676;
}

.order-detail-discount__row--total {
  border-top: 1px solid rgba(0, 0, 0, 0.12);
  color: rgba(0, 0, 0, 0.87);
  font-size: 16px;
  margin-top: 4px;
  padding-top: 10px;
}

.order-detail-list-card {
  margin-top: 12px;
  overflow: hidden;
}

.order-detail-header {
  align-items: center;
  color: rgba(0, 0, 0, 0.87);
  display: flex;
  gap: 12px;
  justify-content: space-between;
  padding: 12px 14px 16px;
}

.order-detail-header__identity {
  display: grid;
  gap: 8px 12px;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  min-width: 0;
  width: 100%;
}

.order-detail-header__field {
  align-items: center;
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  text-align: center;
}

.order-detail-header__field strong {
  color: rgba(0, 0, 0, 0.87);
  font-family: Poppins, sans-serif;
  font-size: 18px;
  font-weight: 700;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.order-detail-header__field .v-chip {
  align-self: center;
  max-width: 100%;
}

.order-chip {
  border-radius: 999px !important;
  font-size: 0.74rem !important;
  font-weight: 900 !important;
  height: 28px !important;
  letter-spacing: 0;
  padding: 0 12px !important;
}

.order-chip ::v-deep .v-chip__content,
.order-chip .v-icon {
  color: inherit !important;
}

.order-chip--received,
.order-chip--waiting {
  background: #8a94a6 !important;
  color: #ffffff !important;
}

.order-chip--preparing,
.order-chip--paid {
  background: #00d97e !important;
  color: #ffffff !important;
}

.order-chip--done {
  background: #1976d2 !important;
  color: #ffffff !important;
}

.order-chip--canceled,
.order-chip--counter,
.order-chip--refunded {
  background: #ff9f0a !important;
  color: #ffffff !important;
}

.order-chip--failed {
  background: #ef4444 !important;
  color: #ffffff !important;
}

.order-chip--payment {
  height: 28px !important;
  max-width: 100%;
  padding: 0 12px !important;
}

.order-payment-chip-icon {
  flex: 0 0 auto;
  margin-left: -1px !important;
  margin-right: 6px !important;
  overflow: visible;
}

.order-detail-header__label {
  color: rgba(0, 0, 0, 0.87);
  font-size: 11px;
  line-height: 1.2;
  white-space: nowrap;
}

.order-detail-attribution__grid {
  display: grid;
  gap: 12px 28px;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  padding: 14px 20px;
}

.order-detail-attribution__field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.order-detail-attribution__label {
  color: rgba(0, 0, 0, 0.6);
  font-size: 12px;
  line-height: 1.2;
}

.order-detail-attribution__field strong {
  color: rgba(0, 0, 0, 0.87);
  font-size: 15px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.order-detail-list {
  background: #f7f8fa;
  padding: 16px 16px 4px;
}

.order-detail-item {
  border-color: rgba(0, 0, 0, 0.1);
  border-radius: 12px !important;
  box-shadow: 0 2px 8px rgba(25, 39, 52, 0.04) !important;
  overflow: hidden;
}

.order-detail-content {
  align-items: flex-start;
  display: flex;
  gap: 14px;
  min-width: 0;
  padding: 16px;
  width: 100%;
}

.order-detail-image-wrap {
  flex: 0 0 112px;
  min-width: 112px;
}

.order-detail-image {
  border-radius: 10px;
  display: block;
  height: 84px !important;
  max-width: 112px !important;
  width: 112px;
}

.order-detail-body {
  flex: 1 1 auto;
  min-width: 0;
}

.order-detail-product-row {
  align-items: center;
  display: flex;
  gap: 12px;
  justify-content: space-between;
  min-width: 0;
}

.order-detail-product {
  min-width: 0;
}

.order-detail-product,
.order-detail-customizations {
  min-width: 0;
}

.order-detail-product-name,
.order-detail-product-price {
  color: rgba(0, 0, 0, 0.8);
  font-weight: bold;
}

.order-detail-product-name {
  display: -webkit-box;
  font-size: 17px;
  line-height: 1.25;
  max-width: 100%;
  overflow: hidden;
  overflow-wrap: break-word;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

.order-detail-product-price {
  color: #1976d2;
  font-size: 16px;
  margin-top: 4px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.order-detail-customizations {
  background: #f7f9fc;
  border: 1px solid rgba(25, 118, 210, 0.1);
  border-radius: 10px;
  margin-top: 12px;
  min-width: 0;
  padding: 10px;
}

.order-detail-customizations__title {
  align-items: center;
  color: rgba(0, 0, 0, 0.68);
  display: flex;
  font-size: 12px;
  font-weight: 700;
  gap: 6px;
  letter-spacing: 0.02em;
  margin-bottom: 8px;
}

.order-detail-customizations ::v-deep .customization-summary {
  display: grid;
  gap: 8px;
  grid-template-columns: repeat(4, minmax(0, 1fr));
}

.order-detail-customizations
  ::v-deep
  .customization-summary__group {
  background: #fff;
  border: 1px solid rgba(0, 0, 0, 0.07);
  border-radius: 8px;
  margin-bottom: 0 !important;
  min-width: 0;
  padding: 9px 10px 2px;
}

.order-detail-customizations
  ::v-deep
  .customization-summary__group
  > .d-flex:first-child {
  color: rgba(0, 0, 0, 0.8);
  font-size: 13px;
  line-height: 1.2;
  margin-bottom: 6px !important;
}

.order-detail-customizations ::v-deep .v-chip {
  background: #fff !important;
  border-color: rgba(25, 118, 210, 0.24) !important;
  font-size: 11px;
  height: 25px;
  margin-bottom: 7px !important;
}

.order-detail-qty {
  align-items: center;
  border-radius: 999px;
  box-shadow: 0 2px 6px rgba(25, 118, 210, 0.2);
  display: flex;
  flex: 0 0 auto;
  height: 34px;
  justify-content: center;
  min-width: 34px;
  padding: 0;
  width: 34px;
}

.order-detail-qty strong {
  font-size: 17px;
  line-height: 1;
}

.order-detail-image ::v-deep .v-image__image {
  background-position: center;
  background-size: cover;
}

.order-detail-actions-card {
  background: #eef1f5 !important;
  border-radius: 12px !important;
}

.order-detail-action-bar {
  display: grid;
  gap: 12px;
  grid-template-columns: repeat(auto-fit, minmax(150px, 220px));
  justify-content: end;
  padding: 12px !important;
}

.order-detail-action {
  align-items: center;
  border-radius: 10px !important;
  display: flex !important;
  flex-direction: column;
  gap: 4px;
  height: auto !important;
  justify-content: center;
  margin: 0 !important;
  min-height: 60px !important;
  padding: 8px 10px !important;
  text-align: center;
  white-space: normal !important;
  width: 100%;
}

.order-detail-action ::v-deep .v-btn__content {
  align-items: center;
  flex-direction: column;
  gap: 4px;
  white-space: normal;
}

.order-detail-action__icon {
  font-size: 22px !important;
  height: 22px;
  margin: 0 !important;
  width: 22px;
}

.order-detail-action__label {
  display: block;
  line-height: 1.2;
  overflow-wrap: anywhere;
}

.order-detail-action--primary {
  font-size: 16px !important;
  font-weight: 700;
  min-height: 64px !important;
}

.order-payment-total {
  align-items: center;
  display: flex;
  justify-content: space-between;
}

.order-payment-total strong {
  color: #1976d2;
  font-size: 22px;
}

.order-payment-grid,
.order-receipt-grid {
  display: grid;
  gap: 12px;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.order-payment-tile,
.order-receipt-tile {
  align-items: center;
  display: flex;
  flex-direction: column;
  justify-content: center;
  min-height: 104px;
}

.order-payment-tile .v-icon,
.order-receipt-tile .v-icon {
  font-size: 26px;
}

@media (max-width: 960px) {
  .order-detail-header__identity {
    grid-template-columns: repeat(2, minmax(120px, auto));
  }

  .order-detail-content {
    gap: 12px;
  }

  .order-detail-image-wrap {
    flex-basis: 96px;
    min-width: 96px;
  }

  .order-detail-image {
    height: 72px !important;
    max-width: 96px !important;
    width: 96px;
  }

  .order-detail-customizations ::v-deep .customization-summary {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 600px) {
  .order-detail-header {
    align-items: stretch;
    flex-direction: column;
    gap: 12px;
    padding: 14px 16px 22px;
  }

  .order-detail-header__identity {
    gap: 12px;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .order-detail-attribution__grid {
    grid-template-columns: 1fr;
  }

  .order-detail-list {
    padding: 8px;
  }

  .order-receipt-grid {
    grid-template-columns: 1fr;
  }

  .order-detail-action-bar {
    gap: 10px;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    justify-content: stretch;
    padding: 10px !important;
  }

  .order-detail-action {
    font-size: 13px;
    min-height: 60px !important;
  }

  .order-detail-action--primary {
    min-height: 64px !important;
  }

  .order-detail-item {
    position: relative;
  }

  .order-detail-content {
    display: grid;
    gap: 10px 12px;
    grid-template-columns: 80px minmax(0, 1fr);
    padding: 10px;
  }

  .order-detail-image-wrap {
    flex: none;
    grid-column: 1;
    min-width: 0;
  }

  .order-detail-image {
    height: 60px !important;
    max-width: 80px !important;
    width: 80px;
  }

  .order-detail-body {
    display: contents;
  }

  .order-detail-product-row {
    grid-column: 2;
  }

  .order-detail-qty {
    height: 28px;
    min-width: 28px;
    padding: 0;
    width: 28px;
  }

  .order-detail-product-name {
    font-size: 16px;
  }

  .order-detail-product-price {
    font-size: 15px;
  }

  .order-detail-customizations {
    grid-column: 1 / -1;
    margin-top: 0;
  }

  .order-detail-customizations ::v-deep .customization-summary {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 380px) {
  .order-detail-content {
    grid-template-columns: 68px minmax(0, 1fr);
  }

  .order-detail-image {
    height: 52px !important;
    max-width: 68px !important;
    width: 68px;
  }
}
</style>
