<template>
  <div class="step-default-order-actions">
    <v-btn
      outlined
      color="primary"
      class="text-none"
      :disabled="disabled || !steps.length"
      @click="openDefaultOrder"
    >
      <v-icon left>mdi-sort</v-icon>
      Ordre par défaut
    </v-btn>
    <v-btn
      outlined
      color="primary"
      class="text-none"
      :disabled="disabled || !steps.length || !productsForDefaultOrder.length"
      @click="openApplyOrder"
    >
      <v-icon left>mdi-package-variant</v-icon>
      Appliquer aux produits…
    </v-btn>

    <v-dialog
      v-model="defaultOrderDialog"
      max-width="560"
      :persistent="savingOrder"
      scrollable
      aria-labelledby="default-step-order-title"
    >
      <v-card class="se-modal">
        <v-card-title id="default-step-order-title" class="se-modal-title">
          Ordre par défaut des étapes
        </v-card-title>
        <v-card-text>
          <p>Glissez les étapes ou utilisez les flèches pour les déplacer.</p>
          <ol class="step-default-order-list">
            <li
              v-for="(step, index) in orderDraft"
              :key="step.id"
              class="step-default-order-row"
              :class="{ 'step-default-order-row--dragging': draggedStepId === step.id }"
              @dragover.prevent
              @drop.prevent="dropDefaultStep(step.id)"
            >
              <span
                class="step-default-order-handle"
                :draggable="!savingOrder"
                aria-hidden="true"
                @dragstart="startDefaultStepDrag(step.id, $event)"
                @dragend="draggedStepId = null"
              >
                <v-icon small>mdi-drag</v-icon>
              </span>
              <span class="step-default-order-position">{{ index + 1 }}</span>
              <span class="step-default-order-name">{{ step.name }}</span>
              <v-chip v-if="!step.active" x-small class="mr-1">Inactive</v-chip>
              <v-btn
                icon
                small
                :aria-label="`Monter ${step.name}`"
                :disabled="savingOrder || index === 0"
                @click="moveDefaultStep(index, -1)"
              >
                <v-icon small>mdi-arrow-up</v-icon>
              </v-btn>
              <v-btn
                icon
                small
                :aria-label="`Descendre ${step.name}`"
                :disabled="savingOrder || index === orderDraft.length - 1"
                @click="moveDefaultStep(index, 1)"
              >
                <v-icon small>mdi-arrow-down</v-icon>
              </v-btn>
            </li>
          </ol>
          <v-alert v-if="orderError" dense text type="error" class="mt-4 mb-0">
            {{ orderError }}
          </v-alert>
        </v-card-text>
        <v-card-actions class="se-modal-actions">
          <v-spacer />
          <v-btn
            class="se-modal-action se-modal-action--secondary text-none"
            :disabled="savingOrder"
            @click="defaultOrderDialog = false"
          >
            Annuler
          </v-btn>
          <v-btn
            color="primary"
            class="se-modal-action se-modal-action--primary text-none"
            :disabled="!orderChanged"
            :loading="savingOrder"
            @click="saveDefaultOrder"
          >
            Enregistrer l’ordre
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog
      v-model="applyOrderDialog"
      max-width="560"
      :persistent="applyingOrder"
      aria-labelledby="apply-step-order-title"
    >
      <v-card class="se-modal">
        <v-card-title id="apply-step-order-title" class="se-modal-title">
          Appliquer l’ordre par défaut
        </v-card-title>
        <v-card-text>
          <p>Les produits sélectionnés suivront l’ordre par défaut et ses prochaines modifications.</p>
          <v-autocomplete
            v-model="productIds"
            :items="productsForDefaultOrder"
            item-text="name"
            item-value="id"
            label="Produits"
            no-data-text="Aucun produit trouvé"
            multiple
            chips
            deletable-chips
            clearable
            outlined
            dense
            :disabled="applyingOrder"
          />
          <v-alert v-if="applyOrderError" dense text type="error" class="mb-0">
            {{ applyOrderError }}
          </v-alert>
        </v-card-text>
        <v-card-actions class="se-modal-actions">
          <v-spacer />
          <v-btn
            class="se-modal-action se-modal-action--secondary text-none"
            :disabled="applyingOrder"
            @click="applyOrderDialog = false"
          >
            Annuler
          </v-btn>
          <v-btn
            color="primary"
            class="se-modal-action se-modal-action--primary text-none"
            :disabled="!productIds.length"
            :loading="applyingOrder"
            @click="applyDefaultOrder"
          >
            Appliquer ({{ productIds.length }})
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<script>
import { sortDefaultSteps } from '@/helpers/customizationStepOrder'

