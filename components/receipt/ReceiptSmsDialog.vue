<template>
  <v-dialog :value="true" max-width="440" :persistent="busy" @input="!$event && $emit('close')">
    <v-card>
      <v-card-title>{{ terminalPaymentId === null ? 'Envoyer la facture' : 'Envoyer le ticket de paiement' }}</v-card-title>
      <v-form @submit.prevent="send">
        <v-card-text>
          <p>Le client recevra un lien pour télécharger son ticket PDF. Le lien est valable 30 jours.</p>
          <v-text-field
            v-model="phone" label="Numéro du client" type="tel" autocomplete="tel"
            outlined dense hide-details="auto" :error-messages="phoneError"
            :disabled="busy || Boolean(result)"
          />
          <v-alert v-if="error" dense outlined type="error" class="mb-0 mt-4" role="alert">{{ error }}</v-alert>
          <v-alert
            v-if="isSending || result" dense outlined :type="tone"
            :icon="isSending ? false : undefined" class="mb-0 mt-4" role="status"
          >
            <div class="d-flex align-center">
              <v-progress-circular
                v-if="isSending" aria-hidden="true" indeterminate
                :size="18" :width="2" color="info" class="mr-2"
              />
              {{ statusText }}
            </div>
          </v-alert>
        </v-card-text>
        <v-card-actions class="justify-end px-6 pb-4">
          <v-btn class="text-none" text :disabled="busy" @click="$emit('close')">Fermer</v-btn>
          <v-btn v-if="!result" class="text-none" color="primary" depressed type="submit" :disabled="busy || !phone.trim()">
            <v-icon small left>mdi-message-text-outline</v-icon>
            Envoyer le SMS
          </v-btn>
          <v-btn v-else-if="result.status === 'failed'" class="text-none" color="primary" text @click="reset">Nouvel envoi</v-btn>
        </v-card-actions>
      </v-form>
    </v-card>
  </v-dialog>
</template>

<script>
import { v4 as uuid } from 'uuid'
import { validateCustomerPhone } from '@/helpers/customerPhone'

export default {
  props: {
    archiveId: { type: [Number, String], default: null },
    settlementId: { type: [Number, String], default: null },
    terminalPaymentId: { type: [Number, String], default: null },
    initialPhone: { type: String, default: '' },
  },
  data() {
    return { phone: this.initialPhone, phoneError: '', error: '', busy: false, result: null,
      requestId: uuid(), timer: null, closed: false }
  },
  computed: {
    isSending() {
      return this.busy || ['queued', 'sending', 'pending'].includes(this.result?.status)
    },
    tone() {
      const status = this.result?.status
      if (['sent', 'delivered'].includes(status)) return 'success'
      if (status === 'failed') return 'error'
      return status === 'uncertain' ? 'warning' : 'info'
    },
    statusText() {
      if (this.isSending) return 'Envoi en cours'
      return {
        sent: 'Envoi réussi',
        delivered: 'Envoi réussi',
        failed: 'Le SMS n’a pas pu être envoyé.',
        uncertain: 'Envoi en attente de confirmation.',
      }[this.result?.status]
    },
  },
  watch: {
    phone() {
      this.phoneError = ''
      this.requestId = uuid()
    },
  },
  beforeDestroy() {
    this.closed = true
    clearTimeout(this.timer)
  },
  methods: {
    config() {
      return {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
        skipGlobalErrorNotification: true,
        timeout: 12000,
      }
    },
    base() {
      if (this.terminalPaymentId !== null) {
        return `/baseurl/api/v1/terminal-payments/${this.terminalPaymentId}/sms`
      }
      if (this.settlementId !== null) {
        return `/baseurl/api/v1/cash-register/settlements/${this.settlementId}/sms`
      }
      return `/baseurl/api/v1/receipts/${this.archiveId}/sms`
    },
    async send() {
      if (this.busy || this.result) return
      const valid = validateCustomerPhone(this.phone)
      if (valid !== true) { this.phoneError = valid; return }
      this.error = ''
      this.busy = true
      try {
        const { data } = await this.$axios.post(this.base(), { phone: this.phone, requestId: this.requestId }, this.config())
        this.result = data.data
        this.schedulePoll()
      } catch (error) {
        this.error = error.response?.data?.message || 'La demande n’a pas pu être vérifiée. Réessayez.'
      } finally {
        this.busy = false
      }
    },
    schedulePoll() {
      if (!this.closed && this.result && !['failed', 'delivered'].includes(this.result.status)) {
        this.timer = setTimeout(this.poll, 5000)
      }
    },
    async poll() {
      try {
        const { data } = await this.$axios.get(`${this.base()}/${this.result.requestId}`, this.config())
        this.result = data.data
        this.error = ''
      } catch (_) {
        this.error = 'Le statut du SMS est momentanément indisponible.'
      } finally {
        this.schedulePoll()
      }
    },
    reset() {
      this.result = null
      this.requestId = uuid()
    },
  },
}
</script>
