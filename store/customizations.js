import EasyAccess, { defaultMutations } from 'vuex-easy-access'

export const state = () => ({
  dataSteps: [],
  selectedStepId: null,
  loading: false,
  message: '',
})

export const mutations = { ...defaultMutations(state()) }
export const plugins = [EasyAccess()]

const authorizationHeaders = () => ({
  Authorization: `Bearer ${localStorage.getItem('token')}`,
})

const getErrorMessage = (error) =>
  (error.response && error.response.data && error.response.data.message) ||
  'Une erreur est survenue.'

const saveStepCatalog = async (axios, dispatch, { path, method, data, refreshSteps }) => {
  try {
    const response = await axios.request({
      method,
      url: `/baseurl/api/v1/customization-steps/${path}`,
      data,
      headers: authorizationHeaders(),
    })
    const refreshes = [dispatch('products/getProducts', { preserveOnError: true }, { root: true })]
    if (refreshSteps) refreshes.push(dispatch('getSteps', { preserveOnError: true }))
    const refreshed = (await Promise.all(refreshes)).every(Boolean)
    dispatch(
      refreshed ? 'notifications/success' : 'notifications/warning',
      refreshed
        ? response.data.message
        : 'Modifications enregistrées. Rechargez la page pour voir la liste à jour.',
      { root: true }
    )
    return true
  } catch (error) {
    dispatch('set/message', getErrorMessage(error))
    return false
  }
}

const saveStepProducts = (axios, dispatch, { id, productIds }, method) =>
  saveStepCatalog(axios, dispatch, {
    method,
    path: `${id}/products`,
    data: { product_ids: productIds },
  })

const mutationOptions = (params) => ({
  refresh: !params || params.refresh !== false,
  notify: !params || params.notify !== false,
})

export const actions = {
  async getSteps({ dispatch }, options) {
    dispatch('set/loading', true)
    try {
      const response = await this.$axios.get(
        '/baseurl/api/v1/customization-steps',
        { headers: authorizationHeaders() }
      )
      dispatch('set/dataSteps', response.data.data || [])
      dispatch('set/message', response.data.message)
      return true
    } catch (error) {
      dispatch('set/message', getErrorMessage(error))
      if (!options?.preserveOnError) dispatch('set/dataSteps', [])
      return false
    } finally {
      dispatch('set/loading', false)
    }
  },

  async createStep({ dispatch }, data) {
    try {
      const response = await this.$axios.post(
        '/baseurl/api/v1/customization-steps',
        data,
        { headers: authorizationHeaders() }
      )
      dispatch('set/message', response.data.message)
      await dispatch('getSteps')
      dispatch('notifications/success', response.data.message, { root: true })
      return true
    } catch (error) {
      dispatch('set/message', getErrorMessage(error))
      return false
    }
  },

  async updateStep({ dispatch }, params) {
    const options = mutationOptions(params)
    try {
      const response = await this.$axios.patch(
        `/baseurl/api/v1/customization-steps/${params.id}`,
        params.data,
        { headers: authorizationHeaders() }
      )
      dispatch('set/message', response.data.message)
      if (options.refresh) await dispatch('getSteps')
      if (options.notify) {
        dispatch('notifications/success', response.data.message, {
          root: true,
        })
      }
      return true
    } catch (error) {
      dispatch('set/message', getErrorMessage(error))
      return false
    }
  },

  async duplicateStep({ dispatch }, id) {
    try {
      const response = await this.$axios.post(
        `/baseurl/api/v1/customization-steps/${id}/duplicate`,
        null,
        { headers: authorizationHeaders() }
      )
      if (!(await dispatch('getSteps', { preserveOnError: true }))) {
        dispatch(
          'notifications/warning',
          'Étape dupliquée. Rechargez la liste pour afficher la copie.',
          { root: true }
        )
        return null
      }
      dispatch('notifications/success', response.data.message, { root: true })
      return response.data.data.id
    } catch (error) {
      dispatch('set/message', getErrorMessage(error))
      return null
    }
  },

  saveDefaultOrder({ dispatch }, stepIds) {
    return saveStepCatalog(this.$axios, dispatch, {
      method: 'patch',
      path: 'default-order',
      data: { step_ids: stepIds },
      refreshSteps: true,
    })
  },

  applyDefaultOrder({ dispatch }, productIds) {
    return saveStepCatalog(this.$axios, dispatch, {
      method: 'post',
      path: 'apply-default-order',
      data: { product_ids: productIds },
    })
  },

  attachStepToProducts({ dispatch }, params) {
    return saveStepProducts(this.$axios, dispatch, params, 'post')
  },

  removeStepFromProducts({ dispatch }, params) {
    return saveStepProducts(this.$axios, dispatch, params, 'delete')
  },

  async deleteStep({ dispatch }, id) {
    try {
      const response = await this.$axios.delete(
        `/baseurl/api/v1/customization-steps/${id}`,
        { headers: authorizationHeaders() }
      )
      dispatch('set/message', response.data.message)
      await dispatch('getSteps')
      dispatch('notifications/success', response.data.message, { root: true })
      return true
    } catch (error) {
      dispatch('set/message', getErrorMessage(error))
      return false
    }
  },

  async createChoice({ dispatch }, params) {
    try {
      const response = await this.$axios.post(
        `/baseurl/api/v1/customization-steps/${params.stepId}/choices`,
        params.data,
        { headers: authorizationHeaders() }
      )
      dispatch('set/message', response.data.message)
      await dispatch('getSteps')
      dispatch('notifications/success', response.data.message, { root: true })
      return true
    } catch (error) {
      dispatch('set/message', getErrorMessage(error))
      return false
    }
  },

  async updateChoice({ dispatch }, params) {
    const options = mutationOptions(params)
    try {
      const response = await this.$axios.patch(
        `/baseurl/api/v1/customization-choices/${params.id}`,
        params.data,
        { headers: authorizationHeaders() }
      )
      dispatch('set/message', response.data.message)
      if (options.refresh) await dispatch('getSteps')
      if (options.notify) {
        dispatch('notifications/success', response.data.message, {
          root: true,
        })
      }
      return true
    } catch (error) {
      dispatch('set/message', getErrorMessage(error))
      return false
    }
  },

  async deleteChoice({ dispatch }, id) {
    try {
      const response = await this.$axios.delete(
        `/baseurl/api/v1/customization-choices/${id}`,
        { headers: authorizationHeaders() }
      )
      dispatch('set/message', response.data.message)
      await dispatch('getSteps')
      dispatch('notifications/success', response.data.message, { root: true })
      return true
    } catch (error) {
      dispatch('set/message', getErrorMessage(error))
      return false
    }
  },

  async deleteChoicePermanently({ dispatch }, id) {
    try {
      const response = await this.$axios.delete(
        `/baseurl/api/v1/customization-choices/${id}/permanent`,
        { headers: authorizationHeaders() }
      )
      dispatch('set/message', response.data.message)
      await dispatch('getSteps')
      dispatch('notifications/success', response.data.message, { root: true })
      return true
    } catch (error) {
      dispatch('set/message', getErrorMessage(error))
      return false
    }
  },
}
