<template>
  <section :class="phoneOnly ? 'checkout-phone-verification' : 'customer-login'"
           :aria-label="phoneOnly ? 'Vérification du numéro de téléphone' : null"
           :aria-labelledby="phoneOnly ? null : `${mode}-heading`">
    <h2 v-if="!phoneOnly" :id="`${mode}-heading`">{{ mode === 'link' ? 'Ajouter un contact' : 'Connexion a mon compte' }}</h2>
    <v-skeleton-loader v-if="!account.channelsLoaded && account.busy" type="list-item-two-line" />
    <template v-else>
      <p v-if="phoneOnly && !availableChannels.length" class="text-body-2 mb-3" role="status">
        La vérification du numéro est indisponible. Vous pouvez commander en invité.
      </p>
      <v-alert v-else-if="!availableChannels.length" type="warning" text role="status">
        La connexion par code est indisponible pour le moment.
        <v-btn text :disabled="account.busy" @click="retryChannels">Reessayer</v-btn>
      </v-alert>
      <v-btn-toggle v-if="!phoneOnly || availableChannels.length > 1" :value="channel" mandatory class="customer-channels" :aria-label="mode === 'link' ? 'Contact a ajouter' : 'Recevoir le code par'">
        <v-btn v-for="item in availableChannels" :key="item.value" :value="item.value" :disabled="disabled || submitting || account.busy" @click="chooseChannel(item.value)">
          <v-icon left>{{ item.icon }}</v-icon>{{ item.label }}
        </v-btn>
      </v-btn-toggle>
      <v-alert v-if="displayError" type="error" text role="alert">{{ displayError }}</v-alert>
      <v-alert v-if="channel === 'sms' && account.channels.smsDevelopment" type="info" text>
        Mode développement : aucun SMS envoyé. Utilisez le code de test configuré sur le serveur local.
      </v-alert>
      <component :is="phoneOnly ? 'div' : 'form'" v-if="availableChannels.length" novalidate @submit.prevent="challenge ? verify() : sendCode()">
        <template v-if="!challenge">
          <v-text-field
            v-if="!phoneOnly" ref="destination" v-model="destination" outlined
            :label="channel === 'email' ? 'Adresse e-mail' : channel === 'sms' ? 'Numéro de téléphone' : 'Numero WhatsApp'"
            :type="channel === 'email' ? 'email' : 'tel'"
            :autocomplete="channel === 'email' ? 'email' : 'tel'"
            :placeholder="channel === 'email' ? '' : '+33 6 12 34 56 78'"
            :disabled="submitting || account.busy" :maxlength="channel === 'email' ? 254 : 32"
          />
          <v-btn :type="phoneOnly ? 'button' : 'submit'" :text="phoneOnly" color="primary" :class="{ 'text-none': phoneOnly }" :disabled="disabled || !channel || account.busy" :loading="submitting" @click="phoneOnly && sendCode()">
            <v-icon left :small="phoneOnly">{{ phoneOnly ? 'mdi-shield-check-outline' : 'mdi-send-outline' }}</v-icon>{{ phoneOnly && availableChannels.length === 1 ? `Recevoir un code par ${availableChannels[0].label}` : 'Recevoir un code' }}
          </v-btn>
        </template>
        <template v-else>
          <p class="customer-wrap" role="status">{{ deliveryMessage }}</p>
          <v-text-field
            ref="code" v-model="code" label="Code à 6 chiffres" outlined
            inputmode="numeric" autocomplete="one-time-code" maxlength="6"
            :disabled="disabled || submitting || account.busy || challenge.status === 'failed'" :error-messages="validationError ? [validationError] : []"
            @keydown.enter.stop.prevent="verify"
          />
          <p v-if="expired" role="status">Ce code a expire. Demandez un nouveau code.</p>
          <div class="customer-actions">
            <v-btn :type="phoneOnly ? 'button' : 'submit'" color="primary" :disabled="disabled || expired || account.busy || challenge.status === 'failed'" :loading="submitting" @click="phoneOnly && verify()">
              <v-icon left>mdi-check</v-icon>{{ phoneOnly ? 'Vérifier le numéro' : mode === 'link' ? 'Vérifier le contact' : 'Me connecter' }}
            </v-btn>
            <v-btn text :disabled="disabled || remainingSeconds > 0 || submitting || account.busy" @click="sendCode">
              {{ remainingSeconds > 0 ? `Renvoyer dans ${remainingSeconds} s` : 'Renvoyer le code' }}
            </v-btn>
            <v-btn v-if="!phoneOnly" text :disabled="submitting || account.busy" @click="changeContact">Changer de contact</v-btn>
          </div>
        </template>
      </component>
    </template>
  </section>
</template>

