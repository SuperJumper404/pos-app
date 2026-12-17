const { parsePrice, roundPrice } = require('./price-functions')

const normalizeSelectedChoiceIds = (values) =>
  (Array.isArray(values) ? values : [])
    .map(Number)
    .filter((id) => Number.isInteger(id) && id > 0)
    .sort((left, right) => left - right)

const normalizeLinkedChoiceConfigurations = (values) =>
  (Array.isArray(values) ? values : [])
    .filter((node) => Number.isInteger(Number(node?.choice_id)) && Number(node.choice_id) > 0)
    .map((node) => {
      const children = normalizeLinkedChoiceConfigurations(node.linked_choice_configurations)
      return {
        choice_id: Number(node.choice_id),
        selected_product_step_choice_ids: normalizeSelectedChoiceIds(node.selected_product_step_choice_ids),
        ...(children.length && { linked_choice_configurations: children }),
      }
    })

const linkedChoiceConfigurationsForLine = (line) =>
  line.linkedChoiceConfigurations ?? line.linked_choice_configurations

const getLinkedChoiceConfigurations = (line) =>
  normalizeLinkedChoiceConfigurations(linkedChoiceConfigurationsForLine(line))

const compareText = (left, right) => (left < right ? -1 : Number(left > right))

const compareLinkedChoiceConfigurations = (left, right) =>
  compareText(JSON.stringify(left || []), JSON.stringify(right || []))

// Optional skips may be tracked in the wizard, but the server gives them the flat identity.
const canonicalizeLinkedChoiceConfigurations = (nodes) =>
  nodes.filter((node) => node.selected_product_step_choice_ids.length)
    .map(({ linked_choice_configurations: children, ...node }) => {
      const linked = canonicalizeLinkedChoiceConfigurations(children || [])
      return { ...node, ...(linked.length && { linked_choice_configurations: linked }) }
    }).sort((left, right) =>
      left.choice_id - right.choice_id ||
      compareText(left.selected_product_step_choice_ids.join(','), right.selected_product_step_choice_ids.join(',')) ||
      compareLinkedChoiceConfigurations(left.linked_choice_configurations, right.linked_choice_configurations)
    )

const selectedChoicesForSteps = (steps, selectedIds) => {
  const counts = new Map()
  for (const id of normalizeSelectedChoiceIds(selectedIds)) {
    counts.set(id, (counts.get(id) || 0) + 1)
  }

  return (steps || []).flatMap((step) =>
    (step.choices || []).flatMap((choice) => {
      const count = counts.get(Number(choice.product_step_choice_id)) || 0
      const occurrences = step.allow_repeated_choices === true
        ? count
        : Math.min(count, 1)
      return Array.from({ length: occurrences }, () => ({ step, choice }))
    })
  )
}

const getSelectedChoiceIds = (line) =>
  normalizeSelectedChoiceIds(
    line.selectedChoiceIds || line.selected_product_step_choice_ids
  )

const getProductId = (line) => Number(line.id || line.product_id)

const cartLineBasePrice = (line) => {
  if (line.basePrice != null) return roundPrice(line.basePrice)
  const selections = line.selections || line.customizationList || []
  const supplements = selections.reduce((total, choice) =>
    total + parsePrice(choice.extra_price ?? choice.unit_extra_price ?? choice.price), 0
  )
  return roundPrice(parsePrice(line.price) - supplements)
}

const buildCartCustomizationProduct = (line, products) => {
  const current = !line.usesOrderCustomizationSteps && Array.isArray(products) &&
    products.find((product) => Number(product.id) === getProductId(line))
  return {
    ...line,
    ...(Array.isArray(current?.customization_steps) && { customization_steps: current.customization_steps }),
    price: cartLineBasePrice(line),
  }
}

const validateStep = (step, selectedIds) => {
  const ids = normalizeSelectedChoiceIds(selectedIds)
  const selectedCount = step.allow_repeated_choices === true
    ? ids.length
    : new Set(ids).size
  const minimumChoices = Number(step.minimum_choices) || 0
  const maximumChoices = Number(step.maximum_choices)

  if (selectedCount < minimumChoices) {
    return { valid: false, reason: 'minimum' }
  }

  if (Number.isFinite(maximumChoices) && selectedCount > maximumChoices) {
    return { valid: false, reason: 'maximum' }
  }

  return { valid: true, reason: null }
}

const isEnabled = (value) => ![false, 0, '0', 'false'].includes(value)

