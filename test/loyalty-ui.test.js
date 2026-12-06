const assert = require('assert')
const fs = require('fs')
const path = require('path')
const vm = require('vm')
const { test } = require('node:test')
const babel = require('@babel/core')
const root = path.resolve(__dirname, '..')
function load(relative) {
  const filename = path.join(root, relative)
  let source = fs.readFileSync(filename, 'utf8')
  if (relative.endsWith('.vue')) source = require('vue-template-compiler').parseComponent(source).script.content
  const code = babel.transformSync(source, { babelrc: false, configFile: false, plugins: ['@babel/plugin-transform-modules-commonjs'] }).code
  const module = { exports: {} }
  vm.compileFunction(code, ['module', 'exports', 'require'])(module, module.exports,
    name => name === '@/helpers/clientPhone' ? require('../helpers/clientPhone') : name.startsWith('@/') ? {} :
      name === './delivery' ? { buildDeliveryApi: () => ({}) } : require(name.startsWith('.') ? path.resolve(path.dirname(filename), name) : name))
  return module.exports
}
function fixture(reply) {
  const module = load('store/loyalty.js')
  const state = module.state()
  const calls = []
  const rootState = { customer: { shopId: 7, epoch: 1, session: { shopId: 7, customerId: '12', csrfToken: 'csrf' } },
    users: { user: { id: 2, shopid: 7, access: 0, session_subject: 'staff' } }, cart: { items: [{ id: 9 }], table: 'keep' } }
  const commit = (name, data) => {
    if (name === 'customer/PRIVATE_RESET') { rootState.customer.session = null; rootState.customer.epoch++; return }
    module.mutations[name](state, data)
  }
  const context = { state, rootState, commit }
  const host = { $customerApi: { request: request => { calls.push(request); return Promise.resolve(reply ? reply(request) : { id: 'member', balance: 20 }) } },
    $deliveryApi: { request: request => { calls.push(request); return Promise.resolve({ data: { success: true, data: { id: 'member', balance: 20 } } }) } } }
  const dispatch = (name, payload) => module.actions[name].call(host, context, payload)
  return { state, rootState, calls, dispatch, actions: module.actions }
}

const phoneSession = { subject: 'loyalty', shopId: 7, customerId: '12', memberId: '00000000-0000-4000-8000-000000000012', csrfToken: 'a'.repeat(64), expiresAt: '2099-01-01T00:00:00Z' }
test('phone enrolment and Wallet need only the table and loyalty session, never a customer email login', async () => {
  const f = fixture(request => request.path.startsWith('/shopInfo/') ? { shop_name: 'Restaurant' } :
    request.path.includes('/wallet/') ? { provider: 'apple', passBase64: 'fake' } :
    { member: { id: phoneSession.memberId, balance: 20 }, program: { enabled: true }, session: phoneSession, canEnroll: true })
  assert.equal(typeof f.actions.loadPhoneMember, 'function')
  f.rootState.customer.session = null
  f.rootState.users.user = { shopid: 7, session_subject: 'service_point', order_source: 'table_qr', token: 'signed-table' }
  const originalCart = JSON.stringify(f.rootState.cart)
  await f.dispatch('loadPhoneMember', { shopId: 7 })
  await f.dispatch('enrollPhone', { shopId: 7, phone: '06 12 34 56 78', marketingConsent: false })
  const posted = f.calls.find(call => call.method === 'post' && call.path === '/customer/loyalty/phone')
  assert.deepEqual(posted.body, { phone: '06 12 34 56 78', countryCode: 'FR', marketingConsent: false })
  assert.equal(posted.tableSessionToken, 'signed-table'); assert.equal(posted.shopId, 7)
  assert.equal(f.rootState.customer.session, null); assert.equal(f.state.member.id, phoneSession.memberId)
  await f.dispatch('phoneWallet', 'apple')
  assert.equal(f.calls.at(-1).csrfToken, phoneSession.csrfToken)
  assert.equal(f.calls.at(-1).path, '/customer/loyalty/phone/wallet/apple')
  assert.equal(JSON.stringify(f.rootState.cart), originalCart)
  assert(!f.calls.some(call => /customer-auth|challenges|verify/.test(call.path)))
})

