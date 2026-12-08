import EasyAccess, { defaultMutations } from 'vuex-easy-access'
import {
  DEFAULT_DISCOUNT_PERCENTAGES,
  normalizeDiscountPercentages,
} from '../helpers/discount'
import { normalizeShopTheme } from '../helpers/shopThemes'
const { cashPrintDestinationForUser } = require('../helpers/smartPrint')
const isEnabled = (value) => [true, 1, '1', 'true'].includes(value)

function printerDestinations(value) {
  try {
    const destinations = typeof value === 'string' ? JSON.parse(value) : value
    return Array.isArray(destinations) ? destinations : []
  } catch {
    return []
  }
}

export const state = () => ({
  message: null,
  shop_name: '',
  shop_adress: '',
  shop_siret: '',
  shop_naf: '',
  shop_vat_number: '',
  receipt_review_qr_url: '',
  receipt_review_qr_label: '',
  cash_register_number: '',
  shop_phone: '',
  shop_mail: '',
  shop_description: '',
  shop_hours: '',
  shop_social_media: '',
  shop_theme: normalizeShopTheme(),
  shop_payment_methods: '',
  shop_discount_percentages: DEFAULT_DISCOUNT_PERCENTAGES,
  shop_profile_image: '',
  shop_status: '',
  shop_printer_ip: '',
  smart_print_app: '',
  kitchen_printer_mode: 'default',
  kitchen_printer_ip: '',
  cash_printer_destinations: [],
  kitchen_printer_destinations: [],
  auto_print_order_tickets: false,
  activate_tva: false,
  kitchen_closed: false,
  clickAndCollectServicePoint: null,
  qr_payment_mode: 'stripe_before_order',
  active_payment_provider: 'stripe',
  qr_payment_provider: null,
  mollie_qr_bank_methods: [],
  stripe_connected: false,
  stripe_onboarding_complete: false,
  stripe_charges_enabled: false,
  stripe_payouts_enabled: false,
  stripe_account_id: '',
})
export const getters = {
  cashPrintDestination: (state, getters, rootState) => cashPrintDestinationForUser(state, rootState.users?.user),
  cashPrintGroup: state => state.cash_printer_destinations?.length
    ? state.cash_printer_destinations : state.shop_printer_ip,
  kitchenPrintDestination: state => state.kitchen_printer_destinations?.length
    ? state.kitchen_printer_destinations : state.kitchen_printer_ip,
}

