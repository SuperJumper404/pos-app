<template>
  <span class="delivery-state" :class="'delivery-state--' + state.tone">{{ state.label }}</span>
</template>

<script>
const { deliveryStatus } = require('@/helpers/deliveryPresentation')
export default {
  props: { value: { type: String, default: '' }, courier: Boolean },
  computed: { state() { return deliveryStatus(this.value, this.courier) } },
}
</script>

<style scoped>
.delivery-state {
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  min-height: 27px;
  padding: 3px 9px;
  border-radius: var(--se-radius-sm);
  color: var(--se-color-text-muted);
  background: var(--se-color-surface-muted);
  font-size: var(--se-font-meta);
  font-weight: 600;
  line-height: 1.35;
  text-align: center;
}
.delivery-state--active { color: var(--se-color-primary-hover); background: var(--se-color-primary-soft); }
.delivery-state--attention { color: var(--se-color-warning-ink); background: var(--se-color-warning-soft); }
.delivery-state--success { color: var(--se-color-success-ink); background: var(--se-color-success-soft); }
.delivery-state--error { color: var(--se-color-text-body); background: var(--se-color-danger-soft); }
</style>
