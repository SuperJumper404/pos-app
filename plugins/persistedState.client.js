import createPersistedState from 'vuex-persistedstate'
const {
  parsePersistedState,
  sanitizePersistedState,
  serializePersistedState,
} = require('../helpers/persistedState')
const { saveTableCheckoutDraft, restoreTableCheckoutDraft } = require('../helpers/tableCheckoutDraft')

export default ({ store }) => {
  createPersistedState({
    filter: ({ type }) => !/^(customer|loyalty|delivery|courier)\//.test(type),
    subscriber: store => handler => store.subscribe((mutation, state) => {
      saveTableCheckoutDraft(window.localStorage, mutation, state)
      handler(mutation, state)
    }),
    getState(key, storage) {
      const rawState = storage.getItem(key)
      const state = parsePersistedState(rawState)

      if (rawState && !state) {
        storage.removeItem(key)
      }

      return restoreTableCheckoutDraft(storage, sanitizePersistedState(state))
    },
    setState(key, state, storage) {
      storage.setItem(key, serializePersistedState(sanitizePersistedState(state)))
    },
  })(store)
}
