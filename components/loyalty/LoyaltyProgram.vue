<template>
  <section class="loyalty-program">
    <v-alert v-if="!isAdmin" type="warning" text>La gestion du programme est réservée à l’administrateur du restaurant.</v-alert>
    <template v-else>
      <v-alert v-if="loyalty.error" type="error" text>{{ loyalty.error }}<v-btn text @click="load">Réessayer</v-btn></v-alert>
      <v-skeleton-loader v-if="opening" type="heading, paragraph, actions" />
      <template v-else-if="draft">
        <v-form v-if="section === 'programme'" ref="programForm" :disabled="loyalty.busy" class="loyalty-program-editor" @submit.prevent="save">
          <div class="loyalty-program-bar se-panel">
            <div class="loyalty-program-heading">
              <h2>Programme de fidélité</h2>
              <v-switch
                v-model="draft.enabled"
                :label="draft.enabled ? 'Programme actif' : 'Programme désactivé'"
                :disabled="loyalty.busy"
                color="primary"
                dense
                hide-details
                class="loyalty-program-toggle"
              />
            </div>
            <div class="loyalty-program-actions">
              <span v-if="dirty" class="loyalty-program-muted">Modifications à enregistrer</span>
              <span v-else-if="saved" class="loyalty-program-saved" role="status">Programme enregistré.</span>
              <v-btn
                type="submit"
                color="primary"
                class="text-none loyalty-program-action"
                :loading="loyalty.busy"
                :disabled="loyalty.busy || !dirty"
              >Enregistrer le programme</v-btn>
            </div>
          </div>

          <div class="loyalty-program-grid">
            <section ref="pointsRules" class="loyalty-program-panel se-panel" aria-labelledby="loyalty-points-heading">
              <h3 id="loyalty-points-heading">Règles de points</h3>
              <div class="loyalty-rule-fields">
                <v-text-field
                  v-model="draft.name"
                  label="Nom du programme"
                  maxlength="120"
                  :rules="[required]"
                  outlined
                  dense
                  hide-details="auto"
                />
                <div class="loyalty-field-grid">
                  <v-text-field
                    v-model.number="draft.pointsPerEuro"
                    type="number"
                    min="0"
                    max="10000"
                    step="0.001"
                    label="Points par euro"
                    :rules="[validRate]"
                    outlined
                    dense
                    hide-details="auto"
                  />
                  <v-select
                    v-model="draft.rounding"
                    :items="roundings"
                    label="Arrondi des points"
                    outlined
                    dense
                    hide-details="auto"
                  />
                </div>

                <div v-if="examplePoints !== null" class="loyalty-program-example">
                  <v-icon small color="primary" aria-hidden="true">mdi-calculator-variant-outline</v-icon>
                  <span>Pour 10 € d’achat éligible, le client gagne <strong>{{ pointsLabel(examplePoints) }}</strong>.</span>
                </div>
              </div>

              <div class="loyalty-program-conditions">
                <v-checkbox
                  v-model="draft.includeTips"
                  label="Inclure les pourboires dans les points gagnés"
                  hide-details
                  class="mt-0"
                />
                <v-autocomplete
                  v-model="draft.excludedProductIds"
                  :items="catalog"
                  item-text="name"
                  item-value="id"
                  label="Produits exclus du calcul des points"
                  hint="Laissez vide pour inclure tous les produits."
                  persistent-hint
                  outlined
                  dense
                  multiple
                  chips
                  small-chips
                  deletable-chips
                />
                <p class="loyalty-program-muted">
                  Les points sont attribués au paiement, sur le montant après remises.
                </p>
                <p class="loyalty-program-muted mb-0">
                  Le coût en points d’un produit offert est déduit quand l’équipe accepte la demande.
                </p>
              </div>
            </section>

            <section class="loyalty-program-panel se-panel" aria-labelledby="loyalty-rewards-heading">
              <header class="loyalty-rewards-heading">
                <h3 id="loyalty-rewards-heading">Récompenses</h3>
                <v-btn
                  type="button"
                  outlined
                  color="primary"
                  class="text-none loyalty-program-action"
                  :disabled="loyalty.busy || draft.rewards.length >= 100"
                  @click="addReward"
                >
                  <v-icon small left>mdi-plus</v-icon>
                  Ajouter une récompense
                </v-btn>
              </header>

              <div v-if="!draft.rewards.length" class="loyalty-rewards-empty">
                <v-icon color="primary" aria-hidden="true">mdi-gift-outline</v-icon>
                <div>
                  <strong>Aucune récompense</strong>
                  <p class="loyalty-program-muted mb-0">Proposez un produit offert en échange de points.</p>
                </div>
              </div>

              <v-expansion-panels v-else v-model="expandedReward" accordion flat class="loyalty-rewards-list">
                <v-expansion-panel v-for="(reward, index) in draft.rewards" :key="reward.id" ref="rewardPanels">
                  <v-expansion-panel-header class="loyalty-reward-summary">
                    <div class="loyalty-reward-identity">
                      <strong>{{ (reward.name || '').trim() || 'Nouvelle récompense' }}</strong>
                      <span class="loyalty-program-muted">{{ rewardLabel(reward) }}</span>
                    </div>
                    <span v-if="positive(reward.points) === true" class="loyalty-reward-points">
                      {{ pointsLabel(reward.points) }}
                    </span>
                  </v-expansion-panel-header>
                  <v-expansion-panel-content eager class="loyalty-reward-content">
                    <div class="loyalty-reward-fields">
                      <v-text-field
                        v-model="reward.name"
                        label="Nom de la récompense"
                        :rules="[required]"
                        maxlength="120"
                        outlined
                        dense
                        hide-details="auto"
                      />
                      <div class="loyalty-field-grid">
                        <v-autocomplete
                          v-model="reward.productId"
                          :items="rewardProducts"
                          item-text="name"
                          item-value="id"
                          label="Produit offert"
                          :rules="[positive]"
                          outlined
                          dense
                          hide-details="auto"
                        />
                        <v-text-field
                          v-model.number="reward.points"
                          type="number"
                          min="1"
                          label="Coût en points"
                          :rules="[positive]"
                          outlined
                          dense
                          hide-details="auto"
                        />
                      </div>
                      <div class="loyalty-field-grid">
                        <v-text-field
                          v-model.number="reward.minPaidCents"
                          type="number"
                          min="0"
                          label="Minimum de commande (centimes)"
                          :rules="[nonnegative]"
                          outlined
                          dense
                          hide-details="auto"
                        />
                        <v-text-field
                          :value="reward.expiresAt ? reward.expiresAt.slice(0, 10) : ''"
                          type="date"
                          label="Date de fin (facultative)"
                          outlined
                          dense
                          hide-details="auto"
                          @input="reward.expiresAt = $event ? `${$event}T23:59:59Z` : null"
                        />
                      </div>
                      <v-textarea
                        v-model="reward.conditions"
                        rows="2"
                        label="Conditions affichées au client"
                        maxlength="1000"
                        outlined
                        dense
                        hide-details="auto"
                      />
                    </div>
                    <v-btn
                      type="button"
                      text
                      color="error"
                      class="text-none loyalty-reward-remove"
                      :disabled="loyalty.busy"
                      @click="removeReward(index)"
                    >
                      <v-icon small left>mdi-delete-outline</v-icon>
                      Supprimer la récompense
                    </v-btn>
                  </v-expansion-panel-content>
                </v-expansion-panel>
              </v-expansion-panels>
            </section>
          </div>
        </v-form>
        <LoyaltyCardEditor v-else-if="section === 'wallet'" :program="draft" @saved="draft = productProgramDraft($event)" />
        <LoyaltyCampaigns v-else-if="section === 'notifications'" :recipient="recipient" @clear-recipient="$emit('clear-recipient')" />
      </template>
      <v-alert v-else-if="!loyalty.error" type="info" text>Le programme n’a pas pu être chargé. <v-btn text class="text-none" :disabled="loyalty.busy" @click="load">Réessayer</v-btn></v-alert>
    </template>
  </section>
