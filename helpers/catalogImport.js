const endpoint = '/baseurl/api/v1/catalog-import'

const createCatalogImportApi = (axios, token) => {
  const request = {
    headers: { Authorization: `Bearer ${token}` },
    skipGlobalErrorNotification: true,
  }
  const draft = (id) => `${endpoint}/${encodeURIComponent(id)}`

  return {
    start(file) {
      const body = new FormData()
      body.append('file', file)
      return axios.$post(endpoint, body, request)
    },
    addImages(id, files, resolutions) {
      const body = new FormData()
      files.forEach((file) => body.append('images', file))
      body.append('resolutions', JSON.stringify(resolutions))
      return axios.$post(`${draft(id)}/images`, body, request)
    },
    getPhoto(id, assetId) {
      return axios.$get(`${draft(id)}/images/${encodeURIComponent(assetId)}`, {
        ...request,
        responseType: 'blob',
      })
    },
    preview(id, decisions) {
      return axios.$post(`${draft(id)}/preview`, decisions, request)
    },
    apply(id, decisions) {
      return axios.$post(`${draft(id)}/apply`, decisions, request)
    },
    discard(id) {
      return axios.$delete(draft(id), request)
    },
  }
}

const basename = (value) =>
  String(value || '')
    .split('/')
    .pop()

const suggestAsset = (target, assets, pathsByName) => {
  if (!target.sourcePath) return null
  const exact = assets.filter((asset) => asset.path === target.sourcePath)
  if (exact.length === 1) return exact[0]
  if (exact.length > 1) return null

  const filename = basename(target.sourcePath)
  if (pathsByName.get(filename).size > 1) return null
  const sameName = assets.filter(
    (asset) => (asset.name || basename(asset.path)) === filename
  )
  return sameName.length === 1 ? sameName[0] : null
}

const syncImageSelections = (targets, assets, previous) => {
  const availableIds = new Set(assets.map((asset) => asset.id))
  const pathsByName = new Map()
  for (const { sourcePath } of targets) {
    if (!sourcePath) continue
    const filename = basename(sourcePath)
    if (!pathsByName.has(filename)) pathsByName.set(filename, new Set())
    pathsByName.get(filename).add(sourcePath)
  }
  const selections = {}
  for (const target of targets) {
    const saved = previous[target.key]
    if (saved && (saved.assetId === null || availableIds.has(saved.assetId))) {
      selections[target.key] = saved
      continue
    }
    const asset = suggestAsset(target, assets, pathsByName)
    if (asset) selections[target.key] = { assetId: asset.id, replace: false }
  }
  return selections
}

const reconcileImageOverrides = (
  previousTargets,
  nextTargets,
  overrides,
  resetReplacements = false
) => {
  const previousByKey = new Map(
    previousTargets.map((target) => [target.key, target])
  )
  const next = {}
  for (const target of nextTargets) {
    const previous = previousByKey.get(target.key)
    const selection = overrides[target.key]
    if (!selection || !previous || previous.targetId !== target.targetId)
      continue
    const samePhoto =
      previous.existingImage === target.existingImage &&
      previous.existingImageKind === target.existingImageKind
    next[target.key] = {
      ...selection,
      replace: selection.replace && samePhoto && !resetReplacements,
    }
  }
  return next
}

module.exports = {
  createCatalogImportApi,
  reconcileImageOverrides,
  syncImageSelections,
}
