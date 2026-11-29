<template>
  <div v-if="phone" class="order-contact-phone">
    <span class="order-contact-phone__label">Téléphone</span>
    <a v-if="dialNumber" :href="`tel:${dialNumber}`">{{ phone }}</a>
    <span v-else>{{ phone }}</span>
  </div>
</template>

<script>
const { completePhone } = require('@/helpers/clientPhone')

export default {
  props: { order: { type: Object, default: null } },
  computed: {
    phone() {
      const { authenticated, users } = this.$store.state
      const user = users?.user
      const shopId = Number(user?.shopid)
      if (authenticated === false || user?.session_subject !== 'staff' || user.access == null ||
        ![0, 1, 4, 5].includes(Number(user.access)) || !Number.isInteger(shopId) || shopId < 1 ||
        shopId !== Number(this.order?.shopid)) return ''

      const number = String(this.order.phone ?? '').trim()
      const profile = this.order.clientProfile?.customer
      return number || (Number(profile?.shopId) === shopId ? String(profile.phone ?? '').trim() : '')
    },
    dialNumber() { return completePhone(this.phone) },
  },
}
</script>

<style scoped>
.order-contact-phone {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 6px;
  font-size: 0.875rem;
  overflow-wrap: anywhere;
}
.order-contact-phone__label { color: var(--se-color-text-muted); }
.order-contact-phone a { color: var(--se-color-primary-hover); text-decoration: underline; }
</style>