export default {
  name: 'StepDefaultOrderActions',
  props: {
    steps: { type: Array, default: () => [] },
    products: { type: Array, default: () => [] },
    disabled: { type: Boolean, default: false },
  },
  data() {
    return {
      defaultOrderDialog: false,
      orderDraft: [],
      draggedStepId: null,
      savingOrder: false,
      orderError: '',
      applyOrderDialog: false,
      productIds: [],
      applyingOrder: false,
      applyOrderError: '',
    }
  },
  computed: {
    orderedSteps() {
      return sortDefaultSteps(this.steps)
    },
    orderChanged() {
      return this.orderDraft.length !== this.orderedSteps.length ||
        this.orderDraft.some(({ id }, index) => id !== this.orderedSteps[index]?.id)
    },
    productsForDefaultOrder() {
      return this.products.filter((product) =>
        ![true, 1, '1'].includes(product.archived) &&
        product.customization_order_mode !== 'default'
      )
    },
  },
  methods: {
    openDefaultOrder() {
      this.orderDraft = [...this.orderedSteps]
      this.draggedStepId = null
      this.orderError = ''
      this.defaultOrderDialog = true
    },
    reorderDefaultSteps(from, to) {
      if (
        this.savingOrder || from === to ||
        from < 0 || from >= this.orderDraft.length ||
        to < 0 || to >= this.orderDraft.length
      ) return

      const [step] = this.orderDraft.splice(from, 1)
      this.orderDraft.splice(to, 0, step)
    },
    moveDefaultStep(index, direction) {
      this.reorderDefaultSteps(index, index + direction)
    },
    startDefaultStepDrag(id, event) {
      if (this.savingOrder) return
      this.draggedStepId = id
      if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = 'move'
        event.dataTransfer.setData('text/plain', String(id))
      }
    },
    dropDefaultStep(targetId) {
      const from = this.orderDraft.findIndex(({ id }) => id === this.draggedStepId)
      const to = this.orderDraft.findIndex(({ id }) => id === targetId)
      this.draggedStepId = null
      this.reorderDefaultSteps(from, to)
    },
    async saveDefaultOrder() {
      if (this.savingOrder || !this.orderChanged) return
      this.savingOrder = true
      this.orderError = ''
      try {
        const saved = await this.$store.dispatch(
          'customizations/saveDefaultOrder',
          this.orderDraft.map(({ id }) => id)
        )
        if (saved) this.defaultOrderDialog = false
        else this.orderError = this.$store.get('customizations/message')
      } finally {
        this.savingOrder = false
      }
    },
    openApplyOrder() {
      this.productIds = []
      this.applyOrderError = ''
      this.applyOrderDialog = true
    },
    async applyDefaultOrder() {
      if (this.applyingOrder || !this.productIds.length) return
      this.applyingOrder = true
      this.applyOrderError = ''
      try {
        const saved = await this.$store.dispatch('customizations/applyDefaultOrder', [...this.productIds])
        if (saved) this.applyOrderDialog = false
        else this.applyOrderError = this.$store.get('customizations/message')
      } finally {
        this.applyingOrder = false
      }
    },
  },
}
</script>

<style scoped>
.step-default-order-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.step-default-order-list {
  list-style: none;
  padding: 0;
}

.step-default-order-row {
  align-items: center;
  border-bottom: 1px solid var(--se-color-border-soft);
  display: flex;
  gap: 8px;
  min-height: 44px;
}

.step-default-order-row--dragging {
  opacity: 0.55;
}

.step-default-order-handle {
  cursor: grab;
  display: inline-flex;
  padding: 6px;
}

.step-default-order-position {
  color: var(--se-color-text-muted);
  font-variant-numeric: tabular-nums;
  min-width: 1.5rem;
}

.step-default-order-name {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}
</style>
