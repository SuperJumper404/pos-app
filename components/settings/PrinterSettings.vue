<template>
  <div>
    <div class="printer-heading">
      <h3>
        <v-icon small color="primary">mdi-printer-outline</v-icon>
        Imprimantes
      </h3>
      <v-btn outlined color="primary" type="button" class="text-none" :disabled="busy || saving" @click="openPrinter()">
        <v-icon small left>mdi-plus</v-icon>
        Ajouter une imprimante
      </v-btn>
    </div>

    <ul class="printer-list">
      <li v-for="printer in printers" :key="printer.role" class="printer-row">
        <span class="printer-row__icon">
          <v-icon small color="primary" aria-hidden="true">{{ printer.icon }}</v-icon>
        </span>
        <div class="printer-row__details">
          <strong>{{ printer.label }}</strong>
          <span>{{ printer.destination }}</span>
          <span v-if="printer.role === 'kitchen'">
            {{ automatic ? 'Impression automatique activée' : 'Impression automatique désactivée' }}
          </span>
        </div>
        <v-btn
          text
          color="primary"
          type="button"
          class="text-none"
          :disabled="busy || saving"
          :aria-label="'Configurer l’imprimante ' + printer.label.toLowerCase()"
          @click="openPrinter(printer.role)"
        >Configurer</v-btn>
      </li>
    </ul>

    <v-dialog v-model="dialog" max-width="540" :persistent="saving" aria-labelledby="printer-dialog-title">
      <v-card class="se-modal">
        <v-card-title id="printer-dialog-title" class="se-modal-title">
          {{ adding ? 'Ajouter une imprimante' : 'Configurer l’imprimante' }}
        </v-card-title>
        <v-card-text>
          <v-select
            :value="draft.role"
            :items="roles"
            label="Type d’imprimante"
            outlined
            dense
            :disabled="saving || !adding"
            @change="setRole"
          />
          <template v-if="draft.role">
            <v-select
              v-model="draft.mode"
              :items="connectionOptions"
              label="Mode de connexion"
              outlined
              dense
              :disabled="saving"
            />
            <v-text-field
              v-if="draft.mode === 'smartprint'"
              v-model.trim="draft.ip"
              label="Adresse IP du PC SmartEat Print"
              placeholder="192.168.1.20"
              hint="Saisissez l’adresse du PC qui reçoit les tickets."
              outlined
              dense
              persistent-hint
              :disabled="saving"
              :error-messages="ipError"
              @keydown.enter.prevent="save"
            />
            <div v-if="draft.role === 'kitchen' && draft.mode === 'cloud'" class="printer-cloud">
              <p>Dans Epson Server Direct Print, activez l’encodage URL et renseignez ces valeurs.</p>
              <dl>
                <dt>URL</dt>
                <dd><code>{{ apiBase }}/baseurl/api/v1/pullprintingjob?mode=epson-kitchen</code></dd>
                <dt>ID</dt>
                <dd><code>{{ shopId }}</code></dd>
              </dl>
            </div>
            <v-switch
              v-if="draft.role === 'kitchen'"
              v-model="draft.automatic"
              label="Imprimer automatiquement les tickets de commande validés"
              color="primary"
              hide-details
              :disabled="saving"
            />
          </template>
          <v-alert v-if="error" type="error" text dense class="mt-4 mb-0" role="alert">{{ error }}</v-alert>
        </v-card-text>
        <v-card-actions class="se-modal-actions">
          <v-spacer />
          <v-btn outlined type="button" class="text-none" :disabled="saving" @click="dialog = false">
            Annuler
          </v-btn>
          <v-btn type="button" color="primary" class="text-none" :disabled="busy || !canSave" :loading="saving" @click="save">
            Enregistrer l’imprimante
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<script>
const { smartPrintEnabled } = require('@/helpers/cashDrawer')
const { isKitchenPrinterIp } = require('@/helpers/orderTicket')

const roles = [
  { text: 'Caisse', value: 'cash' },
  { text: 'Cuisine', value: 'kitchen' },
]
const modes = [
  { text: 'SmartEat Print (SmartPrint)', value: 'smartprint' },
  { text: 'Sans SmartEat Print · Epson', value: 'cloud' },
]

