<template>
  <ProductCustomizationWizard
    v-if="linkedEditor"
    :product="linkedEditor.product"
    :value="linkedEditor.selectedIds"
    :linked-choice-configurations="linkedEditor.configurations"
    :parent-product-name="product.name || 'Produit parent'"
    @confirm="confirmLinkedChoice"
    @cancel="cancelLinkedChoice"
  />
  <v-card v-else class="customization-wizard">
    <v-card-title class="customization-wizard__header d-flex align-center se-modal-title">
      <div class="se-modal-title__copy">
        <div v-if="parentProductName" class="text-caption grey--text">{{ parentProductName }}</div>
        <div class="se-modal-title__text">{{ product.name || 'Personnalisation' }}</div>
        <div v-if="!isProductOnly && !isSummary" class="text-caption grey--text">
          Étape {{ currentStepNumber }} / {{ visibleStepCount }}
        </div>
        <div v-else-if="!isProductOnly" class="text-caption grey--text">Résumé</div>
      </div>
      <v-spacer></v-spacer>
      <div class="se-modal-title__meta text-right mr-2">
        <div class="text-caption grey--text">{{ priceLabel }}</div>
        <div class="font-weight-bold primary--text">
          {{ formatCurrency(previewUnitPrice) }}
        </div>
      </div>
      <v-btn icon :aria-label="parentProductName ? 'Revenir au produit parent' : 'Fermer'" @click="cancel">
        <v-icon>mdi-close</v-icon>
      </v-btn>
    </v-card-title>

    <v-progress-linear
      v-if="!isProductOnly"
      :value="progressValue"
      color="primary"
      height="6"
    ></v-progress-linear>

    <v-card-text
      v-if="!isProductOnly || showProductIntroduction"
      class="customization-wizard__body"
    >
      <section
        v-if="showProductIntroduction"
        aria-label="Présentation du produit"
        class="customization-wizard__product"
        :class="{ 'customization-wizard__product--standalone': isProductOnly }"
      >
        <v-img
          v-if="productImage"
          :src="productImage"
          :alt="product.name || 'Produit'"
          contain
          class="customization-wizard__product-image"
        />
        <div v-if="productDescription" class="customization-wizard__product-copy">
          <p class="customization-wizard__description">{{ displayedDescription }}</p>
          <v-btn
            v-if="descriptionCanExpand"
            text
            color="primary"
            class="customization-wizard__description-toggle text-none px-0"
            :aria-expanded="String(descriptionExpanded)"
            @click="descriptionExpanded = !descriptionExpanded"
          >
            {{ descriptionExpanded ? 'Voir moins' : 'Voir plus' }}
          </v-btn>
        </div>
      </section>

      <template v-if="currentStep && !isSummary">
        <h2 class="se-modal-section-title mb-1">{{ currentStep.name || 'Étape' }}</h2>
        <p v-if="currentStep.description" class="grey--text mb-2">
          {{ currentStep.description }}
        </p>
        <p class="text-body-2 mb-4">
          {{ selectionInstruction }}
          <span v-if="repeatCurrentStep" class="d-block mt-1" aria-live="polite">
            {{ selectedForCurrentStep.length }} / {{ maximumChoices }} choix sélectionnés
          </span>
        </p>

        <v-alert
          v-if="blockingExplanation"
          type="warning"
          text
          prominent
          class="mb-4"
        >
          {{ blockingExplanation }}
        </v-alert>

        <div class="customization-wizard__choice-grid">
          <div
            v-for="choice in currentStepChoices"
            :key="choice.product_step_choice_id"
            class="customization-wizard__choice"
          >
            <CustomizationChoiceCard
              :choice="choice"
              :selected="isChoiceSelected(choice)"
              :repeatable="repeatCurrentStep"
              :quantity="repeatCurrentStep ? choiceQuantity(choice) : 0"
              :can-add="selectedForCurrentStep.length < maximumChoices"
              @toggle="toggleChoice"
              @change-quantity="changeChoiceQuantity"
            />
            <template v-if="hasLinkedOptions(choice) && choiceQuantity(choice) > 0">
              <v-btn
                v-if="choiceQuantity(choice) === 1"
                text
                small
                color="primary"
                class="text-none align-self-center mt-1"
                @click="openLinkedChoice(choice, 0)"
              >
                Modifier les options
              </v-btn>
              <v-menu v-else offset-y>
                <template #activator="{ on, attrs }">
                  <v-btn
                    text
                    small
                    color="primary"
                    class="text-none align-self-center mt-1"
                    v-bind="attrs"
                    v-on="on"
                  >
                    Modifier les options
                    <v-icon small right>mdi-chevron-down</v-icon>
                  </v-btn>
                </template>
                <v-list dense>
                  <v-list-item
                    v-for="portion in choiceQuantity(choice)"
                    :key="portion"
                    @click="openLinkedChoice(choice, portion - 1)"
                  >
                    <v-list-item-title>Portion {{ portion }}</v-list-item-title>
                  </v-list-item>
                </v-list>
              </v-menu>
            </template>
          </div>
        </div>
      </template>

      <template v-else-if="!isProductOnly">
        <h2 class="se-modal-section-title mb-4">Votre sélection</h2>
        <CustomizationSummary
          :groups="summaryGroups"
          :unit-price="previewUnitPrice"
          :total-label="parentProductName ? 'Suppléments' : 'Total'"
          editable
          show-total
          @edit="openStep"
        />
      </template>
    </v-card-text>

    <v-divider></v-divider>
    <v-card-actions class="customization-wizard__footer pa-4">
      <v-btn text class="text-none" @click="goBack">
        <v-icon left>mdi-arrow-left</v-icon>
        {{ backButtonLabel }}
      </v-btn>
      <v-spacer></v-spacer>
      <v-btn
        v-if="!isSummary"
        color="primary"
        class="text-none"
        :disabled="continueDisabled"
        @click="goForward"
      >
        Continuer
        <v-icon right>mdi-arrow-right</v-icon>
      </v-btn>
      <v-btn
        v-else
        color="success"
        class="text-none"
        :disabled="!allStepsValid"
        @click="confirmCustomization"
      >
        {{ parentProductName ? 'Valider les options' : 'Ajouter au panier' }}
        <v-icon right>{{ parentProductName ? 'mdi-check' : 'mdi-cart-plus' }}</v-icon>
      </v-btn>
    </v-card-actions>
  </v-card>
