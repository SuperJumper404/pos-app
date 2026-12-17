<template>
  <section>
    <h3><v-icon small color="primary">mdi-scale</v-icon> Balance RS232</h3>
    <p class="text-caption text--secondary mt-2 mb-3">
      {{ saved ? 'SmartPrint associé sur ce navigateur · ' + saved : 'Associez la balance du PC SmartPrint à ce navigateur.' }}
    </p>
    <v-btn v-if="saved" color="primary" outlined type="button" class="text-none mr-2" @click="testing = true">Tester la balance</v-btn>
    <v-btn type="button" :outlined="!saved" :text="!!saved" color="primary" class="text-none" @click="open">
      {{ saved ? 'Modifier' : 'Associer une balance' }}
    </v-btn>
    <v-alert v-if="loadError" type="error" text dense>{{ loadError }}</v-alert>
    <ScaleDialog v-if="testing" :shop-id="shopId" @close="testing = false" />
    <v-dialog v-model="dialog" max-width="490" :persistent="busy" @input="!$event && reset()">
      <v-card class="se-modal">
        <v-card-title class="se-modal-title">Balance RS232</v-card-title>
        <v-card-text>
          <p>Dans SmartPrint, activez la balance et copiez sa clé. Si la caisse est sur le même PC, utilisez 127.0.0.1.</p>
          <v-combobox v-model="host" :items="hosts" label="Adresse IP de SmartPrint" outlined dense
            :disabled="busy" @keydown.enter.prevent />
          <v-text-field v-model.trim="secret" label="Clé d’appairage SmartPrint" type="password"
            autocomplete="new-password" outlined dense :disabled="busy" @keydown.enter.prevent="save(false)" />
          <v-alert v-if="error" type="error" text dense>{{ error }}</v-alert>
          <v-btn v-if="saved" color="error" text small type="button" class="text-none" :disabled="busy" @click="save(true)">
            Dissocier ce poste
          </v-btn>
        </v-card-text>
        <v-card-actions class="pa-4 pt-0">
          <v-btn text type="button" class="text-none" :disabled="busy" @click="reset">Annuler</v-btn>
          <v-spacer />
          <v-btn color="primary" depressed type="button" class="text-none" :loading="busy" @click="save(false)">
            Enregistrer et tester
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </section>
</template>

<script>
import { createPairing, scalePairing } from '@/helpers/scaleConnection'
import ScaleDialog from '@/components/cashregister/ScaleDialog.vue'

export default {
  components: { ScaleDialog },
  props: {
    shopId: { type: [String, Number], required: true },
    settings: { type: Object, required: true },
  },
  data: () => ({ saved: '', host: '', secret: '', dialog: false, testing: false, busy: false, error: '', loadError: '' }),
  computed: {
    hosts() {
      const ips = (this.settings.cash_printer_destinations || []).map(agent => agent.ip)
      return [...new Set([this.settings.shop_printer_ip, ...ips, '127.0.0.1'].filter(Boolean))]
    },
  },
  async mounted() {
    try {
      this.saved = (await scalePairing(this.shopId))?.host || ''
    } catch {
      this.loadError = 'Stockage local inaccessible sur ce navigateur.'
    }
  },
  methods: {
    open() {
      this.host = this.saved || this.hosts[0]
      this.dialog = true
    },
    reset() {
      this.dialog = false
      this.secret = ''
      this.error = ''
    },
    async save(remove) {
      if (this.busy) return
      this.busy = true
      try {
        const pairing = remove ? null : await createPairing(String(this.host || '').trim(), this.secret)
        await scalePairing(this.shopId, pairing)
        this.saved = pairing?.host || ''
        this.loadError = ''
        this.reset()
        this.testing = !remove
      } catch (error) {
        this.error = error.message || 'Échec de l’appairage.'
      } finally {
        this.busy = false
      }
    },
  },
}
</script>
