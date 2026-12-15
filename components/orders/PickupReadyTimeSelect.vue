<template>
  <v-menu v-if="compact" offset-y left max-height="280" :disabled="disabled">
    <template #activator="{ on, attrs }">
      <v-btn
        v-bind="attrs"
        :disabled="disabled"
        :aria-label="buttonLabel"
        :title="buttonLabel"
        :color="value ? 'primary' : 'grey lighten-3'"
        :dark="Boolean(value)"
        width="44"
        height="44"
        min-width="44"
        class="pickup-time-button px-0"
        depressed
        v-on="on"
      >
        <span class="pickup-time-button__content">
          <v-icon :small="Boolean(value)">mdi-clock-outline</v-icon>
          <span v-if="value" class="pickup-time-button__value">{{ value }}</span>
        </span>
      </v-btn>
    </template>
    <v-list dense>
      <v-list-item-group :value="value || ''" mandatory color="primary" @change="$emit('input', $event)">
        <v-list-item v-for="option in timeOptions" :key="option.value" :value="option.value">
          <v-list-item-title>{{ option.text }}</v-list-item-title>
        </v-list-item>
      </v-list-item-group>
    </v-list>
  </v-menu>
  <v-select
    v-else
    :value="value || ''"
    :items="timeOptions"
    :label="label"
    :disabled="disabled"
    dense
    outlined
    hide-details
    @input="$emit('input', $event)"
  />
</template>

<script>
const { getPickupTimeOptions } = require('@/helpers/shopHours')

export default {
  props: {
    value: { type: String, default: '' },
    hours: { type: Array, default: () => [] },
    label: { type: String, required: true },
    disabled: { type: Boolean, default: false },
    compact: { type: Boolean, default: false },
  },
  data() {
    return { now: new Date(), clockTimer: null }
  },
  computed: {
    buttonLabel() {
      return this.value ? `${this.label} ${this.value}` : this.label
    },
    timeOptions() {
      return getPickupTimeOptions(this.hours, this.now, this.value)
    },
  },
  mounted() {
    this.now = new Date()
    this.clockTimer = setInterval(() => { this.now = new Date() }, 60 * 1000)
  },
  beforeDestroy() {
    clearInterval(this.clockTimer)
  },
}
</script>

<style scoped>
.pickup-time-button__content {
  display: flex;
  flex-direction: column;
  align-items: center;
}

.pickup-time-button__value {
  font-size: 11px;
  line-height: 1.2;
}
</style>