</template>

<script>
import CustomizationChoiceCard from '@/components/products/CustomizationChoiceCard'
import CustomizationSummary from '@/components/products/CustomizationSummary'
import { parsePrice, roundPrice } from '@/helpers/price-functions'
import {
  calculatePreviewUnitPrice,
  findStepIndexById,
  groupCustomizationSelections,
  nextVisibleStepIndex,
  normalizeSelectedChoiceIds,
  selectedChoicesForSteps,
  validateStep,
} from '@/helpers/customizations'

const isActive = (value) => ![false, 0, '0', 'false'].includes(value)
const isChoiceAvailable = (choice) =>
  Boolean(
    choice && isActive(choice.active) &&
    (choice.choice_type !== 'linked_product' || choice.available !== false)
  )

const linkedSteps = (choice) =>
  choice?.choice_type === 'linked_product' &&
  Array.isArray(choice.linked_product_customization_steps)
    ? choice.linked_product_customization_steps
    : []

const configurationsForChoice = (configurations, choiceId) =>
  (configurations || []).filter((entry) => Number(entry.choice_id) === choiceId)

const configuredChoices = (steps, ids, configurations) => {
  const occurrenceById = new Map()
  const configurationsById = new Map()
  for (const configuration of configurations || []) {
    const id = Number(configuration.choice_id)
    if (!configurationsById.has(id)) configurationsById.set(id, [])
    configurationsById.get(id).push(configuration)
  }
  return selectedChoicesForSteps(steps, ids).map(({ step, choice }) => {
    const id = Number(choice.product_step_choice_id)
    const occurrence = occurrenceById.get(id) || 0
    occurrenceById.set(id, occurrence + 1)
    return {
      step,
      choice,
      occurrence,
      configuration: configurationsById.get(id)?.[occurrence],
    }
  })
}

