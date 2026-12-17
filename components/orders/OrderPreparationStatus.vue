<template>
  <v-chip
    v-if="display"
    :color="display.color"
    class="order-preparation-status"
    :class="{ 'order-preparation-status--modified': modified }"
  >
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
    modified: Boolean,
    showUnknown: Boolean,
  },
  computed: {
    display() {
      if (this.modified) return { label: 'Modifiée' }
      return statuses[Number(this.value ?? -1)] || (this.showUnknown ? unknown : null)
    },
  },
}
</script>

<style scoped>
.v-chip.order-preparation-status { border-radius: var(--se-radius-lg) !important; }
.order-preparation-status--modified {
  background: var(--se-color-brand-purple-soft) !important;
  color: var(--se-color-brand-purple) !important;
}
</style>