test('phone enrolment is absent on the kiosk and late replies cannot restore another table context', async () => {
  let finish
  const f = fixture(() => new Promise(resolve => { finish = resolve }))
  assert.equal(typeof f.actions.enrollPhone, 'function')
  f.rootState.users.user = { shopid: 7, session_subject: 'service_point', order_source: 'borne', token: 'signed-kiosk' }
  assert.equal(await f.dispatch('enrollPhone', { shopId: 7, phone: '0612345678' }), null); assert.equal(f.calls.length, 0)
  f.rootState.users.user.order_source = 'table_qr'
  const pending = f.dispatch('loadPhoneMember', { shopId: 7 })
  await f.dispatch('reset'); f.rootState.users.user.shopid = 8
  finish({ member: { id: phoneSession.memberId }, session: phoneSession, program: { enabled: true } })
  assert.equal(await pending, null); assert.equal(f.state.member, null)
})

test('a card with accrued points retries enrollment with the verified customer session', async () => {
  const f = fixture(request => {
    if (!request.csrfToken) throw Object.assign(new Error('Verification required'), { code: 'LOYALTY_PHONE_VERIFICATION_REQUIRED', status: 403 })
    return { member: { id: phoneSession.memberId, balance: 30 }, program: { enabled: true }, session: phoneSession }
  })
  const originalSession = f.rootState.customer.session
  f.rootState.customer.session = null
  f.rootState.users.user = { shopid: 7, session_subject: 'service_point', order_source: 'table_qr', token: 'signed-table' }
  const payload = { shopId: 7, phone: '06 12 34 56 78' }
  assert.equal(await f.dispatch('enrollPhone', payload), null)
  assert.equal(f.state.phoneToVerify, '+33612345678')
  assert.equal(f.state.member, null)
  f.rootState.customer.session = originalSession
  assert.equal((await f.dispatch('enrollPhone', payload)).balance, 30)
  assert.equal(f.calls.at(-1).csrfToken, originalSession.csrfToken)
  assert.equal(f.state.phoneToVerify, '')
})

