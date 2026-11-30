<template>
  <v-chip dark :color="display.color" class="order-payment-status">
    {{ display.text }}
  </v-chip>
</template>

<script>
const { getPaymentStatusDisplay } = require('@/helpers/paymentStatus')

export default {
  props: {
    order: { type: Object, default: null },
    delivery: { type: Object, default: null },
  },
  computed: {
    display() {
      if (!this.delivery) return getPaymentStatusDisplay(this.order || {})
      const { paymentStatus, paymentMethod, paymentProvider } = this.delivery
      return getPaymentStatusDisplay({
        payment_status: paymentStatus === 'pending' ? 'requires_payment' : paymentStatus,
        payment: paymentMethod,
        payment_provider: paymentProvider,
      })
    },
  },
}
</script>

<style scoped>
.v-chip.order-payment-status { border-radius: var(--se-radius-lg) !important; }
</style>
