<template>
  <div v-if="phone || address || email || points !== null" class="order-customer-contact">
    <div v-if="phone" class="order-customer-contact__line">
      <v-icon small aria-hidden="true">mdi-phone-outline</v-icon>
      <a v-if="dialNumber" :href="`tel:${dialNumber}`" :aria-label="`Appeler le ${phone}`">{{ phone }}</a>
      <span v-else>{{ phone }}</span>
    </div>
    <section v-if="address" aria-label="Livraison" class="order-customer-contact__delivery">
      <div class="order-customer-contact__line">
        <v-icon small aria-hidden="true">mdi-map-marker-outline</v-icon>
        <address>
          <div>{{ addressLine || 'Adresse indisponible' }}</div>
          <div v-if="addressDetails" class="order-customer-contact__muted">{{ addressDetails }}</div>
          <img v-if="address.provider === 'google_places' && address.street" src="/google-maps-attribution.png" alt="Google Maps" height="18">
        </address>
      </div>
      <div v-if="address.instructions" class="order-customer-contact__line">
        <v-icon small aria-hidden="true">mdi-note-text-outline</v-icon>
        <div><span class="order-customer-contact__muted">Consignes de livraison</span><div class="order-customer-contact__instructions">{{ address.instructions }}</div></div>
      </div>
    </section>
    <div v-if="email" class="order-customer-contact__line">
      <v-icon small aria-hidden="true">mdi-email-outline</v-icon>
      <span>{{ email }}</span>
    </div>
    <span v-if="points !== null" class="order-customer-contact__points">
      <v-icon small aria-hidden="true">mdi-star-outline</v-icon>
      {{ points }} point{{ points > 1 ? 's' : '' }} fidélité
    </span>
  </div>
</template>

<script>
const { completePhone } = require('@/helpers/clientPhone')
const { deliveryAddressLabel } = require('@/helpers/deliveryPresentation')

export default {
  props: {
    order: { type: Object, default: null },
    showEmail: { type: Boolean, default: false },
  },
  computed: {
    staffShopId() {
      const { authenticated, users } = this.$store.state
      const user = users?.user
      const shopId = Number(user?.shopid)
      if (authenticated === false || user?.session_subject !== 'staff' || user.access == null ||
        ![0, 1, 4, 5].includes(Number(user.access)) || !Number.isInteger(shopId) || shopId < 1 ||
        shopId !== Number(this.order?.shopid)) return null
      return shopId
    },
    profile() {
      const profile = this.order?.clientProfile
      return this.staffShopId && Number(profile?.customer?.shopId) === this.staffShopId ? profile : null
    },
    phone() {
      if (!this.staffShopId) return ''
      return String(this.order.phone ?? '').trim() || String(this.profile?.customer.phone ?? '').trim()
    },
    dialNumber() { return completePhone(this.phone) },
    address() {
      return this.staffShopId && (this.order.delivery_id != null || this.order.fulfillment_type === 'delivery')
        ? this.order.deliveryAddress : null
    },
    addressLine() { return deliveryAddressLabel(this.address || undefined) },
    addressDetails() {
      const { complement, apartment, building, floor, intercom } = this.address || {}
      return [complement, apartment && `Appartement ${apartment}`, building && `Bâtiment ${building}`, floor && `Étage ${floor}`, intercom && `Interphone ${intercom}`].filter(Boolean).join(' · ')
    },
    email() { return this.showEmail ? this.profile?.customer.email : '' },
    points() {
      const available = this.profile?.loyalty?.available
      return Number.isFinite(available) && available >= 0 ? available : null
    },
  },
}
</script>

<style scoped>
.order-customer-contact {
  display: grid;
  justify-items: start;
  gap: 8px;
  min-width: 0;
  font-size: 0.875rem;
  overflow-wrap: anywhere;
}
.order-customer-contact__line { display: flex; align-items: flex-start; gap: 8px; min-width: 0; }
.order-customer-contact__line .v-icon { margin-top: 2px; flex: none; color: var(--se-color-text-muted); }
.order-customer-contact a { color: var(--se-color-primary-hover); text-decoration: underline; text-underline-offset: 2px; }
.order-customer-contact__delivery { display: grid; gap: 8px; }
.order-customer-contact address { font-style: normal; }
.order-customer-contact address img { display: block; margin-top: 4px; }
.order-customer-contact__muted { color: var(--se-color-text-muted); }
.order-customer-contact__instructions { white-space: pre-wrap; }
.order-customer-contact__points {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 8px;
  border-radius: 6px;
  color: var(--se-color-success-ink);
  background: var(--se-color-success-soft);
  font-weight: 600;
}
.order-customer-contact__points .v-icon { color: inherit; }
</style>
