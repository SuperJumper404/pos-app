<template>
  <section v-if="hasPhoneAccess || checkingCard || phoneToVerify || canOfferCard || (completedLookup && loyalty.error)" class="pa-3 mb-3" aria-label="Fidélité de cette commande">
    <div class="d-flex align-center"><v-icon left color="primary">mdi-card-account-details-outline</v-icon><h2 class="subtitle-1 font-weight-bold">Votre fidélité</h2></div>
    <v-alert v-if="loyalty.error" type="warning" dense text>{{ loyalty.error }}</v-alert>
    <template v-if="!hasPhoneAccess">
      <p v-if="checkingCard" class="mt-2 mb-0" role="status">Recherche de votre carte…</p>
      <LoyaltyPhoneVerification
        v-else-if="phoneToVerify"
        :key="phoneToVerify"
        :shop-id="shopId"
        :phone="phoneToVerify"
        :disabled="disabled || submitting"
        @verified="resumePhoneAccess"
      />
      <template v-else-if="canOfferCard">
        <p class="mt-2 mb-1">Obtenez votre carte avec le numéro de la commande.</p>
        <v-checkbox v-model="marketingConsent" label="Recevoir les offres du restaurant dans Wallet (facultatif)" :disabled="disabled || submitting || loyalty.busy" />
        <v-btn type="button" color="primary" class="text-none" :loading="submitting" :disabled="disabled || loyalty.busy || Boolean(restoreRequest)" @click="enrollCheckoutPhone">Obtenir ma carte</v-btn>
      </template>
      <v-btn v-else-if="restorePhone && loyalty.error" type="button" text color="primary" class="text-none" :disabled="disabled || loyalty.busy" @click="restoreExistingCard">Réessayer</v-btn>
    </template>
    <template v-else>
      <v-alert v-if="joined" type="success" text dense>Votre carte est créée. Vous pouvez maintenant l’ajouter à Apple Wallet.</v-alert>
      <p class="mt-2 mb-1"><strong>{{ loyalty.member.available }} points disponibles</strong></p>
      <p class="mb-2 text--secondary">Vos points seront attribués après confirmation du paiement.</p>
      <LoyaltyRewardPicker
        ref="rewardPicker"
        :member="loyalty.member"
        :quote-context="quoteContext"
        :disabled="disabled || loyalty.busy || !quoteContext.customerSession"
        @change="$emit('reward', $event)"
      />
      <v-btn v-if="joined" outlined class="text-none mt-2" :to="{ path: '/compte/fidelite', query: { shopId }, hash: '#wallet' }">Ajouter ma carte à Apple Wallet</v-btn>
    </template>
  </section>