const linkedConfigurationValid = (choice, configuration) => {
  const steps = linkedSteps(choice)
  const ids = normalizeSelectedChoiceIds(configuration?.selected_product_step_choice_ids)
  if (!steps.length) return ids.length === 0

  const entries = configuredChoices(steps, ids, configuration?.linked_choice_configurations)
  if (entries.length !== ids.length || entries.some((entry) =>
    !isActive(entry.step.active) || !isChoiceAvailable(entry.choice) ||
    !linkedConfigurationValid(entry.choice, entry.configuration)
  )) return false

  return steps.filter((step) => isActive(step.active)).every((step) => {
    const stepIds = entries
      .filter((entry) => entry.step === step)
      .map((entry) => entry.choice.product_step_choice_id)
    return validateStep(step, stepIds).valid
  })
}

const selectionRows = (steps, ids, configurations, parentPath = []) =>
  configuredChoices(steps, ids, configurations).flatMap(({ step, choice, configuration }, index) => {
    const path = [...parentPath, index]
    const { linked_product_customization_steps: linked, ...option } = choice
    const row = {
      ...option,
      product_step_choice_id: Number(choice.product_step_choice_id),
      product_step_id: step.product_step_id,
      step_id: step.step_id,
      step_name: step.name || 'Personnalisation',
      step_position: Number(step.position || 0),
      choice_name: choice.choice_name || choice.name || 'Choix',
      choice_position: Number(choice.position || 0),
      ...(parentPath.length > 0 || configurations?.length ? { selection_path: path } : {}),
    }
    if (!configuration || !Array.isArray(linked)) return [row]
    return [
      row,
      ...selectionRows(
        linked,
        configuration.selected_product_step_choice_ids,
        configuration.linked_choice_configurations,
        path
      ),
    ]
  })

const configurationsForSelectedChoices = (configurations, ids) => {
  const quantities = new Map()
  for (const id of ids) quantities.set(id, (quantities.get(id) || 0) + 1)
  return (configurations || []).filter((configuration) => {
    const id = Number(configuration.choice_id)
    const quantity = quantities.get(id) || 0
    if (!quantity) return false
    quantities.set(id, quantity - 1)
    return true
  })
}