const hasAvailableChoice = (step) =>
  (step && Array.isArray(step.choices) ? step.choices : []).some(
    (choice) =>
      isEnabled(choice.active) &&
      (choice.choice_type !== 'linked_product' || choice.available !== false)
  )

const isVisibleWizardStep = (step) => {
  if (!step || !isEnabled(step.active)) return false
  return Number(step.minimum_choices) > 0 || hasAvailableChoice(step)
}

const nextVisibleStepIndex = (steps, currentIndex) => {
  const normalizedSteps = Array.isArray(steps) ? steps : []
  for (
    let index = Number(currentIndex) + 1;
    index < normalizedSteps.length;
    index += 1
  ) {
    if (isVisibleWizardStep(normalizedSteps[index])) return index
  }
  return normalizedSteps.length
}

const findStepIndexById = (steps, productStepId) =>
  (Array.isArray(steps) ? steps : []).findIndex(
    (step) => step && String(step.product_step_id) === String(productStepId)
  )

const numericPosition = (value) => {
  if (value === undefined || value === null || value === '') {
    return Number.MAX_SAFE_INTEGER
  }
  const normalized = Number(value)
  return Number.isFinite(normalized) ? normalized : Number.MAX_SAFE_INTEGER
}

const selectionText = (value) =>
  value === undefined || value === null ? '' : String(value).trim()

const isSnapshotSelection = (selection) =>
  selection &&
  typeof selection === 'object' &&
  (selectionText(selection.step_name) ||
    selectionText(selection.stepName) ||
    selection.choice_name !== undefined ||
    selection.choiceName !== undefined)

const firstDefined = (...values) => values.find((value) => value !== undefined)

const snapshotStepName = (selection) =>
  selectionText(selection.step_name) ||
  selectionText(selection.stepName) ||
  'Personnalisation'

const snapshotStepIdentity = (selection, stepName) => {
  const stepId = [
    selection.product_customization_step_id,
    selection.product_step_id,
    selection.step_id,
    selection.productStepId,
  ].find((value) => value !== undefined && value !== null && value !== '')
  return stepId === undefined ? `name:${stepName}` : `id:${stepId}`
}

const editableStepId = (selection) => {
  const stepId = firstDefined(
    selection.product_step_id,
    selection.productStepId
  )
  return stepId === undefined || stepId === null || stepId === ''
    ? null
    : Number(stepId)
}

const getSelectionPath = (selection) =>
  Array.isArray(selection?.selection_path) ? selection.selection_path : []

const snapshotProductStepId = (selection) => selection && (
  editableStepId(selection) ?? Number(selection.product_customization_step_id || 0)
)

const snapshotChoice = (selection, sourceIndex) => ({
  name:
    selectionText(selection.choice_name) ||
    selectionText(selection.choiceName) ||
    selectionText(selection.name),
  price: roundPrice(
    firstDefined(
      selection.unit_extra_price,
      selection.extra_price,
      selection.price
    )
  ),
  position: numericPosition(
    firstDefined(selection.choice_position, selection.choicePosition)
  ),
  choiceId:
    selection.product_customization_step_choice_id ??
    selection.product_step_choice_id,
  sourceIndex,
})

const selectionLabelsByPath = (snapshots) => {
  const siblingsByChoice = new Map()
  for (const { selection, index } of snapshots) {
    const path = getSelectionPath(selection)
    if (!path.length) continue
    const { name, choiceId } = snapshotChoice(selection, index)
    const key = JSON.stringify([path.slice(0, -1), choiceId ?? name])
    if (!siblingsByChoice.has(key)) siblingsByChoice.set(key, [])
    siblingsByChoice.get(key).push({ path, name, selection })
  }

  const labels = new Map()
  for (const siblings of siblingsByChoice.values()) {
    siblings.sort((left, right) => left.path[left.path.length - 1] - right.path[right.path.length - 1])
    siblings.forEach(({ path, name, selection }, index) => {
      labels.set(path.join('.'), {
        label: siblings.length > 1 ? `${name} · Portion ${index + 1}` : name,
        selection,
      })
    })
  }
  return labels
}

const summarizeSnapshotChoices = (choices) => {
  const summaries = []
  const byChoice = new Map()
  for (const choice of choices) {
    const { choiceId, name, price } = choice
    const key = choiceId == null ? null : JSON.stringify([choiceId, name, price])
    const match = byChoice.get(key)
    if (match) {
      match.quantity += 1
    } else {
      const summary = { name, price, quantity: 1 }
      summaries.push(summary)
      if (key !== null) byChoice.set(key, summary)
    }
  }

  return summaries.map(({ name, price, quantity }) => ({
    name: quantity > 1 ? `${quantity} × ${name}` : name,
    price: roundPrice(price * quantity),
  }))
}

