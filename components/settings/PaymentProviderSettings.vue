<template>
  <section v-if="settings" aria-label="Prestataire de paiement">
    <v-divider class="my-5" />
    <h4 class="mb-2">Prestataire de paiement</h4>
    <p class="mb-3">
      {{ providerLabel(settings.activeProvider) }} traite les nouveaux paiements QR et TPE.
    </p>

    <v-alert v-if="message" dense text :type="messageType" class="mb-3" role="status">
      {{ message }}
    </v-alert>

    <v-select
      v-if="settings.mollie.connected"
      v-model="profileId"
      :items="profiles"
      item-text="name"
      item-value="id"
      :disabled="Boolean(busy) || settings.activeProvider === 'mollie'"
      label="Profil de paiement Mollie"
      outlined
      dense
    />
    <v-btn
      v-if="profileId && profileId !== settings.mollie.profileId"
      text
      color="primary"
      class="mb-3 text-none"
      :loading="busy === 'profile'"
      :disabled="Boolean(busy)"
      @click="saveProfile"
    >
      Enregistrer le profil Mollie
    </v-btn>

    <v-select
      v-model="selectedProvider"
      :items="providers"
      :disabled="Boolean(busy)"
      label="Prestataire pour les prochains paiements"
      outlined
      dense
    />
    <v-btn
      v-if="selectedProvider !== settings.activeProvider"
      color="primary"
      class="text-none"
      :loading="busy === 'activate'"
      :disabled="Boolean(busy)"
      @click="activate"
    >
      Activer {{ providerLabel(selectedProvider) }}
    </v-btn>
  </section>
</template>

<script>
const endpoint = '/baseurl/api/v1/payments/provider'
const providers = [
  { text: 'Stripe', value: 'stripe' },
  { text: 'Mollie', value: 'mollie' },
]

export default {
  data: () => ({
    providers,
    settings: null,
    profiles: [],
    profileId: null,
    selectedProvider: 'stripe',
    busy: '',
    message: '',
    messageType: 'warning',
  }),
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
      this.selectedProvider = settings.activeProvider
      this.profileId = settings.mollie.profileId
      this.$store.dispatch('shop/set/active_payment_provider', settings.activeProvider)
      this.$emit('settings', settings)
    },
    async reload() {
      try {
        const { data } = await this.$axios.get(endpoint, this.options())
        this.applySettings(data.data)
        this.profiles = []
        if (this.settings.mollie.connected) {
          const profiles = await this.$axios.get(`${endpoint}/mollie-profiles`, this.options())
          this.profiles = profiles.data.data
        }
      } catch (error) {
        if (this.settings) this.showError(error)
      }
    },
    showError(error) {
      this.messageType = 'warning'
      this.message = error.response?.data?.message || 'Impossible de vérifier le prestataire. Réessayez.'
    },
    async saveProfile() {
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
    async activate() {
      this.busy = 'activate'
      this.message = ''
      try {
        const { data } = await this.$axios.patch(endpoint, { provider: this.selectedProvider }, this.options())
        this.applySettings({ ...this.settings, activeProvider: data.data.activeProvider })
        this.messageType = 'success'
        this.message = `${this.providerLabel(data.data.activeProvider)} est actif pour les nouveaux paiements.`
      } catch (error) {
        this.showError(error)
      } finally {
        this.busy = ''
      }
    },
  },
}
</script>
