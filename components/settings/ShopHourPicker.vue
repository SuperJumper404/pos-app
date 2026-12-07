<template>
  <v-menu
    v-model="open"
    :close-on-content-click="false"
    offset-y
  >
    <template #activator="{ on, attrs }">
      <v-btn
        v-bind="attrs"
        :aria-label="formattedTime ? label + ' ' + formattedTime : label"
        outlined
        small
        class="shop-hour-button text-none"
        v-on="on"
      >
        <v-icon left small>mdi-clock-outline</v-icon>
        {{ label }} {{ formattedTime || '––:––' }}
      </v-btn>
    </template>

    <v-card min-width="252" class="pa-3">
      <div class="shop-hour-selects">
        <v-select
          v-model="hour"
          :items="hourOptions"
          label="Heure"
          dense
          outlined
          hide-details
          @change="setHour"
        />
        <v-select
          v-model="minute"
          :items="minuteOptions"
          :disabled="hour === '24'"
          label="Minutes"
          dense
          outlined
          hide-details
        />
      </div>
      <v-card-actions class="justify-end pa-0 mt-2">
        <v-btn text small class="text-none" @click="open = false">
          Annuler
        </v-btn>
        <v-btn
          small
          color="primary"
          class="text-none"
          :disabled="!hour"
          @click="applyTime"
        >
          Valider
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-menu>
</template>

<script>
const { formatShopTime } = require('@/helpers/shopHours')

const hours = Array.from({ length: 24 }, (_, hour) => String(hour).padStart(2, '0'))
const minutes = Array.from({ length: 60 }, (_, minute) => String(minute).padStart(2, '0'))

export default {
  props: {
    value: { type: [Number, String], default: '' },
    label: { type: String, required: true },
    allowMidnight: { type: Boolean, default: false },
  },
  data: () => ({
    open: false,
    hour: null,
    minute: '00',
    minuteOptions: minutes,
  }),
  computed: {
    formattedTime() {
      return formatShopTime(this.value)
    },
    hourOptions() {
      return this.allowMidnight
        ? [...hours, { text: '24 (minuit)', value: '24' }]
        : hours
    },
  },
  watch: {
    open(isOpen) {
      if (!isOpen) return

      const [hour, minute] = this.formattedTime.split(':')
      this.hour = hour || null
      this.minute = minute || '00'
    },
  },
  methods: {
    setHour(hour) {
      if (hour === '24') this.minute = '00'
    },
    applyTime() {
      this.$emit('input', `${this.hour}:${this.minute}`)
      this.open = false
    },
  },
}
</script>

<style scoped>
.shop-hour-button {
  font-variant-numeric: tabular-nums;
  letter-spacing: normal;
}

.shop-hour-selects {
  display: grid;
  gap: 8px;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
</style>
