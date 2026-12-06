<template>
  <section class="pa-3 mb-3" aria-label="Fidélité de cette commande">
    <div class="d-flex align-center"><v-icon left color="primary">mdi-card-account-details-outline</v-icon><h2 class="subtitle-1 font-weight-bold">Votre fidélité</h2></div>
    <v-alert v-if="loyalty.error" type="warning" dense text>{{ loyalty.error }}</v-alert>
    <template v-if="!hasPhoneAccess">
      <p class="mt-2 mb-2">Retrouvez vos points sans quitter votre panier.</p>
      <v-btn v-if="!identifying && !guest" text color="primary" class="text-none" @click="identify">Utiliser ma fidélité</v-btn>
      <v-btn v-if="!guest" text class="text-none" @click="guest = true; identifying = false">Continuer sans compte</v-btn>
      <p v-if="guest" class="mb-0 text--secondary">Commande en invité. <v-btn text small class="text-none" @click="identify">Utiliser ma fidélité</v-btn></p>
      <LoyaltyPhoneAccess v-if="phone == null && identifying && loyalty.program && loyalty.canEnroll" :shop-id="shopId" :enrollment-enabled="loyalty.program.enabled" :disabled="disabled" @joined="onJoined" />
      <template v-else-if="phone != null && identifying && loyalty.program && loyalty.canEnroll">
        <p class="mt-2 mb-2">Utilisez le numéro de téléphone renseigné dans votre commande pour {{ loyalty.program.enabled ? 'rejoindre la fidélité ou retrouver votre carte' : 'retrouver votre carte' }}.</p>
        <v-checkbox v-if="loyalty.program.enabled" v-model="marketingConsent" label="Recevoir les offres du restaurant dans Wallet (facultatif)" :disabled="disabled || submitting || loyalty.busy" />
        <LoyaltyPhoneVerification v-if="phoneToVerify" :key="phoneToVerify" :shop-id="shopId" :phone="phoneToVerify" :disabled="disabled" @verified="enrollCheckoutPhone" />
        <v-btn v-else color="primary" class="text-none" :loading="submitting" :disabled="disabled || loyalty.busy || !completeCheckoutPhone" @click="enrollCheckoutPhone">{{ loyalty.program.enabled ? 'Rejoindre ou retrouver ma carte' : 'Retrouver ma carte' }}</v-btn>
      </template>
      <p v-else-if="identifying && !loyalty.busy" class="mt-2 text--secondary">{{ loyalty.program && !loyalty.program.enabled ? 'Le restaurant n’a pas activé son programme de fidélité.' : 'Scannez le QR de votre table pour rejoindre la fidélité.' }}</p>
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
      <v-btn text class="text-none" color="primary" :to="{ path: '/compte/fidelite', query: { shopId } }">Voir mes récompenses</v-btn>
      <v-btn v-if="joined" outlined class="text-none mt-2" :to="{ path: '/compte/fidelite', query: { shopId }, hash: '#wallet' }">Ajouter ma carte à Apple Wallet</v-btn>
    </template>
  </section>
</template>
<script>
import LoyaltyPhoneAccess from '@/components/loyalty/LoyaltyPhoneAccess.vue'
import LoyaltyPhoneVerification from '@/components/loyalty/LoyaltyPhoneVerification.vue'
import LoyaltyRewardPicker from '@/components/loyalty/LoyaltyRewardPicker.vue'
import { completePhone, phoneOwner, matchingFrozenPhoneSession } from '@/helpers/clientPhone'
export default {
  components: { LoyaltyPhoneAccess, LoyaltyPhoneVerification, LoyaltyRewardPicker },
  props: {
    shopId: { type: Number, required: true },
    disabled: { type: Boolean, default: false },
    phone: { type: String, default: null },
    quoteContext: { type: Object, required: true },
  },
  data: () => ({ identifying: false, guest: false, joined: false, marketingConsent: false, submitting: false, initialization: 0, enrollmentSequence: 0 }),
  computed: {
    loyalty() { return this.$store.state.loyalty },
    completeCheckoutPhone() { return completePhone(this.phone) },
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
    phone: { sync: true, handler() { this.enrollmentSequence++; this.submitting = false; this.joined = false; this.marketingConsent = false; this.removeReward() } },
  },
  mounted() { this.initialize() },
  beforeDestroy() { this.initialization++; this.enrollmentSequence++; this.$store.dispatch('loyalty/reset') },
  methods: {
    onJoined() { this.joined = true; this.identifying = false },
    async enrollCheckoutPhone() {
      if (this.disabled || this.submitting || this.loyalty.busy || !completePhone(this.phone)) return
      const sequence = ++this.enrollmentSequence
      const phone = this.phone
      this.submitting = true
      try {
        const member = await this.$store.dispatch('loyalty/enrollPhone', { shopId: this.shopId, phone: phone.trim(), countryCode: 'FR', marketingConsent: this.marketingConsent })
        if (member && !this._isDestroyed && sequence === this.enrollmentSequence && phone === this.phone) this.onJoined()
      } finally { if (!this._isDestroyed && sequence === this.enrollmentSequence) this.submitting = false }
    },
    async initialize() {
      const initialization = ++this.initialization
      const shopId = this.shopId
      const owner = phoneOwner(this.$store.state)
      const enrollmentSequence = this.enrollmentSequence
      const currentProof = { session: this.loyalty.phoneSession, member: this.loyalty.member, program: this.loyalty.program, canEnroll: this.loyalty.canEnroll }
      const keepProof = this.phone != null && matchingFrozenPhoneSession(this.$store.state, { phone: this.phone, shopId, ...currentProof })
      this.identifying = false
      this.guest = false
      // Advance the epoch without briefly dropping a matching frozen checkout's proof.
      this.$store.dispatch('loyalty/reset')
      if (keepProof) this.$store.commit('loyalty/PHONE_RESULT', currentProof)
      const epoch = this.loyalty.epoch
      if (this.phone != null) {
        // Read programme metadata without adopting a previous phone's cookie proof.
        const user = this.$store.state.users && this.$store.state.users.user || {}
        try {
          const result = await this.$customerApi.request({ path: '/customer/loyalty/phone', shopId, tableSessionToken: user.token })
          if (this._isDestroyed || initialization !== this.initialization || shopId !== this.shopId || owner !== phoneOwner(this.$store.state)) return
          const proofCurrent = enrollmentSequence === this.enrollmentSequence && epoch === this.loyalty.epoch
          if (proofCurrent && matchingFrozenPhoneSession(this.$store.state, { phone: this.phone, shopId, session: result.session, member: result.member })) this.$store.commit('loyalty/PHONE_RESULT', result)
          // Phone edits invalidate proof, while same-table programme metadata stays usable.
          // Keep a member accepted by a newer explicit enrollment while this read was pending.
          else if (!keepProof || !proofCurrent) this.$store.commit('loyalty/MEMBER', { member: this.loyalty.member, program: this.loyalty.program || result.program, canEnroll: result.canEnroll })
          this.$store.commit('loyalty/PHONE_SHOP_ID', shopId)
        } catch (_) { /* Checkout remains available without programme metadata. */ }
        return
      }
      await this.$store.dispatch('loyalty/loadPhoneMember', { shopId: this.shopId })
    },
    identify() { this.guest = false; this.identifying = true },
    removeReward() {
      this.$refs.rewardPicker?.clear()
    },
  },
}
</script>
