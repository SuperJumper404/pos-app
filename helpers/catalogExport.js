// A read-only view of the POS. Keep hidden/archived records and disabled choices
// distinguishable, without making this file look like an import instruction.
const cents = (value) =>
  value == null ? null : Math.round(Number(value) * 100)
const enabled = (value) => value === true || Number(value) === 1

function photo(base, directory, image) {
  if (!image || image === 'default.png') return null
  if (/^https?:\/\//i.test(image)) return image
  if (image.startsWith('/')) return base + image
  return `${base}/api/v1/${directory}/${encodeURIComponent(image)}`
}

async function fetchCatalogSnapshot(axios, token, staticUrl) {
  const base = staticUrl.replace(/\/+$/, '')
  const timestamp = Date.now()
  const read = async (resource) => {
    const result = await axios.$get(`/baseurl/api/v1/${resource}`, {
      headers: { Authorization: `Bearer ${token}` },
      params: { _: timestamp },
      skipGlobalErrorNotification: true,
    })
    if (!result || result.success !== true || !Array.isArray(result.data)) {
      throw new Error('Données du catalogue indisponibles.')
    }
    return result.data
  }
  const [categories, products] = await Promise.all([
    read('categories'),
    read('products'),
  ])
  const categoriesById = new Map(
    categories.map((c) => [
      c.id,
      {
        id: c.id,
        ref: c.catalog_ref || null,
        name: c.name,
        sortOrder: c.sort_order,
        imageUrl: photo(base, 'imgcategories', c.image),
        productCount: 0,
      },
    ])
  )
  const productsById = new Map(products.map((p) => [p.id, p]))

  const items = products.map((p) => {
    const category = categoriesById.get(p.categoryid)
    if (category && !enabled(p.archived)) category.productCount++
    const priceCents = cents(p.price)
    return {
      id: p.id,
      ref: p.catalog_ref || null,
      name: p.name,
      description: p.description,
      categoryId: p.categoryid ?? null,
      categoryRef: category?.ref ?? null,
      sortOrder: p.sort_order,
      hidden: enabled(p.is_hidden),
      archived: enabled(p.archived),
      saleUnit: p.sale_unit || 'unit',
      priceCents,
      minimumPriceCents: cents(p.minimum_commandable_price),
      imageUrl: photo(base, 'imgproducts', p.image),
      vatRate: p.vat_rate,
      vatRateDineIn: p.vat_rate_dine_in,
      vatRateTakeaway: p.vat_rate_takeaway,
      stock: enabled(p.track_stock)
        ? {
            quantity: p.stock,
            unit: p.stock_unit,
            atZero: p.stock_zero_behavior,
          }
        : null,
      customizationAvailable: p.customization_available,
      customizationOrderMode: p.customization_order_mode,
      options: (p.customization_steps || []).map((step) => ({
        id: step.product_step_id,
        stepId: step.step_id,
        name: step.name,
        description: step.description,
        position: step.position,
        minChoices: step.minimum_choices,
        maxChoices: step.maximum_choices,
        repeatedChoices: step.allow_repeated_choices,
        active: step.active,
        available: step.available,
        choices: step.choices.map((choice) => {
          // Linked products already have their own entry. Do not copy their entire menu tree here.
          const linked = productsById.get(choice.linked_product_id)
          const directory =
            choice.choice_type === 'linked_product' &&
            choice.image_kind !== 'choice'
              ? 'imgproducts'
              : 'imgcustomizations'
          const extraPriceCents = cents(choice.extra_price) ?? 0
          return {
            id: choice.product_step_choice_id,
            choiceId: choice.step_choice_id,
            name: choice.name,
            type: choice.choice_type,
            position: choice.position,
            active: choice.active,
            available: choice.available,
            productId: choice.linked_product_id ?? null,
            productRef: linked?.catalog_ref ?? null,
            extraPriceCents,
            ...(step.name === 'Taille' && {
              priceCents: priceCents + extraPriceCents,
            }),
            imageUrl: photo(base, directory, choice.image),
          }
        }),
      })),
    }
  })
  return {
    snapshotVersion: 1,
    exportedAt: new Date(timestamp).toISOString(),
    currency: 'EUR',
    categories: [...categoriesById.values()],
    products: items,
  }
}

function saveCatalogSnapshot(snapshot, browser = window) {
  const file = new Blob([JSON.stringify(snapshot, null, 2)], {
    type: 'application/json;charset=utf-8',
  })
  const link = browser.document.createElement('a')
  const url = browser.URL.createObjectURL(file)
  try {
    link.href = url
    link.download = `catalogue-${snapshot.exportedAt
      .slice(0, 19)
      .replace(/:/g, '-')}-UTC.json`
    browser.document.body.appendChild(link)
    link.click()
  } finally {
    link.remove()
    browser.setTimeout(() => browser.URL.revokeObjectURL(url), 1000)
  }
}

module.exports = { fetchCatalogSnapshot, saveCatalogSnapshot }