export default {
  name: 'ProductCustomizationWizard',
  components: {
    CustomizationChoiceCard,
    CustomizationSummary,
  },
  props: {
    product: {
      type: Object,
      required: true,
    },
    value: {
      type: Array,
      default: () => [],
    },
    linkedChoiceConfigurations: {
      type: Array,
      default: () => [],
    },
    parentProductName: {
      type: String,
      default: '',
    },
    initialStepId: {
      type: [Number, String],
      default: null,
    },
    showProductDetails: {
      type: Boolean,
      default: false,
    },
    productImage: {
      type: String,
      default: '',
    },
  },
  data() {
    return {
      selectedChoiceIds: [],
      selectedLinkedConfigurations: [],
      linkedEditor: null,
      currentStepIndex: 0,
      descriptionExpanded: false,
    }
  },
  computed: {
    productDescription() {
      return String(this.product.description || '').trim()
    },
    descriptionCanExpand() {
      return this.productDescription.length > 200
    },
    displayedDescription() {
      if (this.descriptionExpanded || !this.descriptionCanExpand) {
        return this.productDescription
      }
      return `${this.productDescription.slice(0, 200).trim()}…`
    },
    isProductOnly() {
      return this.showProductDetails && this.visibleStepCount === 0
    },
    showProductIntroduction() {
      return (
        this.showProductDetails &&
        Boolean(this.productDescription || this.productImage) &&
        (this.isProductOnly || (!this.isSummary && this.currentStepNumber === 1))
      )
    },
    summaryGroups() {
      return groupCustomizationSelections(this.selections)
    },
    steps() {
      return [...(this.product.customization_steps || [])].sort(
        (left, right) =>
          Number(left.position || 0) - Number(right.position || 0)
      )
    },
    visibleStepIndexes() {
      const indexes = []
      let index = nextVisibleStepIndex(this.steps, -1)
      while (index < this.steps.length) {
        indexes.push(index)
        index = nextVisibleStepIndex(this.steps, index)
      }
      return indexes
    },
    visibleStepCount() {
      return this.visibleStepIndexes.length
    },
    isSummary() {
      return this.currentStepIndex >= this.steps.length
    },
    currentStep() {
      return this.isSummary ? null : this.steps[this.currentStepIndex] || null
    },
    currentStepNumber() {
      if (this.isSummary) return this.visibleStepCount
      const visibleIndex = this.visibleStepIndexes.indexOf(
        this.currentStepIndex
      )
      return visibleIndex < 0 ? 1 : visibleIndex + 1
    },
    progressValue() {
      if (this.isSummary || this.visibleStepCount === 0) return 100
      return (this.currentStepNumber / this.visibleStepCount) * 100
    },
    priceLabel() {
      if (this.parentProductName) return 'Suppléments'
      return this.isProductOnly ? 'Prix' : 'Prix actuel'
    },
    backButtonLabel() {
      if (this.isProductOnly || (this.currentStepNumber <= 1 && !this.isSummary)) {
        return this.parentProductName ? 'Retour au produit parent' : 'Annuler'
      }
      return 'Retour'
    },
    currentStepChoices() {
      return this.currentStep
        ? (this.currentStep.choices || []).filter((choice) =>
            isActive(choice.active)
          )
        : []
    },
    selectableChoiceIds() {
      const choiceIds = new Set()
      for (const step of this.steps) {
        if (!isActive(step.active)) continue
        for (const choice of step.choices || []) {
          if (this.choiceSelectable(choice)) {
            choiceIds.add(Number(choice.product_step_choice_id))
          }
        }
      }
      return choiceIds
    },
    minimumChoices() {
      return this.currentStep
        ? Number(this.currentStep.minimum_choices) || 0
        : 0
    },
    maximumChoices() {
      return this.currentStep
        ? Math.max(1, Number(this.currentStep.maximum_choices) || 1)
        : 1
    },
    repeatCurrentStep() {
      return (
        this.currentStep?.allow_repeated_choices === true &&
        this.maximumChoices > 1
      )
    },
    selectedForCurrentStep() {
      const stepChoiceIds = new Set(
        this.currentStepChoices.map((choice) =>
          Number(choice.product_step_choice_id)
        )
      )
      return this.selectedChoiceIds.filter(
        (choiceId) =>
          stepChoiceIds.has(choiceId) && this.selectableChoiceIds.has(choiceId)
      )
    },
    currentStepValidation() {
      if (!this.currentStep) return { valid: true, reason: null }
      return validateStep(this.currentStep, this.selectedForCurrentStep)
    },
    continueDisabled() {
      return !this.currentStepValidation.valid
    },
    selectionInstruction() {
      if (this.minimumChoices === 0) {
        return this.maximumChoices === 1
          ? 'Choisissez une option si vous le souhaitez.'
          : `Choisissez jusqu’à ${this.maximumChoices} options.`
      }
      if (this.minimumChoices === this.maximumChoices) {
        return `Choisissez ${this.minimumChoices} option(s).`
      }
      return `Choisissez entre ${this.minimumChoices} et ${this.maximumChoices} options.`
    },
    blockingExplanation() {
      if (!this.currentStep || this.minimumChoices === 0) return null
      const availableCount = this.currentStepChoices.filter((choice) =>
        this.choiceSelectable(choice)
      ).length
      const enoughChoices = this.currentStep.allow_repeated_choices === true
        ? availableCount > 0
        : availableCount >= this.minimumChoices
      if (enoughChoices && this.currentStep.available !== false) return null
      return 'Cette étape ne propose pas assez de choix disponibles. Ce produit ne peut pas être commandé pour le moment.'
    },
    validSelectedChoiceIds() {
      return this.selectedChoiceIds.filter((choiceId) =>
        this.selectableChoiceIds.has(choiceId)
      )
    },
    previewUnitPrice() {
      const currentPrice = calculatePreviewUnitPrice(this.product, this.validSelectedChoiceIds)
      if (!this.selectedLinkedConfigurations?.length) return currentPrice
      const nestedSupplements = this.selections.reduce((total, choice) =>
        choice.selection_path?.length > 1 ? total + parsePrice(choice.extra_price) : total, 0
      )
      return roundPrice(currentPrice + nestedSupplements)
    },
    selections() {
      return selectionRows(this.steps, this.validSelectedChoiceIds, this.selectedLinkedConfigurations)
    },
    allStepsValid() {
      return this.visibleStepIndexes.every((stepIndex) => {
        const step = this.steps[stepIndex]
        const choiceIds = new Set(
          (step.choices || [])
            .map((choice) => Number(choice.product_step_choice_id))
            .filter((choiceId) => this.selectableChoiceIds.has(choiceId))
        )
        const selectedIds = this.validSelectedChoiceIds.filter((choiceId) =>
          choiceIds.has(choiceId)
        )
        return validateStep(step, selectedIds).valid && !this.incompleteLinkedChoice(step)
      })
    },
    confirmationPayload() {
      return {
        selectedChoiceIds: [...this.validSelectedChoiceIds],
        ...(this.selectedLinkedConfigurations?.length && {
          linkedChoiceConfigurations: this.selectedLinkedConfigurations,
        }),
        unitPrice: this.previewUnitPrice,
        selections: this.selections.map((selection) => ({ ...selection })),
      }
    },
  },
  watch: {
    value: {
      immediate: true,
      deep: true,
      handler(value) {
        this.selectedChoiceIds = this.sanitizeSelection(value)
        this.selectedLinkedConfigurations = configurationsForSelectedChoices(
          this.selectedLinkedConfigurations, this.selectedChoiceIds
        )
      },
    },
    linkedChoiceConfigurations: {
      immediate: true,
      deep: true,
      handler(configurations) {
        this.selectedLinkedConfigurations = configurationsForSelectedChoices(configurations, this.selectedChoiceIds)
      },
    },
    product: {
      immediate: true,
      handler() {
        this.descriptionExpanded = false
        this.linkedEditor = null
        this.selectedChoiceIds = this.sanitizeSelection(this.value)
        this.selectedLinkedConfigurations = configurationsForSelectedChoices(
          this.linkedChoiceConfigurations, this.selectedChoiceIds
        )
        this.resetWizardPosition()
      },
    },
    initialStepId() {
      this.resetWizardPosition()
    },
  },
  methods: {
    choiceSelectable(choice) {
      return isChoiceAvailable(choice)
    },
    hasLinkedOptions(choice) {
      const steps = linkedSteps(choice)
      return nextVisibleStepIndex(steps, -1) < steps.length
    },
    incompleteLinkedChoice(step) {
      return configuredChoices([step], this.validSelectedChoiceIds, this.selectedLinkedConfigurations)
        .find(({ choice, configuration }) => !linkedConfigurationValid(choice, configuration))
    },
    openLinkedChoice(choice, occurrence, selection = null) {
      if (!this.choiceSelectable(choice) || !this.hasLinkedOptions(choice)) return
      const choiceId = Number(choice.product_step_choice_id)
      const configuration = configurationsForChoice(this.selectedLinkedConfigurations, choiceId)[occurrence]
      this.linkedEditor = {
        choiceId,
        occurrence,
        selection,
        selectedIds: configuration?.selected_product_step_choice_ids || [],
        configurations: configuration?.linked_choice_configurations || [],
        product: {
          id: choice.linked_product_id,
          name: choice.choice_name || choice.name,
          price: 0,
          customization_steps: linkedSteps(choice),
        },
      }
    },
    cancelLinkedChoice() {
      this.linkedEditor = null
    },
    confirmLinkedChoice(payload) {
      if (!this.linkedEditor) return
      const { choiceId, occurrence, selection } = this.linkedEditor
      this.linkedEditor = null
      if (selection) this.setSelection(selection)
      const existing = configurationsForChoice(this.selectedLinkedConfigurations, choiceId)
      while (existing.length <= occurrence) {
        existing.push({
          choice_id: choiceId,
          selected_product_step_choice_ids: [],
          linked_choice_configurations: [],
        })
      }
      existing[occurrence] = {
        choice_id: choiceId,
        selected_product_step_choice_ids: payload.selectedChoiceIds,
        linked_choice_configurations: payload.linkedChoiceConfigurations || [],
      }
      this.updateLinkedConfigurations([
        ...this.selectedLinkedConfigurations.filter((entry) => Number(entry.choice_id) !== choiceId),
        ...existing,
      ])
    },
    updateLinkedConfigurations(configurations) {
      this.selectedLinkedConfigurations = configurations
      this.$emit('update:linkedChoiceConfigurations', configurations)
    },
    selectWithLinkedOptions(choice, selection) {
      const choiceId = Number(choice.product_step_choice_id)
      const existingCount = this.selectedChoiceIds.filter((id) => id === choiceId).length
      const nextCount = selection.filter((id) => id === choiceId).length
      if (nextCount > existingCount && this.hasLinkedOptions(choice)) {
        this.openLinkedChoice(choice, existingCount, selection)
      } else {
        this.setSelection(selection)
      }
    },
    sanitizeSelection(values) {
      const repeatableIds = new Set(
        this.steps
          .filter((step) => step.allow_repeated_choices === true)
          .flatMap((step) =>
            (step.choices || []).map((choice) => Number(choice.product_step_choice_id))
          )
      )
      return normalizeSelectedChoiceIds(values).filter((id, index, ids) =>
        this.selectableChoiceIds.has(id) &&
        (id !== ids[index - 1] || repeatableIds.has(id))
      )
    },
    resetWizardPosition() {
      const requestedIndex = findStepIndexById(this.steps, this.initialStepId)
      if (
        this.initialStepId != null &&
        requestedIndex >= 0 &&
        isActive(this.steps[requestedIndex].active)
      ) {
        this.currentStepIndex = requestedIndex
        return
      }
      this.currentStepIndex = nextVisibleStepIndex(this.steps, -1)
    },
    isChoiceSelected(choice) {
      const choiceId = Number(choice.product_step_choice_id)
      return (
        this.selectableChoiceIds.has(choiceId) &&
        this.selectedChoiceIds.includes(choiceId)
      )
    },
    setSelection(selection) {
      const normalizedSelection = this.sanitizeSelection(selection)
      this.selectedChoiceIds = normalizedSelection
      this.$emit('input', [...normalizedSelection])
      if (this.selectedLinkedConfigurations?.length) {
        const configurations = configurationsForSelectedChoices(
          this.selectedLinkedConfigurations, normalizedSelection
        )
        if (configurations.length !== this.selectedLinkedConfigurations.length) {
          this.updateLinkedConfigurations(configurations)
        }
      }
    },
    choiceQuantity(choice) {
      const choiceId = Number(choice.product_step_choice_id)
      return this.selectedForCurrentStep.filter((id) => id === choiceId).length
    },
    changeChoiceQuantity(choiceId, change) {
      if (!this.repeatCurrentStep) return
      const choice = this.currentStepChoices.find(
        (candidate) => Number(candidate.product_step_choice_id) === choiceId
      )
      if (!this.choiceSelectable(choice)) return

      if (
        change === 1 &&
        this.selectedForCurrentStep.length < this.maximumChoices
      ) {
        this.selectWithLinkedOptions(choice, [...this.selectedChoiceIds, choiceId])
      } else if (change === -1) {
        const index = this.selectedChoiceIds.lastIndexOf(choiceId)
        if (index >= 0) {
          this.setSelection(
            this.selectedChoiceIds.filter((_, position) => position !== index)
          )
        }
      }
    },
    toggleChoice(choiceId) {
      const normalizedChoiceId = Number(choiceId)
      const choice = this.currentStepChoices.find(
        (candidate) =>
          Number(candidate.product_step_choice_id) === normalizedChoiceId
      )
      if (!choice || !this.choiceSelectable(choice)) return

      const stepChoiceIds = new Set(
        this.currentStepChoices
          .map((candidate) => Number(candidate.product_step_choice_id))
          .filter((candidateId) => this.selectableChoiceIds.has(candidateId))
      )
      const selectedInStep = this.selectedChoiceIds.filter((selectedId) =>
        stepChoiceIds.has(selectedId)
      )
      let selection = this.selectedChoiceIds.filter(
        (selectedId) => !stepChoiceIds.has(selectedId)
      )

      if (this.maximumChoices === 1) {
        selection.push(normalizedChoiceId)
      } else if (selectedInStep.includes(normalizedChoiceId)) {
        selection = selection.concat(
          selectedInStep.filter(
            (selectedId) => selectedId !== normalizedChoiceId
          )
        )
      } else if (selectedInStep.length < this.maximumChoices) {
        selection = selection.concat(selectedInStep, normalizedChoiceId)
      } else {
        selection = selection.concat(selectedInStep)
      }

      if (
        this.maximumChoices === 1 &&
        selectedInStep.includes(normalizedChoiceId) &&
        this.hasLinkedOptions(choice)
      ) {
        this.openLinkedChoice(choice, 0)
      } else {
        this.selectWithLinkedOptions(choice, selection)
      }
    },
    goForward() {
      if (this.continueDisabled) return
      const incomplete = this.incompleteLinkedChoice(this.currentStep)
      if (incomplete) {
        this.openLinkedChoice(incomplete.choice, incomplete.occurrence)
        return
      }
      this.currentStepIndex = nextVisibleStepIndex(
        this.steps,
        this.currentStepIndex
      )
    },
    goBack() {
      if (this.visibleStepIndexes.length === 0) {
        this.cancel()
        return
      }
      if (this.isSummary) {
        this.currentStepIndex =
          this.visibleStepIndexes[this.visibleStepIndexes.length - 1]
        return
      }
      const visibleIndex = this.visibleStepIndexes.indexOf(
        this.currentStepIndex
      )
      if (visibleIndex <= 0) {
        this.cancel()
        return
      }
      this.currentStepIndex = this.visibleStepIndexes[visibleIndex - 1]
    },
    openStep(productStepId) {
      const stepIndex = findStepIndexById(this.steps, productStepId)
      if (stepIndex >= 0) this.currentStepIndex = stepIndex
    },
    confirmCustomization() {
      if (!this.allStepsValid) {
        const invalidIndex = this.visibleStepIndexes.find((stepIndex) => {
          const step = this.steps[stepIndex]
          const stepChoiceIds = new Set(
            (step.choices || [])
              .map((choice) => Number(choice.product_step_choice_id))
              .filter((choiceId) => this.selectableChoiceIds.has(choiceId))
          )
          return !validateStep(
            step,
            this.validSelectedChoiceIds.filter((choiceId) =>
              stepChoiceIds.has(choiceId)
            )
          ).valid || Boolean(this.incompleteLinkedChoice(step))
        })
        if (invalidIndex != null) this.currentStepIndex = invalidIndex
        return
      }
      this.$emit('confirm', this.confirmationPayload)
    },
    cancel() {
      this.$emit('cancel')
    },
    formatCurrency(value) {
      return `${Number(value || 0).toLocaleString('fr-FR', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })} €`
    },
  },
}
</script>