export const mutations = { ...defaultMutations(state()) }
export const plugins = [EasyAccess()]
export const actions = {
  getCurrentShopInfo({ dispatch }, options) {
    if (options?.qrCheckoutRequest) return dispatch('getShopInfoClickAndCollect', options)

    const access = parseInt(localStorage.getItem('access'))
    const shopId = localStorage.getItem('shopid')
    const sessionSubject = localStorage.getItem('session_subject')

    if (access === 0) {
      return dispatch('getShopInfo')
    }

    if (shopId && (sessionSubject === 'service_point' || [1, 4, 5].includes(access))) {
      return dispatch('getShopInfoClickAndCollect', {
        shopId,
        token: localStorage.getItem('token'),
      })
    }

    return dispatch('getShopInfo')
  },
  getShopInfo({ dispatch }) {
    return this.$axios
      .get('/baseurl/api/v1/shopInfo', {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`,
        },
      })
      .then((response) => {
        dispatch(
          'set/active_payment_provider',
          response.data.data[0].active_payment_provider === 'mollie' ? 'mollie' : 'stripe'
        )
        dispatch('set/qr_payment_provider', response.data.data[0].qr_payment_provider || null)
        dispatch('set/mollie_qr_bank_methods', [])
        console.log('Shop Info received', response)
        // dispatch('set/insertId', response.data.data.insertId)
        dispatch('set/shop_name', response.data.data[0].shop_name)
        dispatch('set/shop_adress', response.data.data[0].shop_adress)
        dispatch('set/shop_siret', response.data.data[0].shop_siret)
        dispatch('set/shop_naf', response.data.data[0].shop_naf || '')
        dispatch(
          'set/shop_vat_number',
          response.data.data[0].shop_vat_number || ''
        )
        dispatch(
          'set/receipt_review_qr_url',
          response.data.data[0].receipt_review_qr_url || ''
        )
        dispatch(
          'set/receipt_review_qr_label',
          response.data.data[0].receipt_review_qr_label || ''
        )
        dispatch(
          'set/cash_register_number',
          response.data.data[0].cash_register_number || ''
        )
        dispatch('set/activate_tva', response.data.data[0].activate_tva)
        dispatch('set/shop_phone', response.data.data[0].shop_phone)
        dispatch('set/shop_status', response.data.data[0].shop_status)
        dispatch('set/kitchen_closed', response.data.data[0].kitchen_closed)
        dispatch('set/shop_mail', response.data.data[0].shop_mail)
        dispatch('set/shop_description', response.data.data[0].shop_description)
        console.log('Open Hours', JSON.parse(response.data.data[0].hours))
        dispatch('set/shop_hours', JSON.parse(response.data.data[0].hours))
        dispatch(
          'set/shop_social_media',
          JSON.parse(response.data.data[0].shop_social_media)
        )
        dispatch(
          'set/shop_theme',
          normalizeShopTheme(response.data.data[0].shop_theme)
        )
        dispatch('set/shop_printer_ip', response.data.data[0].shop_printer_ip)
        dispatch('set/cash_printer_destinations', printerDestinations(response.data.data[0].cash_printer_destinations))
        dispatch('set/kitchen_printer_destinations', printerDestinations(response.data.data[0].kitchen_printer_destinations))
        dispatch('set/smart_print_app', response.data.data[0].smart_print_app)
        dispatch(
          'set/kitchen_printer_mode',
          response.data.data[0].kitchen_printer_mode || 'default'
        )
        dispatch(
          'set/kitchen_printer_ip', response.data.data[0].kitchen_printer_ip || ''
        )
        dispatch(
          'set/auto_print_order_tickets',
          isEnabled(response.data.data[0].auto_print_order_tickets)
        )
        dispatch(
          'set/shop_payment_methods',
          JSON.parse(response.data.data[0].shop_payment_methods)
        )
        dispatch(
          'set/shop_discount_percentages',
          normalizeDiscountPercentages(
            response.data.data[0].discount_percentages
              ? JSON.parse(response.data.data[0].discount_percentages)
              : DEFAULT_DISCOUNT_PERCENTAGES
          )
        )
        dispatch(
          'set/shop_profile_image',
          response.data.data[0].shop_profile_image
        )
        dispatch(
          'set/qr_payment_mode',
          response.data.data[0].qr_payment_mode || 'stripe_before_order'
        )
        dispatch(
          'set/clickAndCollectServicePoint',
          response.data.data[0].clickAndCollectServicePoint
        )
        dispatch(
          'set/stripe_account_id',
          response.data.data[0].stripe_account_id || ''
        )
        dispatch(
          'set/stripe_onboarding_complete',
          response.data.data[0].stripe_onboarding_complete || false
        )
        dispatch(
          'set/stripe_charges_enabled',
          response.data.data[0].stripe_charges_enabled || false
        )
        dispatch(
          'set/stripe_payouts_enabled',
          response.data.data[0].stripe_payouts_enabled || false
        )
        return true
      })
      .catch((error) => {
        console.log('Error', error)
        dispatch('set/message', error.response)
        return false
      })
  },
  getShopInfoClickAndCollect({ dispatch: write }, params) {
    const { shopId, token, qrCheckoutRequest, timeout, stageInitialData } =
      typeof params === 'object' ? params : { shopId: params }
    const dispatch = stageInitialData
      ? (type, value) => stageInitialData(() => write(type, value))
      : write
    return this.$axios
      .get(`/baseurl/api/v1/shopInfo/click-and-collect/${shopId}`, {
        ...(qrCheckoutRequest && { qrCheckoutRequest: true, timeout }),
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      })
      .then((response) => {
        if (qrCheckoutRequest && (
          response?.data?.success !== true ||
          typeof response.data.data?.shop_name !== 'string'
        )) return false
        dispatch(
          'set/active_payment_provider',
          response.data.data.active_payment_provider === 'mollie' ? 'mollie' : 'stripe'
        )
        dispatch('set/qr_payment_provider', response.data.data.qr_payment_provider || null)
        dispatch('set/mollie_qr_bank_methods', response.data.data.mollie_qr_bank_methods || [])
        if (!qrCheckoutRequest) console.log('Shop Info received CLick and Collect', response)
        // dispatch('set/insertId', response.data.data.insertId)
        dispatch('set/shop_name', response.data.data.shop_name)
        dispatch('set/shop_adress', response.data.data.shop_adress)
        dispatch('set/shop_siret', response.data.data.shop_siret)
        dispatch('set/shop_naf', response.data.data.shop_naf || '')
        dispatch(
          'set/shop_vat_number',
          response.data.data.shop_vat_number || ''
        )
        dispatch(
          'set/receipt_review_qr_url',
          response.data.data.receipt_review_qr_url || ''
        )
        dispatch(
          'set/receipt_review_qr_label',
          response.data.data.receipt_review_qr_label || ''
        )
        dispatch(
          'set/cash_register_number',
          response.data.data.cash_register_number || ''
        )
        dispatch('set/shop_phone', response.data.data.shop_phone)
        dispatch('set/shop_status', response.data.data.shop_status)
        dispatch('set/kitchen_closed', response.data.data.kitchen_closed)
        dispatch('set/shop_mail', response.data.data.shop_mail)
        dispatch('set/shop_description', response.data.data.shop_description)
        dispatch('set/shop_printer_ip', response.data.data.shop_printer_ip)
        dispatch('set/cash_printer_destinations', printerDestinations(response.data.data.cash_printer_destinations))
        dispatch('set/kitchen_printer_destinations', printerDestinations(response.data.data.kitchen_printer_destinations))
        dispatch('set/smart_print_app', response.data.data.smart_print_app)
        dispatch(
          'set/kitchen_printer_mode',
          response.data.data.kitchen_printer_mode || 'default'
        )
        dispatch(
          'set/kitchen_printer_ip', response.data.data.kitchen_printer_ip || ''
        )
        dispatch('set/activate_tva', response.data.data.activate_tva)
        console.log('Open Hours', JSON.parse(response.data.data.hours))
        dispatch('set/shop_hours', JSON.parse(response.data.data.hours))
        dispatch(
          'set/shop_payment_methods',
          JSON.parse(response.data.data.shop_payment_methods)
        )
        dispatch(
          'set/shop_discount_percentages',
          normalizeDiscountPercentages(
            response.data.data.discount_percentages
              ? JSON.parse(response.data.data.discount_percentages)
              : DEFAULT_DISCOUNT_PERCENTAGES
          )
        )
        dispatch(
          'set/shop_profile_image',
          response.data.data.shop_profile_image
        )
        dispatch(
          'set/qr_payment_mode',
          response.data.data.qr_payment_mode || 'stripe_before_order'
        )
        dispatch(
          'set/clickAndCollectServicePoint',
          response.data.data.clickAndCollectServicePoint
        )
        dispatch(
          'set/shop_social_media',
          JSON.parse(response.data.data.shop_social_media)
        )
        dispatch(
          'set/shop_theme',
          normalizeShopTheme(response.data.data.shop_theme)
        )
        dispatch(
          'set/stripe_charges_enabled',
          response.data.data.stripe_charges_enabled || false
        )
        dispatch(
          'set/auto_print_order_tickets',
          isEnabled(response.data.data.auto_print_order_tickets)
        )
        return true
      })
      .catch((error) => {
        if (qrCheckoutRequest) return false
        console.log('Error', error)
        dispatch('set/message', error.response)
        return false
      })
  },
  updateShopInfo({ dispatch }, params) {
    return this.$axios
      .patch('/baseurl/api/v1/updateShopInfo', params.data, {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`,
        },
      })
      .then(async (response) => {
        dispatch('set/message', response.data.message)
        await dispatch('getShopInfo')
        dispatch(
          'notifications/success',
          'Paramètres de la boutique enregistrés.',
          {
            root: true,
          }
        )
        return true
      })
      .catch((error) => {
        dispatch('set/message', error.response.data.message)
        return false
      })
  },
  getStripeConnectStatus({ dispatch }) {
    return this.$axios
      .get('/baseurl/api/v1/stripe/connect/status', {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`,
        },
      })
      .then((response) => {
        const data = response.data.data
        dispatch('set/stripe_connected', data.connected)
        dispatch('set/stripe_onboarding_complete', data.onboarding_complete)
        dispatch('set/stripe_charges_enabled', data.charges_enabled)
        dispatch('set/stripe_payouts_enabled', data.payouts_enabled)
        dispatch('set/stripe_account_id', data.stripe_account_id || '')
        return data
      })
      .catch((error) => {
        dispatch('set/message', error.response?.data?.message)
        return null
      })
  },
  createStripeOnboardingLink({ dispatch }) {
    return this.$axios
      .post(
        '/baseurl/api/v1/stripe/connect/onboarding-link',
        {},
        {
          headers: {
            Authorization: `Bearer ${localStorage.getItem('token')}`,
          },
        }
      )
      .then((response) => response.data.data)
      .catch((error) => {
        dispatch('set/message', error.response?.data?.message)
        return null
      })
  },
}