const groupCustomizationSelections = (selections) => {
  const normalizedSelections = (Array.isArray(selections) ? selections : [])
    .map((selection, index) => ({ selection, index }))
    .filter(({ selection }) => selection && typeof selection === 'object')
  const snapshots = normalizedSelections.filter(({ selection }) =>
    isSnapshotSelection(selection)
  )

  if (!snapshots.length) {
    const choices = normalizedSelections
      .map(({ selection }) => ({
        name: selectionText(selection.name),
        price: roundPrice(selection.price),
      }))
      .filter((choice) => choice.name)
    return choices.length ? [{ stepName: 'Personnalisation', choices }] : []
  }

  const hasNestedSelections = snapshots.some(({ selection }) => getSelectionPath(selection).length > 1)
  const labelsByPath = hasNestedSelections ? selectionLabelsByPath(snapshots) : null
  const groupsByKey = new Map()
  for (const { selection, index } of snapshots) {
    const stepName = snapshotStepName(selection)
    const stepKey = snapshotStepIdentity(selection, stepName)
    const parentPath = getSelectionPath(selection).slice(0, -1)
    const isNested = parentPath.length > 0
    const groupKey = isNested ? JSON.stringify([parentPath, stepKey]) : stepKey
    let group = groupsByKey.get(groupKey)
    if (!group) {
      const rootStepId = isNested && snapshotProductStepId(labelsByPath.get(String(parentPath[0]))?.selection)
      group = {
        stepName,
        stepId: isNested ? snapshotProductStepId(selection) || null : editableStepId(selection),
        ...(isNested && {
          key: groupKey,
          context: parentPath.map((_, depth) =>
            labelsByPath.get(parentPath.slice(0, depth + 1).join('.'))?.label
          ).filter(Boolean).join(' › '),
          ...(rootStepId && { rootStepId }),
        }),
        position: numericPosition(
          firstDefined(selection.step_position, selection.stepPosition)
        ),
        sourceIndex: index,
        choices: [],
      }
      groupsByKey.set(groupKey, group)
    }
    const choice = snapshotChoice(selection, index)
    if (choice.name) group.choices.push(choice)
  }

  return Array.from(groupsByKey.values())
    .filter((group) => group.choices.length)
    .sort(
      (left, right) =>
        (!hasNestedSelections && left.position - right.position) ||
        left.sourceIndex - right.sourceIndex
    )
    .map((group) => ({
      stepName: group.stepName,
      ...(group.stepId == null ? {} : { stepId: group.stepId }),
      ...(group.key && { key: group.key, context: group.context }),
      ...(group.rootStepId && { rootStepId: group.rootStepId }),
      choices: summarizeSnapshotChoices(
        group.choices.slice().sort(
          (left, right) =>
            left.position - right.position ||
            left.sourceIndex - right.sourceIndex
        )
      ),
    }))
}

const calculatePreviewUnitPrice = (product, selectedIds) => {
  const supplementTotal = selectedChoicesForSteps(
    product.customization_steps,
    selectedIds
  ).reduce((total, { choice }) => total + parsePrice(choice.extra_price), 0)

  return roundPrice(parsePrice(product.price) + supplementTotal)
}

const buildConfigurationSignature = (productId, selectedIds, linkedChoiceConfigurations) => {
  const root = `${Number(productId)}:${normalizeSelectedChoiceIds(selectedIds).join(',')}`
  const linked = canonicalizeLinkedChoiceConfigurations(normalizeLinkedChoiceConfigurations(linkedChoiceConfigurations))
  return linked.length ? `${root}:${JSON.stringify(linked)}` : root
}