export default {
  props: {
    settings: { type: Object, required: true },
    saveSettings: { type: Function, required: true },
    apiBase: { type: String, default: '' },
    shopId: { type: [Number, String], default: '' },
    busy: { type: Boolean, default: false },
  },
  data: () => ({
    roles,
    dialog: false,
    adding: false,
    saving: false,
    error: '',
    draft: { role: null, mode: '', ip: '', automatic: false },
  }),
  computed: {
    cashSmartPrint() { return smartPrintEnabled(this.settings.smart_print_app) },
    kitchenMode() { return this.settings.kitchen_printer_mode || 'default' },
    automatic() { return smartPrintEnabled(this.settings.auto_print_order_tickets) },
    printers() {
      const { shop_printer_ip: cashIp, kitchen_printer_ip: kitchenIp } = this.settings
      const smartDestination = ip => ip ? `SmartEat Print · ${ip}` : 'SmartEat Print · Adresse IP à renseigner'
      const kitchenDestination = {
        default: 'Même destination que la caisse',
        smartprint: smartDestination(kitchenIp),
        cloud: 'Epson Server Direct Print',
      }
      return [
        { role: 'cash', label: 'Caisse', icon: 'mdi-cash-register', destination: this.cashSmartPrint ? smartDestination(cashIp) : 'Epson Server Direct Print' },
        { role: 'kitchen', label: 'Cuisine', icon: 'mdi-chef-hat', destination: kitchenDestination[this.kitchenMode] },
      ]
    },
    connectionOptions() {
      return this.draft.role === 'kitchen'
        ? [...modes, { text: 'Même destination que la caisse', value: 'default' }]
        : modes
    },
    ipError() {
      if (this.draft.mode !== 'smartprint' || !this.draft.ip) return ''
      if (this.draft.role === 'kitchen' && !isKitchenPrinterIp(this.draft.ip)) {
        return 'Saisissez une adresse IPv4 locale.'
      }
      return ''
    },
    canSave() {
      const { role, mode, ip } = this.draft
      return Boolean(role && mode && (mode !== 'smartprint' || (ip && !this.ipError)))
    },
    printerPatch() {
      const { role, mode, ip, automatic } = this.draft
      if (role === 'kitchen') {
        return {
          kitchen_printer_mode: mode,
          kitchen_printer_ip: mode === 'smartprint' ? ip : null,
          auto_print_order_tickets: automatic,
        }
      }
      return mode === 'smartprint'
        ? { smart_print_app: true, shop_printer_ip: ip }
        : { smart_print_app: false }
    },
  },
  methods: {
    openPrinter(role = null) {
      this.adding = !role
      this.setRole(role)
      this.dialog = true
    },
    setRole(role) {
      const cashMode = this.cashSmartPrint ? 'smartprint' : 'cloud'
      const kitchen = role === 'kitchen'
      const addingKitchen = kitchen && this.adding && this.kitchenMode === 'default'
      const useKitchenSettings = kitchen && !addingKitchen
      const savedIp = useKitchenSettings ? this.settings.kitchen_printer_ip : this.settings.shop_printer_ip
      this.draft = {
        role,
        mode: useKitchenSettings ? this.kitchenMode : cashMode,
        ip: String(savedIp || '').trim(),
        automatic: kitchen && (addingKitchen || this.automatic),
      }
      this.error = ''
    },
    async save() {
      if (this.saving || this.busy || !this.canSave) return
      this.saving = true
      this.error = ''
      try {
        if (await this.saveSettings(this.printerPatch)) {
          this.dialog = false
          return
        }
      } catch (_) {
        // Keep the draft available for a retry.
      } finally {
        this.saving = false
      }
      this.error = 'Impossible d’enregistrer l’imprimante. Réessayez.'
    },
  },
}
</script>

<style scoped>
.printer-heading,
.printer-row {
  display: flex;
  align-items: center;
  gap: var(--se-space-3);
}

.printer-heading {
  justify-content: space-between;
  flex-wrap: wrap;
  margin-bottom: var(--se-space-3);
}

.printer-heading h3 {
  display: flex;
  align-items: center;
  gap: var(--se-space-2);
}

.printer-heading h3 .v-icon {
  width: 28px;
  height: 28px;
  border-radius: var(--se-radius-sm);
  background: var(--se-color-primary-soft);
}

.printer-list {
  padding: 0;
  list-style: none;
}

.printer-row {
  flex-wrap: wrap;
  border-top: 1px solid var(--se-color-border-soft);
  padding: var(--se-space-3) 0;
}

.printer-row__icon {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  flex: 0 0 36px;
  border-radius: var(--se-radius-md);
  background: var(--se-color-primary-soft);
}

.printer-row__details {
  display: grid;
  flex: 1 1 135px;
  min-width: 0;
  gap: var(--se-space-1);
}

.printer-row__details span,
.printer-cloud {
  color: var(--se-color-text-muted);
  font-size: var(--se-font-small);
  overflow-wrap: anywhere;
}

.printer-cloud p {
  margin-bottom: var(--se-space-2);
}

.printer-cloud dl {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: var(--se-space-1) var(--se-space-2);
}
</style>
