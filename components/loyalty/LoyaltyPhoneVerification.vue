<template>
  <div class="loyalty-phone-verification">
    <v-skeleton-loader v-if="loading" type="list-item-two-line" aria-label="Chargement de la vérification" />
    <template v-else>
      <p class="mb-2">Confirmez votre numéro pour accéder à votre carte et à vos points.</p>
      <CustomerCodeLogin phone-only :initial-phone="phone" :disabled="disabled" @authenticated="$emit('verified')" />
    </template>
  </div>
</template>

<script>
import CustomerCodeLogin from '@/components/customer/CustomerCodeLogin.vue'

export default {
  components: { CustomerCodeLogin },
  props: { shopId: { type: Number, required: true }, phone: { type: String, required: true }, disabled: Boolean },
  data: () => ({ loading: true }),
  async mounted() {
    const account = this.$store.state.customer
    if (account.shopId !== this.shopId) await this.$store.dispatch('customer/loadSession', { shopId: this.shopId })
    if (this._isDestroyed) return
    if (!this.$store.state.customer.channelsLoaded) await this.$store.dispatch('customer/loadChannels')
    if (!this._isDestroyed) this.loading = false
  },
}
</script>
