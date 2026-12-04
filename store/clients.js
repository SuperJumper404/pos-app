export const namespaced = true
export const state = () => ({ items: [], total: 0, metrics: {}, capabilities: {}, needsImport: false,
  selected: null, candidates: [], query: { q: '', filter: 'all', page: 1, pageSize: 25, sortBy: 'lastOrderAt', sortDesc: true },
  loading: { list: false, detail: false, candidates: false, action: false, export: false, create: false, addresses: false, contact: false },
  errors: { list: '', detail: '', candidates: '', action: '', export: '', create: '', addresses: '', contact: '' },
  sequence: { list: 0, detail: 0, candidates: 0, action: 0, export: 0, create: 0, addresses: 0, contact: 0 }, epoch: 0, owner: null })
const identity = root => JSON.stringify(root.users && root.users.user)
export const mutations = {
  RESET(current) { Object.assign(current, { ...state(), epoch: current.epoch + 1 }) },
  OWNER(current, owner) { current.owner = owner },
  QUERY(current, query) { current.query = { ...current.query, ...query } },
  START(current, lane) { current.sequence[lane]++; current.loading[lane] = true; current.errors[lane] = '' },
  DONE(current, lane) { current.loading[lane] = false },
  ERROR(current, { lane, error }) { current.errors[lane] = error },
  LIST(current, result) {
    current.items = result.items || []; current.total = result.total || 0; current.metrics = result.metrics || {}
    current.capabilities = result.capabilities || {}; current.needsImport = result.needsImport === true
  },
  DETAIL(current, result) { current.selected = result },
  CONTACT(current, { id, name, phone }) {
    const client = current.selected?.client
    if (client?.customerId === id) {
      current.selected.client = { ...client, name: name || client.name, phone: phone || client.phone }
    }
  },
  CANDIDATES(current, result) { current.candidates = result.items || [] },
  CLEAR_DETAIL(current) {
    for (const lane of ['detail', 'candidates', 'contact']) {
      current.sequence[lane]++; current.loading[lane] = false; current.errors[lane] = ''
    }
    current.selected = null; current.candidates = []
  },
}
async function request(host, context, { lane, path = '', method = 'get', data, params, mutation, csv = false }) {
  const { state, rootState, commit } = context
  const user = rootState.users && rootState.users.user
  if (!user || !user.id || user.access == null || ![0, 1, 4, 5].includes(Number(user.access)) || ['service_point', 'customer'].includes(user.session_subject)) return null
  const owner = identity(rootState)
  if (state.owner !== owner) { commit('RESET'); commit('OWNER', owner) }
  if (lane) commit('START', lane)
  const epoch = state.epoch; const sequence = state.sequence[lane]
  const current = () => epoch === state.epoch && (!lane || sequence === state.sequence[lane]) && owner === identity(rootState)
  try {
    const response = await host.$axios.request({ method, url: `/baseurl/api/v1/clients${path}`, data, params,
      headers: { Authorization: `Bearer ${localStorage.getItem('token') || ''}` },
      ...(csv ? { responseType: 'text', transformResponse: [value => value] } : {}) })
    if (!current()) return null
    const result = csv ? response.data : response.data && response.data.data
    if (result == null || (!csv && typeof result !== 'object')) throw new Error('Réponse clients invalide. Réessayez.')
    if (mutation) commit(mutation, result)
    return result
  } catch (error) {
    if (lane && current()) commit('ERROR', { lane, error: error.response?.data?.message || error.message || 'Les clients sont indisponibles. Réessayez.' })
    return null
  } finally { if (lane && current()) commit('DONE', lane) }
}
export const actions = {
  create(context, data) { return request(this, context, { lane: 'create', method: 'post', data }) },
  updateContact(context, { customerId, ...data }) {
    return request(this, context, { lane: 'contact', path: `/${encodeURIComponent(customerId)}`, method: 'patch', data, mutation: 'CONTACT' })
  },
  addresses(context, id) { return request(this, context, { lane: 'addresses', path: `/${encodeURIComponent(id)}/addresses` }) },
  displayAddress(context, { customerId, addressId }) {
    return request(this, context, { path: `/${encodeURIComponent(customerId)}/addresses/${encodeURIComponent(addressId)}` })
  },
  reset({ commit }) { commit('RESET') },
  clearDetail({ commit }) { commit('CLEAR_DETAIL') },
  load(context, query = {}) {
    // Scope reset precedes query so a first request retains its explicit search.
    if (context.state.owner !== identity(context.rootState)) { context.commit('RESET'); context.commit('OWNER', identity(context.rootState)) }
    context.commit('QUERY', query)
    return request(this, context, { lane: 'list', params: { ...context.state.query }, mutation: 'LIST' })
  },
  detail(context, id) {
    context.commit('CLEAR_DETAIL')
    return request(this, context, { lane: 'detail', path: `/${encodeURIComponent(id)}`, mutation: 'DETAIL' })
  },
  searchCandidates(context, q) {
    return request(this, context, { lane: 'candidates', params: { q, page: 1, pageSize: 25 }, mutation: 'CANDIDATES' })
  },
  exportCsv(context) { return request(this, context, { lane: 'export', path: '/export', params: { ...context.state.query }, csv: true }) },
  linkContact(context, { contactKey, customerId }) {
    return request(this, context, { lane: 'action', path: `/contacts/${encodeURIComponent(contactKey)}/link`, method: 'post', data: { customerId } })
  },
}
