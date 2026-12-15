<template>
  <v-dialog v-model="open" max-width="420">
    <template #activator="{ on, attrs }">
      <v-btn outlined small color="primary" class="text-none" :disabled="disabled" v-bind="attrs" v-on="on">
        <v-icon small left>mdi-clock-outline</v-icon>
        {{ label }}{{ value ? ' ' + value : '' }}
      </v-btn>
    </template>
    <v-card>
      <v-card-title>{{ label }}</v-card-title>
      <v-card-text>
        <v-select v-model="draft" :items="timeOptions" :label="label" dense outlined hide-details />
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn text @click="open = false">Annuler</v-btn>
        <v-btn color="primary" text @click="save">Valider</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script>
const { getPickupTimeOptions } = require('@/helpers/shopHours')

export default {
  props: {
    value: { type: String, default: '' },
    hours: { type: Array, default: () => [] },
    label: { type: String, required: true },
    disabled: { type: Boolean, default: false },
  },
  data() {
    return { open: false, draft: '', now: new Date(), clockTimer: null }
  },
  computed: {
    timeOptions() {
      return getPickupTimeOptions(this.hours, this.now, this.draft)
    },
  },
  watch: {
    open(open) {
      clearInterval(this.clockTimer)
      if (!open) return
      this.draft = this.value || ''
      this.now = new Date()
      this.clockTimer = setInterval(() => { this.now = new Date() }, 60 * 1000)
    },
  },
  beforeDestroy() {
    clearInterval(this.clockTimer)
  },
  methods: {
    save() {
      this.$emit('input', this.draft)
      this.open = false
    },
  },
}
</script>
