const assert = require('assert/strict')
const load = require('./helpers/vue-component')
const { component, ast } = load('pages/clients.vue', { ClientDirectory: {}, LoyaltyProgram: {} })
assert.equal(component.middleware, 'auth')
const admin = { isAdmin: true, tab: 0 }
for (const [section, index] of [['programme', 1], ['wallet', 2], ['notifications', 3]]) {
  component.watch['$route.query.tab'].handler.call(admin, section)
  assert.equal(admin.tab, index)
}
const staff = { isAdmin: false, tab: 0 }
component.watch['$route.query.tab'].handler.call(staff, 'notifications')
assert.equal(staff.tab, 0)
component.watch['$route.query.tab'].handler.call(admin, undefined)
assert.equal(admin.tab, 0)
assert.deepEqual(Array.from(component.data().tabs, tab => tab.label), ['Clients', 'Fidélité', 'Carte Wallet', 'Notifications'])
assert.equal(ast.children.filter(node => node.tag === 'v-tabs').length, 1)
const loyalty = load('components/loyalty/LoyaltyProgram.vue', { LoyaltyCardEditor: {}, LoyaltyCampaigns: {} })
assert.equal(loyalty.component.props.section.default, 'programme')
const hasTabs = node => node.tag === 'v-tabs' || (node.children || []).some(hasTabs)
assert.equal(hasTabs(loyalty.ast), false)
const navigation = []
const routerContext = {
  $route: { query: { tab: 'programme', source: 'client' } },
  $router: { replace: location => { navigation.push(location); return Promise.resolve() } },
}
component.watch.tab.call(routerContext, 3)
component.watch.tab.call(routerContext, 0)
assert.deepEqual(navigation, [{ query: { tab: 'notifications', source: 'client' } }, { query: { source: 'client' } }])
