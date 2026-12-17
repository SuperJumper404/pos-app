<template>
  <div>
    <v-radio-group
      :value="saleUnit"
      label="Unité de vente"
      row
      :hint="unitHint"
      persistent-hint
      @change="$emit('update:saleUnit', $event)"
    >
      <v-radio label="À l’unité" value="unit" />
      <v-radio
        label="Au poids (kg)"
        value="kg"
        :disabled="hasSteps || !!weightRestriction"
      />
    </v-radio-group>
    <v-text-field
      :value="value"
      :label="byWeight ? 'Prix TTC au kilo' : 'Prix TTC'"
      :suffix="byWeight ? '€/kg' : '€'"
      type="number"
      step="0.01"
      :min="byWeight ? 0.01 : undefined"
      :rules="priceRules"
      required
      @input="$emit('input', $event)"
    />
  </div>
</template>

<script>
export default {
  props: {
    value: { type: [String, Number], required: true },
    saleUnit: { type: String, required: true },
    hasSteps: Boolean,
    weightRestriction: { type: String, default: '' },
  },
  computed: {
    byWeight() {
      return this.saleUnit === 'kg'
    },
    unitHint() {
      if (this.weightRestriction) return this.weightRestriction
      if (this.hasSteps) {
        return 'Retirez les étapes de personnalisation pour vendre au poids.'
      }
      return this.byWeight
        ? 'Vente en caisse uniquement, sans suivi du stock à l’unité ni personnalisation.'
        : ''
    },
    priceRules() {
      return this.byWeight
        ? [(v) => Number(v) >= 0.01 || 'Le prix au kilo doit être d’au moins 0,01 €.']
        : [(v) => !!v || 'Le prix du produit est requis']
    },
  },
}
</script>