<style>
.customization-dialog {
  display: flex;
  max-height: 92vh;
  overflow: hidden;
}

.customization-dialog__content {
  display: flex;
  flex: 1 1 auto;
  min-height: 0;
}
</style>

<style scoped>
.customization-wizard {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  max-height: 92vh;
  min-height: 0;
  overflow: hidden;
}

.customization-wizard__header,
.customization-wizard__footer {
  flex: 0 0 auto;
}

.customization-wizard__body {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding-top: 24px;
}

.customization-wizard__choice {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.customization-wizard__choice > .choice-card {
  flex: 1 1 auto;
  height: auto !important;
}

.customization-wizard__choice-grid {
  display: grid;
  gap: 16px;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
}

.customization-wizard__product {
  display: flex;
  align-items: flex-start;
  gap: 20px;
  margin-bottom: 24px;
  padding-bottom: 24px;
  border-bottom: 1px solid var(--se-color-border-soft);
}

.customization-wizard__product--standalone {
  margin-bottom: 0;
  padding-bottom: 0;
  border-bottom: 0;
}

.customization-wizard__product-image {
  flex: 0 0 112px;
  width: 112px;
  max-width: 112px;
  height: 112px;
  border-radius: var(--se-radius-md);
  background: var(--se-color-surface-muted);
}

.customization-wizard__product-copy {
  flex: 1 1 auto;
  min-width: 0;
}

.customization-wizard__description {
  margin-bottom: 0;
  color: var(--se-color-text-body);
  font-size: 1rem;
  line-height: 1.6;
  white-space: pre-line;
  overflow-wrap: anywhere;
}

.customization-wizard__description-toggle {
  min-height: 44px;
}

@media (max-width: 599px) {
  .customization-wizard__product {
    gap: 12px;
    margin-bottom: 20px;
    padding-bottom: 20px;
  }

  .customization-wizard__product--standalone {
    margin-bottom: 0;
    padding-bottom: 0;
  }

  .customization-wizard__product-image {
    flex-basis: 80px;
    width: 80px;
    max-width: 80px;
    height: 80px;
  }

  .customization-wizard__body {
    padding-left: 12px;
    padding-right: 12px;
  }

  .customization-wizard__choice-grid {
    gap: 10px;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