const mergeConfiguredCartLine = (cart, line) => {
  // A weighing is a separate sale, even when two portions weigh the same.
  if (line.weight_grams) return [...(Array.isArray(cart) ? cart : []), { ...line }]
  const selectedChoiceIds = getSelectedChoiceIds(line)
  const configurationSignature = buildConfigurationSignature(
    getProductId(line),
    selectedChoiceIds,
    linkedChoiceConfigurationsForLine(line)
  )
  let merged = false

  const nextCart = (Array.isArray(cart) ? cart : []).map((cartLine) => {
    if (cartLine.weight_grams) return cartLine
    const cartLineSelectedChoiceIds = getSelectedChoiceIds(cartLine)
    const cartLineSignature = buildConfigurationSignature(
      getProductId(cartLine),
      cartLineSelectedChoiceIds,
      linkedChoiceConfigurationsForLine(cartLine)
    )

    if (cartLineSignature !== configurationSignature) {
      return {
        ...cartLine,
        configurationSignature: cartLineSignature,
        selectedChoiceIds: cartLineSelectedChoiceIds,
      }
    }

    merged = true
    return {
      ...cartLine,
      configurationSignature: cartLineSignature,
      selectedChoiceIds: cartLineSelectedChoiceIds,
      qty: Number(cartLine.qty || 0) + Number(line.qty || 0),
      subtotal: roundPrice(
        parsePrice(cartLine.subtotal) + parsePrice(line.subtotal)
      ),
    }
  })

  if (merged) return nextCart

  return [
    ...nextCart,
    {
      ...line,
      configurationSignature,
      selectedChoiceIds,
    },
  ]
}

const replaceConfiguredCartLine = (cart, lineIndex, line) => {
  const normalizedCart = Array.isArray(cart) ? cart : []
  const normalizedIndex = Number(lineIndex)
  if (
    !Number.isInteger(normalizedIndex) ||
    normalizedIndex < 0 ||
    normalizedIndex >= normalizedCart.length
  ) {
    return normalizedCart.map((cartLine) => ({ ...cartLine }))
  }

  return mergeConfiguredCartLine(
    normalizedCart.filter((_, index) => index !== normalizedIndex),
    line
  )
}

const buildCheckoutItems = (cart) =>
  (Array.isArray(cart) ? cart : []).map((line) => {
    const linked = canonicalizeLinkedChoiceConfigurations(getLinkedChoiceConfigurations(line))
    return {
      product_id: getProductId(line),
      quantity: Number(line.qty || line.quantity),
      ...(line.weight_grams != null && { weight_grams: line.weight_grams }),
      selected_product_step_choice_ids: getSelectedChoiceIds(line),
      ...(linked.length && { linked_choice_configurations: linked }),
    }
  })

const normalizedText = (value) => (value == null ? '' : String(value).trim())

const buildCheckoutPayloadSignature = (input = {}) => {
  const items = buildCheckoutItems(input.dataCart).sort((left, right) => {
    if (left.product_id !== right.product_id) {
      return left.product_id - right.product_id
    }
    const leftChoices = left.selected_product_step_choice_ids.join(',')
    const rightChoices = right.selected_product_step_choice_ids.join(',')
    const choiceOrder = leftChoices.localeCompare(rightChoices)
    return choiceOrder || compareLinkedChoiceConfigurations(
      left.linked_choice_configurations,
      right.linked_choice_configurations
    ) || left.quantity - right.quantity || (left.weight_grams || 0) - (right.weight_grams || 0)
  })
  const customer = input.customer
  const customerName =
    customer && typeof customer === 'object' ? customer.name : customer

  return JSON.stringify({
    customer: normalizedText(customerName),
    customer_id: Number(
      input.customerID ||
        (customer && typeof customer === 'object' ? customer.id : 0)
    ),
    service_point_id: Number(input.servicePointId || input.service_point_id || 0),
    phone: normalizedText(input.phone),
    remark: normalizedText(input.remark),
    payment: normalizedText(input.payment).toLowerCase(),
    is_takeaway: input.isTakeaway === true,
    flow: input.stripe === true ? 'stripe' : 'order',
    expected_total: roundPrice(
      input.total == null ? input.expected_total : input.total
    ),
    discount_type: normalizedText(input.discountType || input.discount_type),
    discount_value: roundPrice(
      input.discountValue == null ? input.discount_value : input.discountValue
    ),
    items,
  })
}