<script>
export default {
  props: {
    mode: { type: String, default: 'login', validator: value => ['login', 'link'].includes(value) },
    initialPhone: { type: String, default: '' },
    phoneOnly: Boolean,
    disabled: Boolean,
  },
  data() {
    return { channel: '', destination: '', code: '', submitting: false, requestedCode: false, validationError: '', now: Date.now(), timer: null }
  },
  computed: {
    account() { return this.$store.state.customer },
    challenge() {
      const challenge = this.account.challenge
      if (!challenge || challenge.purpose !== this.mode) return null
      if (this.phoneOnly && (challenge.channel === 'email' || challenge.destination !== this.initialPhone)) return null
      return challenge
    },
    availableChannels() {
      if (!this.account.channelsLoaded) return []
      return [
        { value: 'sms', label: 'SMS', icon: 'mdi-message-text-outline' },
        { value: 'email', label: 'E-mail', icon: 'mdi-email-outline' },
        { value: 'whatsapp', label: 'WhatsApp', icon: 'mdi-whatsapp' },
      ].filter(item => (!this.phoneOnly || item.value !== 'email') && this.account.channels[item.value])
    },
    remainingSeconds() {
      return this.challenge ? Math.max(0, Math.ceil((Date.parse(this.challenge.resendAfter) - this.now) / 1000)) : 0
    },
    expired() { return this.challenge && Date.parse(this.challenge.expiresAt) <= this.now },
    deliveryMessage() {
      if (!this.challenge) return ''
      if (this.challenge.channel === 'sms' && this.account.channels.smsDevelopment) return 'Code de test local attendu. Aucun SMS envoyé.'
      if (this.challenge.status === 'failed') return 'Le code n\'a pas pu etre envoye.'
      if (this.challenge.status !== 'sent') return `Envoi incertain a ${this.challenge.destination}. Si vous recevez le code, vous pouvez le saisir.`
      return `Code envoye a ${this.challenge.destination}`
    },
    displayError() {
      return this.validationError || ((!this.phoneOnly || this.requestedCode || this.challenge) && this.account.error?.message)
    },
  },
  watch: {
    availableChannels: {
      immediate: true,
      handler(items) {
        if (items.some(item => item.value === this.channel)) return
        const preferred = (this.initialPhone && items.find(item => item.value !== 'email')) || items[0]
        this.channel = preferred?.value || ''
        if (this.channel && this.channel !== 'email' && this.initialPhone) this.destination = this.initialPhone
      },
    },
  },
  mounted() {
    this.timer = setInterval(() => { this.now = Date.now() }, 1000)
  },
  beforeDestroy() { clearInterval(this.timer) },
  methods: {
    focusCode() {
      this.$nextTick(() => {
        if (this._isDestroyed || !this.challenge || !this.$refs.code) return
        this.$refs.code.focus()
      })
    },
    chooseChannel(channel) {
      if (this.disabled || this.submitting || this.account.busy || !this.account.channels[channel] || channel === this.channel) return
      this.channel = channel
      this.destination = ''
      this.changeContact()
    },
    changeContact() {
      this.$store.dispatch('customer/clearChallenge')
      this.code = ''
      this.validationError = ''
    },
    retryChannels() { return this.$store.dispatch('customer/loadChannels') },
    async sendCode() {
      this.now = Date.now()
      if (this.disabled || this.submitting || this.account.busy || this.remainingSeconds > 0) return
      this.validationError = ''
      const destination = (this.phoneOnly ? this.initialPhone : this.destination).trim()
      if (this.channel === 'email' ? !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(destination) : !/^\+[\d\s()-]{7,30}$/.test(destination)) {
        this.validationError = this.channel === 'email' ? 'Saisissez une adresse e-mail valide.' : 'Saisissez un numéro de téléphone avec son indicatif pays.'
        return
      }
      this.requestedCode = true
      this.submitting = true
      try {
        const result = await this.$store.dispatch('customer/requestCode', { channel: this.channel, destination, purpose: this.mode })
        if (result) { this.code = ''; this.now = Date.now(); if (result.status !== 'failed') this.focusCode() }
      } finally { this.submitting = false }
    },
    async verify() {
      if (this.disabled || this.submitting || this.account.busy || !this.challenge || this.challenge.status === 'failed') return
      this.now = Date.now()
      if (!/^\d{6}$/.test(this.code) || this.expired) {
        this.validationError = this.expired ? 'Ce code a expire. Demandez un nouveau code.' : 'Saisissez les 6 chiffres du code.'
        this.focusCode()
        return
      }
      this.validationError = ''
      const verifiedPhone = this.phoneOnly ? this.challenge.destination : undefined
      this.submitting = true
      try {
        const result = await this.$store.dispatch(this.mode === 'link' ? 'customer/linkIdentity' : 'customer/verifyCode', {
          challengeId: this.challenge.challengeId, code: this.code,
        })
        if (result && !this._isDestroyed) {
          this.code = ''
          this.destination = ''
          this.$emit(this.mode === 'link' ? 'identity-linked' : 'authenticated', verifiedPhone)
        } else this.focusCode()
      } finally { this.submitting = false }
    },
  },
}
</script>
