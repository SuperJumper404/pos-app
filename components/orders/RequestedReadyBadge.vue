<template>
  <v-chip v-if="formattedTime" small label outlined color="primary">
    <v-icon small left>mdi-clock-outline</v-icon>
    Prête à {{ formattedTime }}
  </v-chip>
</template>

<script>
export default {
  props: {
    value: { type: String, default: null },
  },
  computed: {
    formattedTime() {
      const match = /^(\d{2}):([0-5]\d)(?::[0-5]\d)?$/.exec(this.value || '')
      return match && Number(match[1]) < 24 ? Number(match[1]) + ' h ' + match[2] : null
    },
  },
}
</script>
