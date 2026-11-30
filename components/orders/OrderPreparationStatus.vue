<template>
  <v-chip v-if="display" :color="display.color" class="order-preparation-status">
    {{ display.label }}
  </v-chip>
</template>

<script>
const waiting = { label: 'En attente', color: 'grey' }
const statuses = [
  waiting,
  waiting,
  { label: 'En préparation', color: 'success' },
  { label: 'Terminée', color: 'primary' },
  { label: 'Annulée', color: 'warning' },
]
const unknown = { label: 'Non renseignée', color: 'grey' }

export default {
  props: {
    value: { type: [Number, String], default: null },
    showUnknown: Boolean,
  },
  computed: {
    display() {
      return statuses[Number(this.value ?? -1)] || (this.showUnknown ? unknown : null)
    },
  },
}
</script>

<style scoped>
.v-chip.order-preparation-status { border-radius: var(--se-radius-lg) !important; }
</style>