</template>
<script>
import LoyaltyPhoneVerification from '@/components/loyalty/LoyaltyPhoneVerification.vue'
import LoyaltyRewardPicker from '@/components/loyalty/LoyaltyRewardPicker.vue'
import { completePhone, phoneOwner, matchingFrozenPhoneSession } from '@/helpers/clientPhone'
export default {
  components: { LoyaltyPhoneVerification, LoyaltyRewardPicker },
  props: {
    shopId: { type: Number, required: true },
    disabled: { type: Boolean, default: false },
    phone: { type: String, default: '' },
    phoneResult: { type: Object, default: null },
    quoteContext: { type: Object, required: true },
  },
  data: () => ({ joined: false, marketingConsent: false, submitting: false, checkingCard: false, phoneWithoutCard: '',
    verifyingExistingCard: false, restoreRequest: null, initialization: 0, enrollmentSequence: 0 }),
  computed: {
    loyalty() { return this.$store.state.loyalty },
    completeCheckoutPhone() { return completePhone(this.phone) },
    completedLookup() {
      return this.completeCheckoutPhone && this.phoneResult?.status === 'resolved' &&
        completePhone(this.phoneResult.phone) === this.completeCheckoutPhone
    },
    hasCardCandidate() { return Boolean(this.phoneResult?.loyalty || this.phoneResult?.pointsRequireVerification) },
    restorePhone() {
      return !this.disabled && !this.hasPhoneAccess && this.loyalty.canEnroll && this.completedLookup && this.hasCardCandidate &&
        this.phoneWithoutCard !== this.completeCheckoutPhone
        ? this.completeCheckoutPhone : ''
    },
    canOfferCard() {
      return this.loyalty.canEnroll && this.loyalty.program?.enabled && this.completedLookup &&
        (!this.hasCardCandidate || this.phoneWithoutCard === this.completeCheckoutPhone)
    },
    phoneToVerify() {
      const phone = this.loyalty.phoneToVerify
      return phone && phone === this.completeCheckoutPhone ? phone : ''
    },
    hasPhoneAccess() { return this.loyalty.phoneSession && this.loyalty.phoneSession.shopId === this.shopId && this.loyalty.member },
    phoneIdentity() { return this.loyalty.phoneSession ? `${this.loyalty.phoneSession.shopId}:${this.loyalty.phoneSession.memberId}` : '' },
  },
  watch: {
    shopId() { this.initialize() },
    phoneIdentity() { this.removeReward() },
    restorePhone(phone) { if (phone) this.restoreExistingCard() },
    phone: { sync: true, handler() { this.resetPhoneState() } },
  },
  mounted() { this.initialize() },
  beforeDestroy() { this.initialization++; this.enrollmentSequence++; this.$store.dispatch('loyalty/reset') },
  methods: {
    resetPhoneState() {
      this.enrollmentSequence++
      this.submitting = false
      this.checkingCard = false
      this.phoneWithoutCard = ''
      this.verifyingExistingCard = false
      this.joined = false
      this.marketingConsent = false
      this.removeReward()
    },
    async restoreExistingCard() {
      if (!this.restorePhone || this.checkingCard || this.submitting) return
      const { shopId, restorePhone: phone } = this
      const sequence = ++this.enrollmentSequence
      this.verifyingExistingCard = true
      this.checkingCard = true
      let request
      try {
        // A late response can still set a session cookie even if Vuex has discarded it.
        if (this.restoreRequest) await this.restoreRequest
        if (this.enrollmentSequence !== sequence || this.restorePhone !== phone || this.shopId !== shopId) return
        request = this.$store.dispatch('loyalty/restoreCheckoutPhone', { shopId, phone })
        this.restoreRequest = request
        const result = await request
        if (result && !result.member && this.enrollmentSequence === sequence) this.phoneWithoutCard = phone
      } finally {
        if (this.restoreRequest === request) this.restoreRequest = null
        if (this.enrollmentSequence === sequence) this.checkingCard = false
      }
    },
    resumePhoneAccess() {
      return this.verifyingExistingCard ? this.restoreExistingCard() : this.enrollCheckoutPhone()
    },
    async enrollCheckoutPhone() {
      if (this.disabled || this.submitting || this.loyalty.busy || this.restoreRequest || !completePhone(this.phone)) return
      const sequence = ++this.enrollmentSequence
      const phone = this.phone
      this.verifyingExistingCard = false
      this.submitting = true
      try {
        const member = await this.$store.dispatch('loyalty/enrollPhone', { shopId: this.shopId, phone: phone.trim(), countryCode: 'FR', marketingConsent: this.marketingConsent })
        if (member && !this._isDestroyed && sequence === this.enrollmentSequence && phone === this.phone) this.joined = true
      } finally { if (!this._isDestroyed && sequence === this.enrollmentSequence) this.submitting = false }
    },
    async initialize() {
      const initialization = ++this.initialization
      const shopId = this.shopId
      const owner = phoneOwner(this.$store.state)
      const currentProof = { session: this.loyalty.phoneSession, member: this.loyalty.member, program: this.loyalty.program, canEnroll: this.loyalty.canEnroll }
      const keepProof = matchingFrozenPhoneSession(this.$store.state, { phone: this.phone, shopId, ...currentProof })
      this.resetPhoneState()
      const enrollmentSequence = this.enrollmentSequence
      // Advance the epoch without briefly dropping a matching frozen checkout's proof.
      this.$store.dispatch('loyalty/reset')
      if (keepProof) this.$store.commit('loyalty/PHONE_RESULT', currentProof)
      const epoch = this.loyalty.epoch
      // Read programme metadata without adopting a previous phone's cookie proof.
      const user = this.$store.state.users?.user || {}
      try {
        const result = await this.$customerApi.request({ path: '/customer/loyalty/phone', shopId, tableSessionToken: user.token })
        if (this._isDestroyed || initialization !== this.initialization || shopId !== this.shopId || owner !== phoneOwner(this.$store.state)) return
        const proofCurrent = enrollmentSequence === this.enrollmentSequence && epoch === this.loyalty.epoch
        if (proofCurrent && matchingFrozenPhoneSession(this.$store.state, { phone: this.phone, shopId, session: result.session, member: result.member })) this.$store.commit('loyalty/PHONE_RESULT', result)
        else if (!keepProof || !proofCurrent) this.$store.commit('loyalty/MEMBER', { member: this.loyalty.member, program: this.loyalty.program || result.program, canEnroll: result.canEnroll })
        this.$store.commit('loyalty/PHONE_SHOP_ID', shopId)
      } catch (_) { /* Checkout remains available without programme metadata. */ }
    },
    removeReward() {
      this.$refs.rewardPicker?.clear()
    },
  },
}
</script>