</template>
<script>
import LoyaltyCardEditor from '@/components/loyalty/LoyaltyCardEditor.vue'
import LoyaltyCampaigns from '@/components/loyalty/LoyaltyCampaigns.vue'
const { isDeliveryAdmin } = require('@/helpers/staffRoles')
const frenchNumber = new Intl.NumberFormat('fr-FR')
const roundPoints = { floor: Math.floor, nearest: Math.round, ceil: Math.ceil }
const programSnapshot = draft => JSON.stringify([
  draft.enabled, draft.name, draft.pointsPerEuro, draft.rounding,
  draft.includeTips, draft.excludedProductIds, draft.rewards,
])

export default {
  components: { LoyaltyCardEditor, LoyaltyCampaigns },
  props: {
    section: { type: String, default: 'programme' },
    recipient: { type: Object, default: null },
  },
  data: () => ({
    opening: true,
    draft: null,
    saved: false,
    savedDraft: '',
    expandedReward: undefined,
    loadingVersion: 0,
    roundings: [
      { text: 'À l’entier inférieur', value: 'floor' },
      { text: 'À l’entier le plus proche', value: 'nearest' },
      { text: 'À l’entier supérieur', value: 'ceil' },
    ],
  }),
  computed: {
    loyalty() { return this.$store.state.loyalty },
    isAdmin() { return isDeliveryAdmin(this.$store.state.users.user) },
    catalog() {
      return (this.$store.state.products.dataProduct || []).map(product => ({
        id: Number(product.id), name: product.name, sale_unit: product.sale_unit,
      }))
    },
    rewardProducts() { return this.catalog.filter(product => product.sale_unit !== 'kg') },
    staffScope() { const user = this.$store.state.users.user; return JSON.stringify([user.id, user.shopid, user.access, user.module_permissions, user.session_subject]) },
    dirty() { return this.draft && programSnapshot(this.draft) !== this.savedDraft },
    examplePoints() {
      if (!this.draft?.enabled) return null
      const { pointsPerEuro, rounding } = this.draft
      if (this.validRate(pointsPerEuro) !== true || !roundPoints[rounding]) return null
      return roundPoints[rounding](Math.round(pointsPerEuro * 1000) / 100)
    },
  },
  watch: {
    staffScope() { this.$store.dispatch('loyalty/reset'); this.draft = null; this.load() },
  },
  mounted() { this.load() },
  activated() { if (!this.draft && !this.loyalty.busy) return this.load() },
  beforeDestroy() { this.loadingVersion++; this.$store.dispatch('loyalty/reset') },
  methods: {
    required(value) { return typeof value === 'string' && !!value.trim() || 'Champ obligatoire' },
    nonnegative(value) { return Number.isSafeInteger(value) && value >= 0 || 'Saisissez un entier positif ou nul' },
    positive(value) { return Number.isSafeInteger(value) && value > 0 || 'Saisissez un entier supérieur à zéro' },
    validRate(value) {
      return Number.isFinite(value) && value >= 0 && value <= 10000 && Math.round(value * 1000) / 1000 === value
        || 'Saisissez de 0 à 10 000, avec trois décimales au maximum'
    },
    pointsLabel(value) {
      return `${frenchNumber.format(value)} ${value < 2 ? 'point' : 'points'}`
    },
    rewardLabel(reward) {
      return this.catalog.find(product => product.id === reward.productId)?.name || 'Produit offert'
    },
    productProgramDraft(program) {
      const draft = JSON.parse(JSON.stringify(program))
      draft.rewards = (draft.rewards || []).filter(reward => reward.type === 'product')
      return draft
    },
    async load() {
      if (!this.isAdmin) { this.opening = false; return }
      const version = ++this.loadingVersion
      this.opening = true
      const result = await this.$store.dispatch('loyalty/loadProgram')
      if (version !== this.loadingVersion || this._isDestroyed) return
      if (result) {
        this.draft = this.productProgramDraft(result)
        this.savedDraft = programSnapshot(this.draft)
        this.saved = false
        this.expandedReward = undefined
      }
      if (result && !this._isDestroyed) {
        try { await this.$store.dispatch('products/getProducts') } catch (_) { /* Program settings remain editable if the catalogue is unavailable. */ }
      }
      if (version === this.loadingVersion && !this._isDestroyed) this.opening = false
    },
    addReward() {
      const index = this.draft.rewards.length
      this.draft.rewards.push({
        id: `reward_${Date.now()}_${index}`, name: '', type: 'product', points: 1, value: 0,
        productId: null, minPaidCents: 0, expiresAt: null, stackable: false, conditions: '',
      })
      this.expandedReward = index
    },
    removeReward(index) {
      this.draft.rewards.splice(index, 1)
      this.expandedReward = undefined
    },
    async revealInvalidField() {
      const invalid = element => element?.querySelector('.v-input.error--text input, .v-input.error--text textarea')
      await this.$nextTick()
      const pointsField = invalid(this.$refs.pointsRules)
      if (pointsField) {
        pointsField.focus()
        return
      }
      const index = this.$refs.rewardPanels?.findIndex(panel => invalid(panel.$el))
      if (index >= 0) {
        this.expandedReward = index
        await this.$nextTick()
        invalid(this.$refs.rewardPanels?.[index]?.$el)?.focus()
      }
    },
    async save() {
      if (this.loyalty.busy || !this.dirty) return
      this.saved = false
      if (!this.$refs.programForm.validate()) {
        await this.revealInvalidField()
        return
      }
      const result = await this.$store.dispatch('loyalty/saveProgram', this.productProgramDraft(this.draft))
      if (result && !this._isDestroyed) {
        this.draft = this.productProgramDraft(result)
        this.savedDraft = programSnapshot(this.draft)
        this.saved = true
      }
    },
  },
}
</script>
<style scoped>
.loyalty-program-editor {
  container-type: inline-size;
}

