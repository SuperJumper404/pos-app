<template>
  <v-chip small dark :color="color" :text-color="textColor" :title="state.label" class="delivery-state">
    <v-icon x-small left aria-hidden="true" class="delivery-state__icon">mdi-truck-delivery</v-icon>
    {{ state.label }}
  </v-chip>
</template>

<script>
const { deliveryStatus, deliveryReferenceStatus } = require('@/helpers/deliveryPresentation')
const colors = {
  attention: 'warning',
  active: 'primary',
  success: 'var(--se-color-success-ink)',
  error: 'error',
  neutral: 'var(--se-color-text-muted)',
}

export default {
  props: { value: { type: String, default: '' }, courier: Boolean, orderReference: Boolean },
  computed: {
    state() {
      return this.orderReference ? deliveryReferenceStatus(this.value) : deliveryStatus(this.value, this.courier)
    },
    color() { return colors[this.state.tone] },
    textColor() { return this.state.tone === 'attention' ? 'var(--se-color-text)' : undefined },
  },
}
</script>

<style scoped>
.v-chip.delivery-state {
  max-width: 100%;
  height: auto;
  min-height: 24px;
  white-space: normal;
}
.delivery-state ::v-deep .v-chip__content {
  height: auto;
  min-height: 24px;
  max-width: 100%;
  line-height: 1.3;
}
.delivery-state .delivery-state__icon {
  flex: none;
  color: inherit;
}
</style>
