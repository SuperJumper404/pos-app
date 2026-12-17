const { isTerminalMethod, terminalProvider } = require('@/helpers/stripeTerminal')

export default {
  data: () => ({ checkoutTerminalIdentity: null, checkoutDeliveryReader: null }),
  computed: {
    checkoutActiveTerminalProvider() {
      return terminalProvider(this.$store.get('shop/active_payment_provider'))
    },
    checkoutUsesDeliveryReader() {
      return Boolean(this.isDeliveryOrder && this.checkoutActiveTerminalProvider === 'mollie')
    },
    checkoutTerminalProvider() {
      return this.checkoutUsesDeliveryReader ? 'stripe' : this.checkoutActiveTerminalProvider
    },
    checkoutCashierIdentity() {
      const user = this.$store.get('users/user')
      return this.$store.get('authenticated') && user && user.id && user.shopid &&
        [0, 1, 4, 5].includes(Number(user.access)) && user.session_subject !== 'service_point'
        ? `${user.shopid}:${user.id}` : null
    },
    checkoutReaderScope() {
      const identity = this.checkoutCashierIdentity
      return identity ? `${identity}:${this.checkoutTerminalProvider}:${this.checkoutUsesDeliveryReader}` : null
    },
    checkoutTerminalReader() {
      const user = this.$store.get('users/user')
      const reader = this.checkoutUsesDeliveryReader
        ? this.checkoutDeliveryReader
        : this.$store.get('stripeTerminal/currentReader')
      return this.checkoutReaderScope && this.checkoutTerminalIdentity === this.checkoutReaderScope &&
        reader && terminalProvider(reader) === this.checkoutTerminalProvider &&
        reader.isActive && reader.assignedUserId === Number(user.id) ? reader : null
    },
  },
  watch: {
    checkoutReaderScope() { this.refreshCheckoutTerminal() },
  },
  mounted() { this.refreshCheckoutTerminal() },
  methods: {
    async refreshCheckoutTerminal() {
      const scope = this.checkoutReaderScope
      const usesDeliveryReader = this.checkoutUsesDeliveryReader
      this.checkoutTerminalIdentity = null
      this.checkoutDeliveryReader = null
      if (!scope) return
      try {
        const reader = await this.$store.dispatch('stripeTerminal/getCurrentReader', usesDeliveryReader ? 'stripe' : undefined)
        if (scope === this.checkoutReaderScope && reader !== false) {
          this.checkoutDeliveryReader = usesDeliveryReader ? reader : null
          this.checkoutTerminalIdentity = scope
        }
      } catch (error) { /* Payment choices remain available when the TPE cannot be loaded. */ }
    },
    isCheckoutTerminalMethod: isTerminalMethod,
    terminalCheckoutLocation(orderId, wantsReceipt, discount = {}) {
      if (!Number.isSafeInteger(Number(orderId)) || Number(orderId) <= 0) throw new TypeError('Commande introuvable.')
      return {
        path: `/cashregister/payout/${Number(orderId)}`,
        query: {
          modals: 'true', orders: [Number(orderId)], terminal: '1', collectOnly: '1',
          ...(wantsReceipt != null && { receipt: wantsReceipt ? '1' : '0' }), returnTo: this.$route.path,
          ...(discount.type ? { discountType: discount.type, discountValue: String(discount.value || 0) } : {}),
        },
      }
    },
  },
}