.loyalty-program-grid,
.loyalty-program-bar {
  max-width: 1320px;
}

.loyalty-program-bar,
.loyalty-program-panel {
  min-width: 0;
  padding: clamp(var(--se-space-4), 2cqi, var(--se-space-6));
  border-radius: var(--se-radius-lg);
}

.loyalty-program-bar,
.loyalty-program-heading,
.loyalty-program-actions,
.loyalty-rewards-heading {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--se-space-3);
}

.loyalty-program-bar,
.loyalty-rewards-heading {
  justify-content: space-between;
}

.loyalty-program-bar {
  position: sticky;
  top: 64px;
  z-index: 1;
  margin-bottom: var(--se-space-4);
}

.loyalty-program-heading h2,
.loyalty-program-panel h3 {
  color: var(--se-color-text);
  font-weight: var(--se-weight-semibold);
  letter-spacing: -.025em;
  line-height: 1.35;
}

.loyalty-program-heading h2 {
  font-size: var(--se-font-title);
}

.loyalty-program-panel h3 {
  font-size: var(--se-font-title-sm);
}

.loyalty-program-toggle {
  margin: 0;
  padding: 0;
}

.loyalty-program-action {
  min-height: var(--se-touch-target);
  letter-spacing: normal;
}

.loyalty-program-grid {
  display: grid;
  grid-template-columns: minmax(0, 5fr) minmax(0, 7fr);
  align-items: start;
  gap: var(--se-space-4);
}