test('phone entry is the sole enrolment form in loyalty screens and submits no email or code', async () => {
  const file = path.join(root, 'components/loyalty/LoyaltyPhoneAccess.vue'); assert(fs.existsSync(file))
  const options = load('components/loyalty/LoyaltyPhoneAccess.vue').default; const calls = []
  const ctx = { ...options.data(), phone: '0612345678', shopId: 7, marketingConsent: false, disabled: false, loyalty: { busy: false },
    $refs: { form: { validate: () => true } }, $emit() {}, $store: { dispatch: (...args) => { calls.push(args); return Promise.resolve({ id: phoneSession.memberId }) } } }
  await options.methods.submit.call(ctx)
  assert.equal(calls[0][0], 'loyalty/enrollPhone'); assert.deepEqual(calls[0][1], { shopId: 7, phone: '0612345678', countryCode: 'FR', marketingConsent: false })
  for (const relative of ['pages/compte/fidelite.vue', 'components/loyalty/LoyaltyCheckout.vue']) {
    const source = fs.readFileSync(path.join(root, relative), 'utf8'); assert.doesNotMatch(source, /CustomerCodeLogin|customer-code-login|customer\/loadSession/)
  }
})
test('QR checkout looks up a completed phone without requesting a new card', async () => {
  const f = fixture(() => ({ member: null, program: { enabled: true }, canEnroll: true }))
  f.rootState.users.user = { shopid: 7, session_subject: 'service_point', order_source: 'table_qr', token: 'signed-table' }
  const result = await f.dispatch('restoreCheckoutPhone', { shopId: 7, phone: '+33612345678' })
  assert.equal(result.member, null)
  assert.equal(f.state.phoneSession, null)
  assert.deepEqual(f.calls[0].body, { phone: '+33612345678', restoreOnly: true })
  assert.equal(f.calls[0].tableSessionToken, 'signed-table')
  const source = fs.readFileSync(path.join(root, 'components/loyalty/LoyaltyCheckout.vue'), 'utf8')
  assert.doesNotMatch(source, /Utiliser ma fidélité|Continuer sans compte/)
  assert.match(source, /Obtenir ma carte/)
})
test('the QR section waits for the current number and offers enrollment only when no card exists', async () => {
  const Vue = require('vue')
  const options = load('components/loyalty/LoyaltyCheckout.vue').default
  const calls = []
  let release
  const first = new Promise(resolve => { release = resolve })
  const loyalty = Vue.observable({ program: { enabled: true }, canEnroll: true, member: null, phoneSession: null })
  const component = new Vue({
    ...options,
    propsData: { shopId: 7, phone: '', quoteContext: {}, phoneResult: null },
    beforeCreate() {
      this.$store = { state: { loyalty }, dispatch(action, params) {
        if (action === 'loyalty/reset') return null
        calls.push({ action, phone: params.phone })
        return calls.length === 1 ? first : Promise.resolve({ member: null })
      } }
    },
  })
  const selectPhone = (phone, hasCard) => {
    component.phone = phone
    component.phoneResult = { status: 'resolved', phone, pointsRequireVerification: hasCard }
  }
  try {
    selectPhone('+3361234', true)
    await Vue.nextTick()
    assert.deepEqual(calls, [])
    selectPhone('+33612345678', true)
    await Vue.nextTick()
    assert.equal(component.checkingCard, true)
    assert.equal(component.canOfferCard, false)
    selectPhone('+33623456789', true)
    await Vue.nextTick()
    assert.equal(calls.length, 1)
    release({ member: null })
    await first
    await new Promise(resolve => setImmediate(resolve))
    assert.deepEqual(calls, [
      { action: 'loyalty/restoreCheckoutPhone', phone: '+33612345678' },
      { action: 'loyalty/restoreCheckoutPhone', phone: '+33623456789' },
    ])
    assert.equal(component.phoneWithoutCard, '+33623456789')
    assert.equal(component.canOfferCard, true)
    selectPhone('+33634567890', false)
    await Vue.nextTick()
    assert.equal(calls.length, 2)
    assert.equal(component.canOfferCard, true)
  } finally { component.$destroy() }
})
test('personal loyalty retains cart/table and uses customer csrf without staff credentials', async () => {
  const f = fixture()
  const before = JSON.stringify(f.rootState.cart)
  await f.dispatch('loadMember')
  assert.equal(f.calls[0].path, '/customer/loyalty')
  assert.equal(f.calls[0].shopId, 7)
  assert.equal(f.calls[0].csrfToken, 'csrf')
  assert.equal(JSON.stringify(f.rootState.cart), before)
  assert.equal(f.state.member.id, 'member')
})
test('only a table QR context accompanies personal loyalty enrollment and consent is explicit', async () => {
  const f = fixture()
  f.rootState.users.user = { shopid: 7, session_subject: 'service_point', order_source: 'table_qr', token: 'signed-table' }
  await f.dispatch('enroll', { marketingConsent: true })
  assert.equal(f.calls[0].tableSessionToken, 'signed-table')
  assert.deepEqual(f.calls[0].body, { marketingConsent: true })
  f.rootState.users.user.order_source = 'borne'
  await f.dispatch('loadMember')
  assert.equal(f.calls[1].tableSessionToken, undefined)
})
test('customer transport sends a table credential only when explicitly supplied', async () => {
  const { buildCustomerApi } = load('plugins/customerApi.client.js')
  const received = []
  const api = buildCustomerApi({ baseURL: 'https://api.example.test', adapter: config => { received.push(config); return Promise.resolve({ data: { success: true, data: {} }, status: 200, config, headers: {} }) } })
  await api.request({ method: 'post', path: '/customer/loyalty', shopId: 7, csrfToken: 'csrf', tableSessionToken: 'signed-table', body: {} })
  await api.request({ path: '/customer/addresses', shopId: 7 })
  assert.equal(received[0].headers['X-Table-Session'], 'signed-table')
  assert.equal(received[1].headers['X-Table-Session'], undefined)
  assert.equal(received[0].headers.Authorization, undefined)
})
test('late replies cannot restore another restaurants member', async () => {
  let finish
  const f = fixture(() => new Promise(resolve => { finish = resolve }))
  const pending = f.dispatch('loadMember')
  f.rootState.customer.shopId = 8
  f.rootState.customer.epoch++
  finish({ id: 'wrong-restaurant', balance: 400 })
  assert.equal(await pending, null)
  assert.equal(f.state.member, null)
})
test('scan is read-only and spending requires explicit confirmation', async () => {
  const f = fixture()
  await f.dispatch('lookup', 'a'.repeat(64))
  assert.equal(f.calls.length, 1)
  assert.equal(f.calls[0].path, '/loyalty/lookup')
  await f.dispatch('reserve', { orderId: 9, rewardId: 'reward', confirmed: false })
  assert.equal(f.calls.length, 1)
  await f.dispatch('reserve', { orderId: 9, rewardId: 'reward', confirmed: true })
  assert.equal(f.calls[1].body.confirmed, true)
})
test('saving a displayed program never submits server-owned version metadata', async () => {
  const f = fixture()
  await f.dispatch('saveProgram', { name: 'Restaurant', version: 3, enabled: true, pointsPerEuro: 2 })
  assert.equal(f.calls[0].body.version, undefined)
  assert.equal(f.calls[0].body.name, 'Restaurant')
})
test('checkout reward emits spending intent only after pricing and explicit confirmation', async () => {
  const { data, methods } = load('components/loyalty/LoyaltyRewardPicker.vue').default
  const events = []
  let resolveQuote
  const quote = { rewardId: 'reward', grossCents: 500, discountCents: 100, totalCents: 400, pointsCost: 15, programVersion: 3 }
  const context = { ...data(), disabled: false, rewards: [{ id: 'reward' }], quoteContext: {},
    $emit: (...event) => events.push(event), $store: { dispatch: (action, input) => {
      assert.equal(action, 'cart/previewLoyaltyReward')
      assert.equal(input.loyaltyRewardId, 'reward')
      return new Promise(resolve => { resolveQuote = resolve })
    } },
  }
  context.clear = methods.clear.bind(context)
  const pending = methods.preview.call(context, 'reward')
  methods.confirm.call(context)
  assert.equal(events.length, 0)
  resolveQuote(quote)
  await pending
  assert.equal(events.length, 0)
  methods.confirm.call(context)
  assert.deepEqual(events, [['change', quote]])
  context.clear()
  assert.deepEqual(events[1], ['change', null])

  const stale = methods.preview.call(context, 'reward')
  context.clear()
  resolveQuote(quote)
  await stale
  assert.equal(context.quote, null)
  assert.equal(events.length, 2)
})
test('unauthenticated personal request makes no loyalty call', async () => {
  const f = fixture()
  f.rootState.customer.session = null
  assert.equal(await f.dispatch('enroll'), null)
  assert.equal(f.calls.length, 0)
})
test('expired loyalty session returns customer to login without changing cart', async () => {
  const f = fixture(() => Promise.reject(Object.assign(new Error('Expired'), { status: 401 })))
  const cart = JSON.stringify(f.rootState.cart)
  await f.dispatch('loadMember')
  assert.equal(f.rootState.customer.session, null)
  assert.equal(JSON.stringify(f.rootState.cart), cart)
})
test('loyalty private state is excluded from browser persistence', () => {
  const { sanitizePersistedState } = require('../helpers/persistedState')
  assert.equal(sanitizePersistedState({ loyalty: { member: { qr: 'private' } }, cart: { table: 4 } }).loyalty, undefined)
})
test('new loyalty screens compile in Vue 2 and wallet entry does not recover an old table', () => {
  const compiler = require('vue-template-compiler')
  for (const relative of ['pages/compte/fidelite.vue', 'pages/fidelite.vue', 'components/loyalty/LoyaltyCheckout.vue', 'components/loyalty/LoyaltyPos.vue']) {
    const source = fs.readFileSync(path.join(root, relative), 'utf8')
    const sfc = compiler.parseComponent(source)
    assert.deepEqual(compiler.compile(sfc.template.content).errors, [], relative)
  }
  const page = fs.readFileSync(path.join(root, 'pages/compte/fidelite.vue'), 'utf8')
  assert.match(page, /Scanner le QR de votre table/)
  assert.doesNotMatch(page, /localStorage|selectedTable|cart\//)
})
