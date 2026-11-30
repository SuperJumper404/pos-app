<template>
  <v-dialog :value="value" :persistent="busy" max-width="560" scrollable aria-labelledby="client-create-title" @input="$emit('input', $event)">
    <v-card class="se-modal">
      <v-card-title id="client-create-title" class="se-modal-title">Créer un client</v-card-title>
      <v-card-text>
        <v-alert v-if="error" type="error" text role="alert">{{ error }}</v-alert>
        <v-text-field v-model="name" label="Nom" outlined autocomplete="name" maxlength="255" :disabled="busy" />
        <v-text-field v-model="phone" label="Numéro de téléphone" outlined autocomplete="tel" type="tel" :disabled="busy"
                      :rules="[() => !phone || Boolean(phoneKey) || 'Vérifiez le numéro de téléphone.']" validate-on-blur />
        <v-btn type="button" text color="primary" class="text-none mb-3" :disabled="busy" :aria-expanded="String(withAddress)" @click="toggleAddress">
          <v-icon left small>{{ withAddress ? 'mdi-minus' : 'mdi-map-marker-plus-outline' }}</v-icon>
          {{ withAddress ? 'Retirer l’adresse' : 'Ajouter une adresse de livraison' }}
        </v-btn>
        <DeliveryAddressInput v-if="withAddress" :resolver="resolveAddress" :suggester="suggestAddresses" :disabled="busy" @resolved="resolution = $event" />
      </v-card-text>
      <v-card-actions class="se-modal-actions">
        <v-spacer />
        <v-btn outlined class="se-modal-action se-modal-action--secondary text-none" :disabled="busy" @click="$emit('input', false)">Annuler</v-btn>
        <v-btn color="primary" depressed class="se-modal-action text-none" :disabled="!canSave || busy" :loading="busy" @click="save">Enregistrer</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script>
import DeliveryAddressInput from '@/components/delivery/DeliveryAddressInput.vue'
const { completePhone } = require('@/helpers/clientPhone')

export default {
  components: { DeliveryAddressInput },
  props: { value: Boolean },
  data: () => ({ name: '', phone: '', withAddress: false, resolution: null }),
  computed: {
    busy() { return this.$store.state.clients.loading.create },
    error() { return this.$store.state.clients.errors.create },
    phoneKey() { return completePhone(this.phone) },
    canSave() { return this.name.trim() && this.phoneKey && (!this.withAddress || this.resolution) },
  },
  methods: {
    toggleAddress() { this.withAddress = !this.withAddress; this.resolution = null },
    resolveAddress(body) { return this.$store.dispatch('delivery/resolveAddress', { ...body, personal: false }) },
    suggestAddresses(body) { return this.$store.dispatch('delivery/suggestAddresses', { ...body, personal: false }) },
    async save() {
      if (!this.canSave || this.busy) return
      const resolution = this.resolution
      const result = await this.$store.dispatch('clients/create', {
        name: this.name.trim(), phone: this.phoneKey,
        ...(resolution && {
          addressResolutionToken: resolution.addressResolutionToken,
          complement: resolution.addressSnapshot.complement || '',
          instructions: resolution.addressSnapshot.instructions || '',
        }),
      })
      if (result?.id && !this._isDestroyed && this.value) this.$emit('saved', result)
    },
  },
}
</script>
