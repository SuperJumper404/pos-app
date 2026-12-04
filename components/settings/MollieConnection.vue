<template>
  <section v-if="status.available || message" aria-labelledby="mollie-connect-title">
    <v-divider class="my-5" />
    <h4 id="mollie-connect-title">Mollie Connect</h4>

    <v-alert v-if="message" dense text type="warning" class="mt-3 mb-0">
      {{ message }}
    </v-alert>

    <template v-if="status.available">
      <p v-if="status.connection" class="mb-0 mt-2">
        Compte associé à cet établissement
        <strong>{{ status.connection.name }}</strong>
      </p>

      <template v-if="status.pending">
        <v-alert dense text type="info" class="mt-3 mb-0">
          Confirmez que <strong>{{ status.pending.name }}</strong>
          ({{ status.pending.organizationId }}) est le compte Mollie de cet établissement.
        </v-alert>
        <v-btn
          color="primary"
          class="mt-3 text-none"
          :loading="busy === 'confirm'"
          :disabled="Boolean(busy)"
          @click="confirmConnection"
        >
          Confirmer le compte
        </v-btn>
      </template>

      <template v-if="canStartOnboarding">
        <v-btn
          v-if="!showOnboardingForm"
          class="mt-3 mr-2 text-none"
          color="primary"
          :loading="busy === 'onboarding'"
          :disabled="Boolean(busy)"
          @click="openOnboarding"
        >
          {{ status.onboardingStarted ? 'Reprendre l’inscription Mollie' : 'Créer un compte Mollie' }}
        </v-btn>

        <v-form v-else class="mt-4" aria-label="Créer un compte Mollie" @submit.prevent="submitOnboarding()">
          <v-text-field
            v-model.trim="onboardingForm.name"
            label="Nom légal de l’entreprise"
            autocomplete="organization"
            maxlength="255"
            outlined
            dense
            required
            :disabled="Boolean(busy)"
          />
          <v-row>
            <v-col cols="12" sm="6" class="py-0">
              <v-text-field
                v-model.trim="onboardingForm.givenName"
                label="Prénom du responsable"
                autocomplete="given-name"
                maxlength="100"
                outlined
                dense
                required
                :disabled="Boolean(busy)"
              />
            </v-col>
            <v-col cols="12" sm="6" class="py-0">
              <v-text-field
                v-model.trim="onboardingForm.familyName"
                label="Nom du responsable"
                autocomplete="family-name"
                maxlength="100"
                outlined
                dense
                required
                :disabled="Boolean(busy)"
              />
            </v-col>
          </v-row>
          <v-text-field
            v-model.trim="onboardingForm.email"
            label="E-mail du responsable"
            type="email"
            autocomplete="email"
            maxlength="254"
            outlined
            dense
            required
            :disabled="Boolean(busy)"
          />
          <v-btn
            type="submit"
            class="text-none"
            color="primary"
            :loading="busy === 'onboarding'"
            :disabled="Boolean(busy)"
          >
            Continuer chez Mollie
          </v-btn>
          <v-btn
            type="button"
            text
            class="text-none"
            :disabled="Boolean(busy)"
            @click="showOnboardingForm = false"
          >
            Annuler
          </v-btn>
        </v-form>
      </template>

      <v-btn
        v-if="!canStartOnboarding || !showOnboardingForm"
        class="mt-3 text-none"
        :text="canStartOnboarding || Boolean(status.pending || status.connection)"
        color="primary"
        :loading="busy === 'authorize'"
        :disabled="Boolean(busy)"
        @click="openMollie"
      >
        {{ existingAccountLabel }}
      </v-btn>
    </template>
  </section>
</template>

<script>
const returnMessages = {
  cancelled: 'L’autorisation a été annulée. Vous pouvez relancer la connexion.',
  expired: 'Cette autorisation a expiré. Relancez la connexion Mollie.',
  failed: 'Mollie n’a pas pu terminer l’autorisation. Relancez la connexion.',
}

export default {
  data: () => ({
    status: { available: false, connection: null, pending: null },
    busy: '',
    message: '',
    showOnboardingForm: false,
    onboardingForm: { name: '', givenName: '', familyName: '', email: '' },
  }),
  computed: {
    canStartOnboarding() {
      return this.status.accountCreationAvailable && !this.status.connection && !this.status.pending
    },
    existingAccountLabel() {
      if (this.status.pending || this.status.connection) return 'Relancer la connexion'
      return this.canStartOnboarding ? 'Associer un compte existant' : 'Connecter Mollie'
    },
  },
  async mounted() {
    const { mollie, ...query } = this.$route.query
    if (typeof mollie === 'string') {
      this.message = Object.prototype.hasOwnProperty.call(returnMessages, mollie)
        ? returnMessages[mollie]
        : ''
      const { path, hash } = this.$route
      await this.$router.replace({ path, query, hash }).catch(() => {})
    }
    try {
      await this.loadStatus()
      if (mollie === 'confirm' && !this.status.pending && !this.status.connection) {
        this.message = 'Rechargez les réglages ou relancez l’autorisation Mollie.'
      }
    } catch (_) {
      if (mollie) this.message = 'Impossible de vérifier la connexion Mollie.'
    }
  },
  methods: {
    requestOptions() {
      return {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
        skipGlobalErrorNotification: true,
      }
    },
    async loadStatus() {
      const { data } = await this.$axios.get('/baseurl/api/v1/mollie/connect/status', this.requestOptions())
      this.status = data.data
    },
    openOnboarding() {
      if (this.status.onboardingStarted) return this.submitOnboarding({})
      this.message = ''
      this.onboardingForm.name ||= this.$store.get('shop/shop_name') || ''
      this.onboardingForm.email ||= this.$store.get('shop/shop_mail') || ''
      this.showOnboardingForm = true
    },
    async submitOnboarding(details = this.onboardingForm) {
      this.busy = 'onboarding'
      this.message = ''
      try {
        const { data } = await this.$axios.post(
          '/baseurl/api/v1/mollie/connect/onboarding-link',
          details,
          this.requestOptions()
        )
        window.location.assign(data.data.url)
      } catch (error) {
        const status = error.response?.status
        if (status === 409 || status === 422) {
          await this.loadStatus().catch(() => {})
          if (status === 422 && !this.status.onboardingStarted) this.openOnboarding()
        }
        this.message = error.response?.data?.message || 'Impossible d’ouvrir l’inscription Mollie. Réessayez.'
        this.busy = ''
      }
    },
    async openMollie() {
      this.busy = 'authorize'
      this.message = ''
      try {
        const { data } = await this.$axios.post('/baseurl/api/v1/mollie/connect/authorize', {}, this.requestOptions())
        window.location.assign(data.data.url)
      } catch (_) {
        this.message = 'Impossible d’ouvrir l’autorisation Mollie. Réessayez.'
        this.busy = ''
      }
    },
    async confirmConnection() {
      if (!this.status.pending) return
      const pendingId = this.status.pending.id
      this.busy = 'confirm'
      this.message = ''
      try {
        await this.$axios.post('/baseurl/api/v1/mollie/connect/confirm', { pendingId }, this.requestOptions())
        await this.loadStatus()
        this.$emit('connection-changed')
      } catch (error) {
        this.message = error.response?.data?.message || 'Impossible de vérifier l’association du compte Mollie.'
      } finally {
        this.busy = ''
      }
    },
  },
}
</script>
