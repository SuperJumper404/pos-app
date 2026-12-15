<template>
  <v-select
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
  },
  data() {
    return { now: new Date(), clockTimer: null }
  },
  computed: {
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
