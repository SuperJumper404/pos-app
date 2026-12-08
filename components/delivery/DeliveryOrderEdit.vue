<template>
  <v-dialog :value="true" :persistent="editLocked" scrollable aria-labelledby="delivery-order-edit-title" max-width="640" @input="!$event && close()">
    <v-card class="se-modal">
      <v-card-title id="delivery-order-edit-title" class="se-modal-title">Modifier l’adresse de livraison</v-card-title>
      <v-card-text>
        <v-progress-linear v-if="deliveryEditBusy && !deliveryEdit" indeterminate aria-label="Chargement de la commande" />
        <v-alert v-if="deliveryEditError" type="error" text>{{ deliveryEditError }}</v-alert>
        <template v-if="deliveryEdit">
          <p v-if="currentAddress"><strong>Adresse actuelle</strong><br>{{ currentAddress }}</p>
          <p v-if="hasAccessDetails" class="text-body-2">Si la destination change, les consignes de l’ancienne adresse seront retirées.</p>
          <DeliveryCheckout
            value="delivery"
            :shop-id="Number(delivery.shopId)"
            hide-mode
            address-only
            :edit-delivery-id="delivery.id"
            :cart="deliveryEditCart"
            :discount="deliveryEditDiscount"
            :disabled="editLocked"
            :locked="Boolean(deliveryEditAttempt)"
            @address="acceptDeliveryEditAddress"
            @quote="deliveryEditQuote = $event; deliveryEditReady = false"
            @ready="deliveryEditConfirmed"
          />
        </template>
      </v-card-text>
      <v-card-actions class="se-modal-actions">
        <v-btn text class="se-modal-action se-modal-action--secondary text-none" :disabled="editLocked" @click="close">Annuler</v-btn>
        <v-spacer />
        <v-btn color="primary" class="se-modal-action se-modal-action--primary text-none" :loading="deliveryEditBusy" :disabled="!deliveryEditAttempt && !deliveryEditReady" @click="confirmDeliveryEdit">
          <v-icon left>mdi-check</v-icon>{{ deliveryEditAttempt ? 'Reprendre' : 'Enregistrer' }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script>
import DeliveryCheckout from '@/components/delivery/DeliveryCheckout.vue'
import { buildCheckoutItems } from '@/helpers/customizations'
import { getEditableOrderChoiceIds } from '@/helpers/orderEdit'
const { canEditDeliveryOrder, deliveryAddressLabel } = require('@/helpers/deliveryPresentation')

export default {
  components: { DeliveryCheckout },
  props: { delivery: { type: Object, required: true } },
  data: () => ({
    deliveryEditBusy: false,
    deliveryEdit: null,
    deliveryEditQuote: null,
    deliveryEditResolution: null,
    deliveryEditReady: false,
    deliveryEditBasis: '',
    deliveryEditAttempt: null,
    deliveryEditError: '',
  }),
  computed: {
    canEditDelivery() { return canEditDeliveryOrder(this.$store.state.users.user, this.delivery) },
    currentAddress() { return deliveryAddressLabel(this.delivery.addressSnapshot || undefined) },
    hasAccessDetails() {
      const address = this.delivery.addressSnapshot
      return address && ['complement', 'building', 'floor', 'intercom', 'instructions'].some(key => address[key])
    },
    editLocked() { return this.deliveryEditBusy || Boolean(this.deliveryEditAttempt) },
    deliveryEditCart() {
      return buildCheckoutItems((this.deliveryEdit?.items || []).map(item => ({
        product_id: item.product_id,
        quantity: item.quantity,
        selectedChoiceIds: getEditableOrderChoiceIds(item),
        linked_choice_configurations: item.linked_choice_configurations,
      })))
    },
    deliveryEditDiscount() {
      const order = this.deliveryEdit?.order
      return { type: order?.discount_type || 'none', value: Number(order?.discount_value || 0) }
    },
  },
  mounted() { this.openDeliveryEdit() },
  methods: {
    close() { if (!this.editLocked) this.$emit('close') },
    acceptDeliveryEditAddress(resolution) {
      this.deliveryEditReady = false
      if (resolution && (resolution.complement || resolution.instructions)) {
        this.deliveryEditResolution = null
        this.deliveryEditError = 'Les compléments et consignes de cette livraison sont conservés.'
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
      const orderId = this.delivery.activeOrderId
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
        if (this._isDestroyed || !this.canEditDelivery) return
        this.deliveryEdit = response.data.data
      } catch (_) {
        this.deliveryEditError = 'Impossible de charger la commande à modifier. Fermez le formulaire et réessayez.'
      } finally { this.deliveryEditBusy = false }
    },
    async confirmDeliveryEdit() {
      if (this.deliveryEditBusy || !this.deliveryEdit) return
      if (!this.deliveryEditAttempt) {
        if (!this.canEditDelivery || !this.deliveryEditReady || !this.deliveryEditQuote || !this.deliveryEditResolution ||
          !(Date.parse(this.deliveryEditQuote.expiresAt) > Date.now()) || this.deliveryEditBasis !== JSON.stringify({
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
          delivery_edit_scope: 'address',
        }
      }
      this.deliveryEditBusy = true
      let saved = false
      try {
        await this.$axios.patch(`/baseurl/api/v1/orders/${this.deliveryEdit.order.id}/items`, this.deliveryEditAttempt, {
          headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
        })
        this.deliveryEditAttempt = null
        saved = true
      } catch (error) {
        if (error.response && error.response.status >= 400 && error.response.status < 500) {
          this.deliveryEditAttempt = null
          this.deliveryEditReady = false
          this.deliveryEditError = error.response.data?.data?.code === 'DELIVERY_EDIT_CONTENT_CHANGED'
            ? error.response.data.message || 'Rechargez le détail de la livraison. Les articles se modifient dans Commandes.'
            : 'La commande ou les frais ont changé. Rouvrez le détail puis confirmez un nouveau devis.'
        } else {
          this.deliveryEditError = 'Réponse indisponible. Reprenez la même tentative pour vérifier la modification.'
        }
      } finally { this.deliveryEditBusy = false }
      if (saved && !this._isDestroyed) this.$emit('saved')
    },
  },
}
</script>
