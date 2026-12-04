<template>
  <v-container class="sms-ticket py-6">
    <v-card outlined>
      <v-card-title>{{ ticketTitle }}</v-card-title>
      <v-card-text v-if="loading"><v-progress-linear indeterminate /></v-card-text>
      <v-card-text v-else-if="error" role="alert">{{ error }}</v-card-text>
      <template v-else>
        <v-card-subtitle><template v-if="shopName">{{ shopName }} · </template>{{ reference }}</v-card-subtitle>
        <v-card-actions class="px-4 pb-4">
          <v-btn :href="pdfUrl" :download="filename" color="primary" depressed class="text-none">
            <v-icon small left>mdi-download</v-icon>
            Télécharger le PDF
          </v-btn>
          <v-btn :href="pdfUrl" target="_blank" rel="noopener noreferrer" text class="text-none">Ouvrir</v-btn>
        </v-card-actions>
        <iframe :src="pdfUrl" title="Aperçu du ticket PDF" class="sms-ticket__preview" />
      </template>
    </v-card>
  </v-container>
</template>

<script>
import { buildCashierReceiptPayload } from '@/helpers/cashierReceipt'
import { buildCashierSettlementReceiptPayload } from '@/helpers/cashierSettlementReceipt'
import { CARD_TICKET_TITLE, buildCardTicketPayload } from '@/helpers/cardTicket'
import { buildCardTicketPdf, buildCashierSettlementPdf, buildCashierTicketPdf } from '@/helpers/cashierTicketPdf'

export default {
  layout: 'empty',
  data: () => ({ loading: true, error: '', pdfUrl: '', shopName: '', reference: '', filename: '', ticketTitle: 'Ticket de caisse' }),
  head() {
    return {
      title: this.ticketTitle,
      meta: [
        { hid: 'robots', name: 'robots', content: 'noindex, nofollow' },
        { hid: 'referrer', name: 'referrer', content: 'no-referrer' },
      ],
    }
  },
  async mounted() {
    try {
      const token = window.location.hash.slice(1)
      if (!token) { this.error = 'Ce lien de ticket est incomplet.'; return }
      const { data } = await this.$axios.post('/baseurl/api/v1/receipt-sms/open', { token }, {
        skipGlobalErrorNotification: true, withCredentials: false,
      })
      if (this._isDestroyed) return
      const { settlement, shopInfo, terminalPayment } = data.data
      if (terminalPayment) {
        this.ticketTitle = CARD_TICKET_TITLE
        this.shopName = shopInfo.shop_name
        this.reference = `#${terminalPayment.id}`
        this.filename = `ticket-paiement-${terminalPayment.id}.pdf`
        this.pdfUrl = URL.createObjectURL(buildCardTicketPdf(buildCardTicketPayload({ payment: terminalPayment, shopInfo })))
      } else if (settlement) {
        const payload = buildCashierSettlementReceiptPayload(settlement, shopInfo)
        this.shopName = payload.shopInfo.shop_name
        this.reference = 'Ticket d’encaissement'
        this.filename = `encaissement-${payload.settlementId}.pdf`
        this.pdfUrl = URL.createObjectURL(buildCashierSettlementPdf(payload))
      } else {
        const payload = buildCashierReceiptPayload(data.data)
        this.shopName = payload.shopInfo.shop_name
        this.reference = `Ticket #${payload.orderNumber}`
        this.filename = `ticket-${String(payload.orderNumber).replace(/[^a-zA-Z0-9_-]/g, '')}.pdf`
        this.pdfUrl = URL.createObjectURL(buildCashierTicketPdf(payload))
      }
    } catch (error) {
      this.error = error.response?.status === 404 ? 'Ce ticket est introuvable ou son lien a expiré.'
        : 'Le ticket est momentanément indisponible. Réessayez dans quelques instants.'
    } finally {
      this.loading = false
    }
  },
  beforeDestroy() {
    if (this.pdfUrl) URL.revokeObjectURL(this.pdfUrl)
  },
}
</script>

<style scoped>
.sms-ticket { max-width: 760px; }
.sms-ticket__preview { display: block; width: 100%; height: 65vh; border: 0; }
</style>
