<template>
  <section aria-labelledby="payment-provider-title">
    <v-divider class="my-5" />
    <h4 id="payment-provider-title" class="mb-2">Prestataires de paiement</h4>

    <v-alert v-if="message" dense text :type="messageType" class="mb-3" role="status">
      {{ message }}
    </v-alert>
    <p v-if="!settings && loadingSettings" class="mb-3" role="status">
      Chargement des prestataires de paiement…
    </p>
    <v-btn v-if="!settings && !loadingSettings" text color="primary" class="text-none" @click="reload">
      Réessayer
    </v-btn>

    <template v-if="settings">
      <p class="mb-1 text-body-2">Les paiements en cours gardent leur prestataire.</p>
      <div
        v-for="channel in channels"
        :key="channel.key"
        class="provider-channel py-3"
      >
        <div>
          <h5 class="text-body-2 font-weight-medium">{{ channel.label }}</h5>
          <p class="mb-0 text-body-2">
            <strong>{{ providerLabel(channel.active) }}</strong> est actif
          </p>
          <small v-if="channel.key === 'qr' && settings.qrBankMethods && settings.qrBankMethods.length">
            Bancontact et Pay by Bank
          </small>
        </div>
        <v-btn
          type="button"
          outlined
          color="primary"
          class="text-none"
          :loading="busy === channel.key"
          :disabled="Boolean(busy) || loadingSettings || (channel.target === 'mollie' && !hasSavedProfile)"
          :aria-label="'Passer à ' + providerLabel(channel.target) + ' pour ' + channel.context"
          @click="activate(channel.key, channel.target)"
        >
          Passer à {{ providerLabel(channel.target) }}
        </v-btn>
      </div>
      <p v-if="!hasSavedProfile" class="mt-2 mb-3 text-body-2">
        Associez un compte et enregistrez son profil de paiement pour activer Mollie.
      </p>

      <v-select
        v-if="settings.mollie.connected && profiles.length"
        v-model="profileId"
        :items="profiles"
        item-text="name"
        item-value="id"
        :disabled="Boolean(busy) || loadingSettings || mollieInUse"
        label="Profil de paiement Mollie"
        outlined
        dense
      />
      <v-text-field
        v-else-if="settings.mollie.connected && profilesLoaded"
        v-model.trim="profileId"
        :disabled="Boolean(busy) || loadingSettings || mollieInUse"
        label="Identifiant du profil Mollie"
        hint="Copiez l’identifiant pfl_ du profil dans Réglages → Profils chez Mollie."
        persistent-hint
        outlined
        dense
      />
      <v-btn
        v-if="isValidProfile && profileId !== settings.mollie.profileId"
        text
        color="primary"
        class="mb-3 text-none"
        :loading="busy === 'profile'"
        :disabled="Boolean(busy) || loadingSettings || mollieInUse"
        @click="saveProfile"
      >
        Enregistrer le profil Mollie
      </v-btn>
    </template>
  </section>
</template>

<script>
const endpoint = '/baseurl/api/v1/payments/provider'
const channelLabels = [
  { key: 'qr', label: 'Paiements QR code', context: 'les QR codes' },
  { key: 'terminal', label: 'Paiements TPE', context: 'les TPE' },
]

export default {
  data: () => ({
    settings: null,
    profiles: [],
    profilesLoaded: false,
    profileId: null,
    loadingSettings: false,
    busy: '',
    message: '',
    messageType: 'warning',
  }),
  computed: {
    channels() {
      return channelLabels.map(channel => {
        const active = channel.key === 'qr' ? this.settings.qrProvider : this.settings.activeProvider
        return { ...channel, active, target: active === 'mollie' ? 'stripe' : 'mollie' }
      })
    },
    mollieInUse() {
      return this.settings.qrProvider === 'mollie' || this.settings.activeProvider === 'mollie'
    },
    isValidProfile() {
      return typeof this.profileId === 'string' && /^pfl_[a-z0-9]{1,60}$/i.test(this.profileId)
    },
    hasSavedProfile() {
      return this.isValidProfile && this.profileId === this.settings?.mollie.profileId
    },
  },
  mounted() {
    this.reload()
  },
  methods: {
    options() {
      return {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
        skipGlobalErrorNotification: true,
      }
    },
    providerLabel(provider) {
      return provider === 'mollie' ? 'Mollie' : 'Stripe'
    },
    applySettings(settings) {
      this.settings = settings
      this.profileId = settings.mollie.profileId
      this.$store.dispatch('shop/set/active_payment_provider', settings.activeProvider)
      this.$store.dispatch('shop/set/qr_payment_provider', settings.qrProvider)
      this.$emit('settings', settings)
    },
    async reload() {
      if (this.loadingSettings) return
      this.loadingSettings = true
      this.message = ''
      this.profilesLoaded = false
      try {
        const { data } = await this.$axios.get(endpoint, this.options())
        this.applySettings(data.data)
        this.profiles = []
        if (this.settings.mollie.connected) {
          const profiles = await this.$axios.get(`${endpoint}/mollie-profiles`, this.options())
          this.profiles = profiles.data.data
        }
      } catch (error) {
        this.showError(error)
      } finally {
        this.loadingSettings = false
        this.profilesLoaded = true
      }
    },
    showError(error) {
      this.messageType = 'warning'
      this.message = error.response?.data?.message || 'Impossible de vérifier le prestataire. Réessayez.'
    },
    async saveProfile() {
      if (!this.isValidProfile || this.busy) return
      this.busy = 'profile'
      this.message = ''
      try {
        const { data } = await this.$axios.patch(`${endpoint}/mollie-profile`, { profileId: this.profileId }, this.options())
        this.applySettings({
          ...this.settings,
          mollie: { ...this.settings.mollie, profileId: data.data.profileId },
        })
      } catch (error) {
        this.showError(error)
      } finally {
        this.busy = ''
      }
    },
    async activate(channel, provider) {
      if (this.busy || this.loadingSettings || (provider === 'mollie' && !this.hasSavedProfile)) return
      this.busy = channel
      this.message = ''
      try {
        const { data } = await this.$axios.patch(endpoint, { provider, channel }, this.options())
        this.applySettings(data.data)
        this.messageType = 'success'
        const context = channelLabels.find(item => item.key === channel).context
        this.message = `${this.providerLabel(provider)} est actif pour ${context}.`
      } catch (error) {
        this.showError(error)
      } finally {
        this.busy = ''
      }
    },
  },
}
</script>

<style scoped>
.provider-channel {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
  border-bottom: 1px solid var(--se-color-border-soft);
}
</style>