.loyalty-rule-fields,
.loyalty-program-conditions,
.loyalty-reward-fields {
  display: grid;
  gap: var(--se-space-3);
}

.loyalty-rule-fields,
.loyalty-program-conditions {
  margin-top: var(--se-space-4);
}

.loyalty-program-conditions {
  border-top: 1px solid var(--se-color-border-soft);
  padding-top: var(--se-space-4);
}

.loyalty-program-conditions p {
  margin: 0;
}

.loyalty-field-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 190px), 1fr));
  gap: var(--se-space-3);
}

.loyalty-program-muted,
.loyalty-program-saved,
.loyalty-program-example {
  font-size: var(--se-font-small);
  line-height: 1.5;
}

.loyalty-program-muted {
  color: var(--se-color-text-muted);
}

.loyalty-program-saved {
  color: var(--se-color-success-ink);
}

.loyalty-program-example,
.loyalty-rewards-empty {
  display: flex;
  align-items: flex-start;
  gap: var(--se-space-3);
  padding: var(--se-space-3);
  border-radius: var(--se-radius-md);
}

.loyalty-program-example {
  color: var(--se-color-text-body);
  background: var(--se-color-primary-soft);
}

.loyalty-rewards-empty {
  margin-top: var(--se-space-4);
  background: var(--se-color-surface-muted);
}

.loyalty-rewards-list {
  margin-top: var(--se-space-3);
  border-top: 1px solid var(--se-color-border-soft);
}

.loyalty-rewards-list .v-expansion-panel {
  min-width: 0;
}

.loyalty-rewards-list .v-expansion-panel + .v-expansion-panel {
  border-top: 1px solid var(--se-color-border-soft);
}

.loyalty-reward-summary {
  display: flex;
  align-items: center;
  gap: var(--se-space-3);
  min-height: 64px;
  padding: var(--se-space-3) 0;
}

.loyalty-reward-summary:focus-visible {
  outline: 2px solid var(--se-color-primary);
  outline-offset: -2px;
}

.loyalty-reward-summary .loyalty-reward-identity {
  display: grid;
  flex: 1 1 auto;
  min-width: 0;
  gap: var(--se-space-1);
  overflow-wrap: anywhere;
}

.loyalty-reward-summary .loyalty-reward-points {
  flex: none;
  padding: var(--se-space-1) var(--se-space-2);
  border-radius: var(--se-radius-pill);
  background: var(--se-color-primary-soft);
  color: var(--se-color-primary-hover);
  font-size: var(--se-font-meta);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.loyalty-reward-content ::v-deep .v-expansion-panel-content__wrap {
  padding: var(--se-space-2) 0 var(--se-space-4);
}

.loyalty-reward-remove {
  margin-top: var(--se-space-2);
}

@container (max-width: 800px) {
  .loyalty-program-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .loyalty-program-bar {
    position: static;
  }
}
</style>
