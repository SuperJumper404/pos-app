<template>
  <v-container class="fill-height">
    <v-row justify="center" align="center">
      <v-col cols="12" sm="8" md="5" class="text-center">
        <v-icon size="72" color="warning">mdi-timer-alert-outline</v-icon>
        <h1 class="text-h5 mt-4">Session expirée</h1>
        <p v-if="tableRecovery" class="mt-3">
          Votre panier est conservé comme brouillon.
          Scannez à nouveau le QR code de votre table pour continuer.
        </p>
        <v-alert v-if="message" outlined text type="error">{{ message }}</v-alert>
        <v-btn
          v-if="canRetry"
          :loading="loading"
          color="primary"
          class="text-none"
          @click="resumeSession"
        >
          Reprendre la commande
        </v-btn>
        <v-btn v-else-if="!tableRecovery" color="primary" class="text-none mt-4" to="/login">
          Se reconnecter
        </v-btn>
      </v-col>
    </v-row>
  </v-container>
</template>

<script>
import { qrSessionError, tableResumePath, tableSessionIdentity } from '@/helpers/qrSessionBootstrap'

export default {
  layout: 'empty',
  data: () => ({ tableRecovery: true, canRetry: false, loading: false, message: '' }),
  mounted() {
    const user = this.$store.state.users?.user
    this.canRetry = Boolean(
      user?.qrSessionToken ||
      localStorage.getItem('table_access_token')
    )
    this.tableRecovery = Boolean(tableSessionIdentity(user) || this.canRetry)
  },
  methods: {
    async resumeSession() {
      this.loading = true
      this.message = ''
      try {
        const session = await this.$store.dispatch('users/ensureTableCheckoutSession')
        this.$router.replace(tableResumePath(localStorage, session))
      } catch (error) {
        if (error.code === 'QR_RESCAN_REQUIRED') this.canRetry = false
        this.message = qrSessionError(error?.code).message
      } finally {
        this.loading = false
      }
    },
  },
}
</script>
