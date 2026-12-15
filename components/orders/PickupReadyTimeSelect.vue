<template>
  <v-menu v-if="compact" offset-y left max-height="280" :disabled="disabled">
    <template #activator="{ on, attrs }">
      <v-btn
        v-bind="attrs"
        :disabled="disabled"
        :aria-label="label"
        :aria-description="value || null"
        :title="buttonLabel"
        :class="{ 'pickup-time-button--selected': value }"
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
.pickup-time-button.v-btn {
  border: 1px solid var(--se-color-border);
  border-radius: var(--se-radius-sm);
  transition: background-color var(--se-transition-fast), border-color var(--se-transition-fast);
}

.pickup-time-button.v-btn:not(.v-btn--disabled) {
  background: var(--se-color-surface) !important;
  color: var(--se-color-text-body);
}

.pickup-time-button.v-btn:not(.v-btn--disabled):hover,
.pickup-time-button--selected.v-btn:not(.v-btn--disabled) {
  background: var(--se-color-primary-soft) !important;
  border-color: var(--se-color-primary);
  color: var(--se-color-primary-hover);
}

.pickup-time-button:focus-visible {
  outline: 2px solid var(--se-color-primary);
  outline-offset: 2px;
}

.pickup-time-button__content {
  display: flex;
  flex-direction: column;
  align-items: center;
}

.pickup-time-button__value {
  font-size: var(--se-font-caption);
  font-variant-numeric: tabular-nums;
  font-weight: var(--se-weight-semibold);
  line-height: var(--se-line-tight);
}
</style>
