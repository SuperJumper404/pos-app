<template>
  <div>
    <div class="printer-heading">
      <h3>
        <v-icon small color="primary">mdi-printer-outline</v-icon>
        Imprimantes
      </h3>
      <v-btn outlined color="primary" type="button" class="text-none" :disabled="busy || saving" @click="openPrinter()">
        <v-icon small left>mdi-plus</v-icon>
        Ajouter une destination
      </v-btn>
    </div>

    <p class="text-caption text--secondary mt-2 mb-3">
      Ajoutez les PC qui exécutent SmartEat Print. Chaque PC reçoit sa propre demande d’impression.
    </p>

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
          {{ adding ? 'Ajouter une destination' : 'Configurer les destinations' }}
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
            <div v-if="draft.mode === 'smartprint'" class="mb-4">
              <div v-for="(agent, index) in draft.destinations" :key="index" class="printer-agent">
                <v-text-field
                  v-model.trim="agent.name"
                  label="Nom"
                  placeholder="Ex. Comptoir"
                  maxlength="80"
                  outlined dense
                  :disabled="saving"
                  @keydown.enter.prevent="save"
                />
                <v-text-field
                  v-model.trim="agent.ip"
                  label="Adresse IP de SmartEat Print"
                  placeholder="192.168.1.20"
                  outlined dense
                  :disabled="saving"
                  :error-messages="destinationError(agent.ip)"
                  @keydown.enter.prevent="save"
                />
                <v-btn
                  v-if="draft.destinations.length > 1"
                  icon color="error"
                  :aria-label="'Retirer ' + (agent.name || 'la destination ' + (index + 1))"
                  :disabled="saving"
                  @click="draft.destinations.splice(index, 1)"
                >
                  <v-icon>mdi-minus-circle-outline</v-icon>
                </v-btn>
                <v-autocomplete
                  v-if="draft.role === 'cash'"
                  class="printer-agent__users"
                  :value="agent.userIds"
                  :items="usersForDestination(agent)"
                  item-text="username"
                  item-value="id"
                  item-disabled="disabled"
                  label="Utilisateurs affectés"
                  multiple chips deletable-chips small-chips
                  outlined dense
                  :disabled="saving || !usersLoaded"
                  @input="assignUsers(agent, $event)"
                />
              </div>
              <template v-if="draft.role === 'cash'">
                <p class="text-caption text--secondary mt-1">
                  Pour changer l’imprimante d’un utilisateur, retirez d’abord son affectation actuelle.
                  La première imprimante est utilisée par les utilisateurs sans affectation.
                </p>
                <p v-if="!usersLoaded" class="text-caption text--secondary">
                  La liste des utilisateurs est indisponible. Rechargez les réglages pour modifier les affectations.
                </p>
              </template>
              <v-btn outlined color="primary" type="button" class="text-none" :disabled="saving" @click="addDestination">
                <v-icon small left>mdi-plus</v-icon>
                Ajouter une adresse
              </v-btn>
            </div>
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
            Enregistrer
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<script>
const { smartPrintEnabled } = require('@/helpers/cashDrawer')
const { isLocalPrinterIp } = require('@/helpers/smartPrint')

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
    users: { type: Array, default: () => [] },
    usersLoaded: { type: Boolean, default: false },
    busy: { type: Boolean, default: false },
  },
  data: () => ({
    roles,
    dialog: false,
    adding: false,
    saving: false,
    error: '',
    draft: { role: null, mode: '', destinations: [], automatic: false },
  }),
  computed: {
    cashSmartPrint() { return smartPrintEnabled(this.settings.smart_print_app) },
    kitchenMode() { return this.settings.kitchen_printer_mode || 'default' },
    automatic() { return smartPrintEnabled(this.settings.auto_print_order_tickets) },
    printers() {
      const { shop_printer_ip: cashIp, kitchen_printer_ip: kitchenIp } = this.settings
      const smartDestination = (destinations, ip) => destinations?.length
        ? destinations.map(agent => `${agent.name} · ${agent.ip}`).join(', ')
        : ip ? `SmartEat Print · ${ip}` : 'SmartEat Print · Adresse IP à renseigner'
      const kitchenDestination = {
        default: 'Mêmes destinations que la caisse',
        smartprint: smartDestination(this.settings.kitchen_printer_destinations, kitchenIp),
        cloud: 'Epson Server Direct Print',
      }
      return [
        { role: 'cash', label: 'Caisse', icon: 'mdi-cash-register', destination: this.cashSmartPrint ? smartDestination(this.settings.cash_printer_destinations, cashIp) : 'Epson Server Direct Print' },
        { role: 'kitchen', label: 'Cuisine', icon: 'mdi-chef-hat', destination: kitchenDestination[this.kitchenMode] },
      ]
    },
    connectionOptions() {
      return this.draft.role === 'kitchen'
        ? [...modes, { text: 'Mêmes destinations que la caisse', value: 'default' }]
        : modes
    },
    canSave() {
      const { role, mode, destinations } = this.draft
      return Boolean(role && mode && (mode !== 'smartprint' || (
        destinations.length && destinations.every(agent => agent.name && agent.ip && !this.destinationError(agent.ip))
      )))
    },
    printerPatch() {
      const { role, mode, destinations, automatic } = this.draft
      const ip = destinations[0]?.ip
      if (role === 'kitchen') {
        return {
          kitchen_printer_mode: mode,
          kitchen_printer_ip: mode === 'smartprint' ? ip : null,
          ...(mode === 'smartprint' ? { kitchen_printer_destinations: destinations } : {}),
          auto_print_order_tickets: automatic,
        }
      }
      return mode === 'smartprint'
        ? {
          smart_print_app: true,
          shop_printer_ip: ip,
          cash_printer_destinations: destinations.map(agent => ({
            name: agent.name,
            ip: agent.ip,
            ...(agent.userIds?.length ? { userIds: agent.userIds } : {}),
          })),
        }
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
      const savedDestinations = useKitchenSettings
        ? this.settings.kitchen_printer_destinations : this.settings.cash_printer_destinations
      const destinations = savedDestinations?.length
        ? savedDestinations : [{ name: kitchen ? 'Cuisine' : 'Caisse', ip: String(savedIp || '').trim() }]
      const availableUsers = new Set(this.users.map(user => user.id))
      this.draft = {
        role,
        mode: useKitchenSettings ? this.kitchenMode : cashMode,
        destinations: destinations.map(agent => ({
          name: agent.name,
          ip: agent.ip,
          ...(!kitchen && { userIds: (agent.userIds || []).filter(id => !this.usersLoaded || availableUsers.has(id)) }),
        })),
        automatic: kitchen && (addingKitchen || this.automatic),
      }
      this.error = ''
    },
    addDestination() {
      this.draft.destinations.push({ name: '', ip: '', ...(this.draft.role === 'cash' && { userIds: [] }) })
    },
    otherPrinterForUser(agent, userId) {
      return this.draft.destinations.find(other => other !== agent &&
        other.userIds.some(id => Number(id) === Number(userId)))
    },
    usersForDestination(agent) {
      return this.users.map(user => {
        const other = this.otherPrinterForUser(agent, user.id)
        return other
          ? { ...user, username: `${user.username} · ${other.name || 'Autre imprimante'}`, disabled: true }
          : user
      })
    },
    assignUsers(agent, userIds) {
      agent.userIds = userIds.filter(id => !this.otherPrinterForUser(agent, id))
    },
    destinationError(ip) {
      if (!ip) return ''
      if (!isLocalPrinterIp(ip) && !(this.draft.role === 'cash' && ip === '127.0.0.1')) {
        return 'Saisissez une adresse IPv4 locale.'
      }
      if (this.draft.destinations.filter(agent => agent.ip === ip).length > 1) {
        return 'Cette adresse est déjà configurée.'
      }
      return ''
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
.printer-agent {
  display: flex;
  flex-wrap: wrap;
  gap: var(--se-space-2);
  align-items: flex-start;
}

.printer-agent > .v-input {
  flex: 1 1 170px;
}

.printer-agent > .printer-agent__users {
  flex-basis: 100%;
}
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
