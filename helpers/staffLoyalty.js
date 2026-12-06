const { completePhone } = require('./clientPhone')
const { ACCESS, canAccessModule } = require('./staffRoles')

const canUseStaffLoyalty = user => {
  if (user?.session_subject !== 'staff' || user.access == null) return false
  const access = Number(user.access)
  return access === ACCESS.ADMIN ||
    (access === ACCESS.CASHIER && canAccessModule(access, 'cashregister', user.module_permissions))
}

const staffLoyaltyMixin = {
  data: () => ({
    staffLoyaltyLookupSequence: 0,
    staffLoyaltyLookupPending: null,
    staffLoyaltyLookupResult: null,
    staffLoyaltyError: '',
  }),
  computed: {
    staffLoyaltyProfile() {
      const profile = this.clientPhoneResult
      const phone = completePhone(this.phoneLookupInput)
      return this.staffLoyaltyEnabled && phone && profile?.status === 'resolved' &&
        !profile.pointsRequireVerification && profile.loyalty?.id && completePhone(profile.phone) === phone ? profile : null
    },
    staffLoyaltyLookupKey() {
      const profile = this.staffLoyaltyProfile
      return profile ? JSON.stringify([this.phoneLookupScope, completePhone(profile.phone), profile.loyalty.id]) : null
    },
    staffLoyaltyMember() {
      const result = this.staffLoyaltyLookupResult
      return result && result.key === this.staffLoyaltyLookupKey ? result.member : null
    },
  },
  watch: {
    staffLoyaltyLookupKey: { sync: true, handler() { this.refreshStaffLoyaltyMember() } },
  },
  methods: {
    async refreshStaffLoyaltyMember() {
      const key = this.staffLoyaltyLookupKey
      const sequence = ++this.staffLoyaltyLookupSequence
      this.staffLoyaltyLookupResult = null
      this.staffLoyaltyError = ''
      if (!key) return

      const current = () => !this._isDestroyed && !this._isBeingDestroyed &&
        this.staffLoyaltyLookupSequence === sequence && this.staffLoyaltyLookupKey === key
      // The loyalty store allows one staff request at a time.
      if (this.staffLoyaltyLookupPending) await this.staffLoyaltyLookupPending
      if (!current()) return

      const { phone, loyalty } = this.staffLoyaltyProfile
      const pending = this.$store.dispatch('loyalty/lookup', {
        kind: 'phone', value: completePhone(phone), countryCode: 'FR',
      }).catch(() => null)
      this.staffLoyaltyLookupPending = pending
      const member = await pending
      if (this.staffLoyaltyLookupPending === pending) this.staffLoyaltyLookupPending = null
      if (!current()) return
      if (member?.id === loyalty.id) this.staffLoyaltyLookupResult = { key, member }
      else this.staffLoyaltyError = 'Carte de fidélité indisponible.'
    },
  },
}

module.exports = { canUseStaffLoyalty, staffLoyaltyMixin }