const applyServerQuoteToCart = (cart, serverQuote) => {
  const quoteBySignature = new Map()
  for (const item of (serverQuote && serverQuote.items) || []) {
    quoteBySignature.set(
      item.weight_grams ? `kg:${item.product_id}:${item.weight_grams}` : buildConfigurationSignature(
        item.product_id,
        item.selected_choice_ids || item.selected_product_step_choice_ids,
        item.linked_choice_configurations
      ),
      item
    )
  }

  return (Array.isArray(cart) ? cart : []).map((line) => {
    const selectedChoiceIds = getSelectedChoiceIds(line)
    const configurationSignature = buildConfigurationSignature(
      getProductId(line),
      selectedChoiceIds,
      linkedChoiceConfigurationsForLine(line)
    )
    if (line.weight_grams) {
      const match = quoteBySignature.get(`kg:${getProductId(line)}:${line.weight_grams}`)
      if (!match) return { ...line }
      const price = roundPrice(match.unit_price)
      return { ...line, price_per_kg: roundPrice(match.price_per_kg), price, subtotal: price }
    }
    const quote = quoteBySignature.get(configurationSignature)
    if (!quote) {
      return { ...line, configurationSignature, selectedChoiceIds }
    }

    const price = roundPrice(quote.unit_price)
    const qty = Number(line.qty || quote.quantity || 0)
    const hasLinkedCustomization = linkedChoiceConfigurationsForLine(line)?.length ||
      selectedChoicesForSteps(line.customization_steps, selectedChoiceIds).some(
        ({ choice }) => choice.linked_product_customization_steps?.length
      )
    const basePrice = quote.base_price ?? (hasLinkedCustomization
      ? cartLineBasePrice({ ...line, price, basePrice: null })
      : undefined)
    return {
      ...line,
      configurationSignature,
      selectedChoiceIds,
      ...(basePrice == null ? {} : { basePrice: roundPrice(basePrice) }),
      price,
      qty,
      subtotal: roundPrice(price * qty),
    }
  })
}

const rootProductStepId = (selection, selections) => {
  const path = getSelectionPath(selection)
  if (path.length <= 1) return snapshotProductStepId(selection)
  const root = selections.find((candidate) => {
    const candidatePath = getSelectionPath(candidate)
    return candidatePath.length === 1 && candidatePath[0] === path[0]
  })
  return snapshotProductStepId(root)
}

const findCartTargetForCheckoutError = (cart, error) => {
  const normalizedCart = Array.isArray(cart) ? cart : []
  const details = error && typeof error === 'object' ? error : {}
  const positiveIdOrZero = (value) => {
    const normalized = Number(value)
    return Number.isInteger(normalized) && normalized > 0 ? normalized : 0
  }
  const productId = positiveIdOrZero(details.product_id)
  const productStepId = positiveIdOrZero(details.product_step_id)
  const choiceId = positiveIdOrZero(
    details.product_step_choice_id || details.choice_id
  )
  const serverRootStepId = positiveIdOrZero(details.root_product_step_id)
  const serverRootChoiceId = positiveIdOrZero(details.root_product_step_choice_id)
  const targets = new Map()
  const addTarget = (lineIndex, stepId) => {
    const normalizedStepId = Number(stepId)
    if (!Number.isInteger(normalizedStepId) || normalizedStepId <= 0) return
    targets.set(`${lineIndex}:${normalizedStepId}`, {
      lineIndex,
      productStepId: normalizedStepId,
    })
  }

  if (productStepId > 0 || choiceId > 0 || serverRootStepId > 0) {
    normalizedCart.forEach((line, lineIndex) => {
      if (productId > 0 && getProductId(line) !== productId) return
      const selections = Array.isArray(line.selections) ? line.selections : []
      const steps = Array.isArray(line.customization_steps)
        ? line.customization_steps
        : []

      if (choiceId > 0) {
        const matchingSelections = selections.filter(
          (selection) =>
            Number(selection.product_step_choice_id ?? selection.product_customization_step_choice_id) === choiceId &&
            (productStepId <= 0 ||
              snapshotProductStepId(selection) === productStepId)
        )
        if (matchingSelections.length) {
          matchingSelections.forEach((selection) =>
            addTarget(lineIndex, rootProductStepId(selection, selections) || serverRootStepId)
          )
          return
        }
        if (!serverRootStepId) return
      }

      const stepId = serverRootStepId || productStepId
      if (
        steps.some((step) => Number(step.product_step_id) === stepId) &&
        (!serverRootChoiceId || getSelectedChoiceIds(line).includes(serverRootChoiceId))
      ) {
        addTarget(lineIndex, stepId)
      }
    })
  } else if (Array.isArray(details.shortages)) {
    const shortageIds = new Set(
      details.shortages
        .map((shortage) => Number(shortage && shortage.product_id))
        .filter((shortageId) => shortageId > 0)
    )
    normalizedCart.forEach((line, lineIndex) => {
      const selections = Array.isArray(line.selections) ? line.selections : []
      selections
        .filter((selection) =>
          shortageIds.has(Number(selection.linked_product_id))
        )
        .forEach((selection) => addTarget(lineIndex, rootProductStepId(selection, selections)))
    })
  }

  const matches = Array.from(targets.values())
  return matches.length === 1 ? matches[0] : null
}

const createComponentInputId = (prefix, vueUid) => `${prefix}-${vueUid}`

const normalizeActive = (value) => ![false, 0, '0', 'false'].includes(value)

const isInvalidNumericInput = (value) =>
  !['number', 'string'].includes(typeof value) ||
  value === null ||
  value === undefined ||
  (typeof value === 'string' && value.trim() === '')

const positiveInteger = (value, label) => {
  if (isInvalidNumericInput(value)) throw new TypeError(`${label} invalide.`)
  const normalized = Number(value)
  if (!Number.isInteger(normalized) || normalized <= 0) {
    throw new TypeError(`${label} invalide.`)
  }
  return normalized
}

const nonNegativeInteger = (value, label) => {
  if (isInvalidNumericInput(value)) throw new TypeError(`${label} invalide.`)
  const normalized = Number(value)
  if (!Number.isInteger(normalized) || normalized < 0) {
    throw new TypeError(`${label} invalide.`)
  }
  return normalized
}

const decimalPrice = (value) => {
  if (isInvalidNumericInput(value)) {
    throw new TypeError('Le supplément est invalide.')
  }
  const rawValue = String(value).trim()
  if (
    typeof value === 'string' &&
    !/^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(rawValue)
  ) {
    throw new TypeError('Le supplément est invalide.')
  }
  const normalized = Number(rawValue.replace(',', '.'))
  if (!Number.isFinite(normalized)) {
    throw new TypeError('Le supplément est invalide.')
  }
  return roundPrice(normalized).toFixed(2)
}

const serializeProductCustomizationConfig = (config) => {
  if (!Array.isArray(config)) {
    throw new TypeError('La configuration doit être un tableau.')
  }

  const stepIds = new Set()
  const choiceIds = new Set()

  return config.map((step, stepIndex) => {
    const stepId = positiveInteger(step && step.step_id, "L'étape")
    if (stepIds.has(stepId)) {
      throw new TypeError(`L'étape ${stepId} est dupliquée.`)
    }
    stepIds.add(stepId)

    const minimumChoices = nonNegativeInteger(
      step.minimum_choices,
      'Le minimum'
    )
    const maximumChoices = positiveInteger(step.maximum_choices, 'Le maximum')
    if (minimumChoices > maximumChoices) {
      throw new TypeError('Le minimum ne peut pas dépasser le maximum.')
    }
    if (!Array.isArray(step.choices)) {
      throw new TypeError(`Les choix de l'étape ${stepId} sont invalides.`)
    }

    return {
      step_id: stepId,
      position: stepIndex,
      minimum_choices: minimumChoices,
      maximum_choices: maximumChoices,
      ...(step.initial_choice_limits?.minimum === minimumChoices
        ? { inherit_minimum_choices: true }
        : {}),
      ...(step.initial_choice_limits?.maximum === maximumChoices
        ? { inherit_maximum_choices: true }
        : {}),
      active: normalizeActive(step.active),
      choices: step.choices.map((choice, choiceIndex) => {
        const choiceId = positiveInteger(
          choice && choice.step_choice_id,
          'Le choix'
        )
        if (choiceIds.has(choiceId)) {
          throw new TypeError(`Le choix ${choiceId} est dupliqué.`)
        }
        choiceIds.add(choiceId)
        return {
          step_choice_id: choiceId,
          position: choiceIndex,
          extra_price: decimalPrice(choice.extra_price),
          active: normalizeActive(choice.active),
        }
      }),
    }
  })
}

module.exports = {
  normalizeSelectedChoiceIds,
  getSelectedChoiceIds,
  getLinkedChoiceConfigurations,
  selectedChoicesForSteps,
  cartLineBasePrice,
  buildCartCustomizationProduct,
  validateStep,
  calculatePreviewUnitPrice,
  buildConfigurationSignature,
  mergeConfiguredCartLine,
  replaceConfiguredCartLine,
  buildCheckoutItems,
  buildCheckoutPayloadSignature,
  applyServerQuoteToCart,
  findCartTargetForCheckoutError,
  createComponentInputId,
  serializeProductCustomizationConfig,
  nextVisibleStepIndex,
  findStepIndexById,
  groupCustomizationSelections,
}
