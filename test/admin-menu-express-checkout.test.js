const assert = require('assert')
const fs = require('fs')
const path = require('path')
const { compileFunction } = require('node:vm')
const { test } = require('node:test')
const Vue = require('vue')
const { parseComponent } = require('vue-template-compiler')
const { transformSync } = require('@babel/core')
const { staffLoyaltyMixin } = require('../helpers/staffLoyalty')
const packageJson = require('../package.json')

const root = path.resolve(__dirname, '..')
const menusSource = fs.readFileSync(path.join(root, 'pages', 'menus.vue'), 'utf8')
const historyTicketSource = fs.readFileSync(
  path.join(root, 'pages', 'history', 'ticket', '_id.vue'),
  'utf8'
)
const paymentMethodsSource = fs.readFileSync(
  path.join(root, 'helpers', 'paymentMethods.js'),
  'utf8'
)
const dashboardSource = fs.readFileSync(
  path.join(root, 'helpers', 'listdashboard.js'),
  'utf8'
)
const expressStart = menusSource.indexOf('<div v-if="isLargeProductView"')
const expressEnd = menusSource.indexOf('<template v-else>', expressStart)
const expressSource = menusSource.slice(expressStart, expressEnd)
const cartStart = menusSource.indexOf('class="express-checkout"')
const cartEnd = menusSource.indexOf('class="express-payment-grid"', cartStart)
const expressCartSource = menusSource.slice(cartStart, cartEnd)
const cartHeaderStart = menusSource.indexOf('class="express-cart-summary"')
const cartHeaderEnd = menusSource.indexOf(
  'class="express-cart-items-scroll"',
  cartHeaderStart
)
const expressCartHeaderSource = menusSource.slice(cartHeaderStart, cartHeaderEnd)
const commandActionsStart = menusSource.indexOf('class="express-command-actions"')
const commandActionsEnd = menusSource.indexOf(
  '<div class="express-products-scroll">',
  commandActionsStart
)
const expressCommandActionsSource = menusSource.slice(
  commandActionsStart,
  commandActionsEnd
)
const tableDialogStart = menusSource.indexOf('v-model="expressTableDialog"')
const tableDialogEnd = menusSource.indexOf(
  'v-model="expressServiceDialog"',
  tableDialogStart
)
const tableDialogSource = menusSource.slice(tableDialogStart, tableDialogEnd)
const serviceDialogStart = menusSource.indexOf('v-model="expressServiceDialog"')
const serviceDialogEnd = menusSource.indexOf(
  'v-model="customizationDialog"',
  serviceDialogStart
)
const serviceDialogSource = menusSource.slice(serviceDialogStart, serviceDialogEnd)
const paymentDialogStart = menusSource.indexOf('v-model="expressPaymentDialog"')
const paymentDialogEnd = menusSource.indexOf(
  'v-model="expressReceiptDialog"',
  paymentDialogStart
)
const paymentDialogSource = menusSource.slice(paymentDialogStart, paymentDialogEnd)

assert.doesNotMatch(
  menusSource,
  /Vue express|Vue classique|menu-view-toolbar/,
  'admin menus must not spend tablet space on the old express/classic header'
)
assert.match(
  menusSource,
  /express-cart-summary[\s\S]*?menu-panel-actions[\s\S]*?menu-panel-cart-button[\s\S]*?@click\.stop="openCart"[\s\S]*?mdi-cart-outline/,
  'admin menus must expose a compact cart shortcut inside the cart header'
)
assert.doesNotMatch(
  menusSource,
  /Voir les cards en grand|Retour prise rapide|menu-panel-mode-button|openMenuCart/,
  'admin menus must not show the large-card toggle in the cart header'
)
assert.match(
  menusSource,
  /productViewMode:\s*'all'/,
  'admin menus must open in express mode by default'
)
assert.match(
  menusSource,
  /canUseLargeProductView\(\)[\s\S]*?this\.\$vuetify\.breakpoint\.smAndUp/,
  'admin express mode must be available on tablet breakpoints'
)
assert.match(
  menusSource,
  /express-filter-row/,
  'express mode must keep categories as small rectangular choices at the top'
)
assert.match(
  menusSource,
  /v-if="isAdminView" class="express-command-bar"[\s\S]*?express-filter-row[\s\S]*?express-all-chip[\s\S]*?setExpressCategory\(null\)[\s\S]*?v-for="category in categories"[\s\S]*?setExpressCategory\(category\)[\s\S]*?express-command-actions/,
  'express admin mode must show All and admin shortcuts above categories'
)
assert.match(
  expressCommandActionsSource,
  /to="\/orders"[\s\S]*?aria-label="Voir les commandes"[\s\S]*?mdi-order-bool-descending[\s\S]*?to="\/cashregister"[\s\S]*?aria-label="Ouvrir le tiroir caisse"[\s\S]*?mdi-cash-register/,
  'express admin shortcuts must be icon-only buttons with accessible labels'
)
assert.match(
  expressCommandActionsSource,
  /<v-tooltip[\s\S]*?Commandes[\s\S]*?<v-tooltip[\s\S]*?Tiroir caisse/,
  'express admin shortcut icons must keep visible hover labels'
)
assert.doesNotMatch(
  expressCommandActionsSource,
  /<v-icon left>|class="express-command-button text-none"/,
  'express admin shortcuts must render icon-only buttons'
)
assert.match(
  menusSource,
  /express-workspace/,
  'express mode must use a stable workspace so only products scroll'
)
assert.match(
  menusSource,
  /'menu-page-container--express': isLargeProductView/,
  'express mode must remove container padding that wastes vertical space'
)
assert.match(
  menusSource,
  /:class="\{ 'menu-content-row--express': isLargeProductView \}"/,
  'express mode must remove the classic menu row spacing to use tablet height'
)
assert.match(
  menusSource,
  /\.menu-page-container--express[\s\S]*?padding-top:\s*0 !important[\s\S]*?padding-bottom:\s*0 !important/,
  'express mode must remove top and bottom container padding'
)
assert.match(
  menusSource,
  /\.menu-content-row--express[\s\S]*?margin-top:\s*0 !important/,
  'express mode must not keep top margin above the workspace'
)
assert.match(
  menusSource,
  /express-products-scroll/,
  'express products must have their own scroll area'
)
assert.match(
  menusSource,
  /\.express-products-scroll[\s\S]*?overflow-y:\s*auto/,
  'express product scroll area must scroll vertically by itself'
)
assert.match(
  menusSource,
  /\.express-workspace[\s\S]*?height:\s*calc\(100vh - 126px\)/,
  'express product workspace must use most of the viewport height'
)
assert.match(
  menusSource,
  /express-cart-card/,
  'express cart panel must have a fixed-height structure'
)
assert.match(
  menusSource,
  /express-cart-items-scroll/,
  'express cart items must have their own scroll area'
)
assert.match(
  menusSource,
  /\.express-cart-items-scroll[\s\S]*?overflow-y:\s*auto/,
  'express cart items must scroll without moving checkout actions'
)
assert.match(
  menusSource,
  /\.express-cart-card[\s\S]*?height:\s*calc\(100vh - 126px\) !important/,
  'express cart panel must use the same tall viewport height as products'
)
assert.match(
  menusSource,
  /\.express-checkout[\s\S]*?flex:\s*0 0 auto/,
  'express checkout actions must stay fixed under the cart scroll area'
)
assert.match(
  menusSource,
  /v-for="category in categories"[\s\S]*?setExpressCategory\(category\)/,
  'express mode must let staff jump between categories without accordions'
)
assert.match(
  menusSource,
  /\.express-filter-row[\s\S]*?flex-wrap:\s*wrap/,
  'express category filters must wrap when there are too many categories'
)
assert.match(
  menusSource,
  /expressProducts\(\)[\s\S]*?if \(!this\.activeExpressCategory\) return this\.dataProduct/,
  'express All filter must show every product'
)
assert.match(
  menusSource,
  /expressProducts\(\)[\s\S]*?String\(product\.category \|\| ''\)\.trim\(\) === this\.activeExpressCategory/,
  'express category filter must use normalized category names'
)
assert.match(
  menusSource,
  /ensureActiveExpressCategory\(\)[\s\S]*?this\.activeExpressCategory &&[\s\S]*?this\.activeExpressCategory = null/,
  'express category sync must preserve the All filter when no category is selected'
)
assert.match(
  menusSource,
  /expressTableDialog/,
  'express mode must open a tablet-friendly table picker dialog'
)
assert.match(
  menusSource,
  /openExpressTableDialog/,
  'express mode must expose a direct table picker action'
)
assert.match(
  menusSource,
  /expressServiceDialog/,
  'express mode must open a separate service picker dialog'
)
assert.match(
  menusSource,
  /openExpressServiceDialog/,
  'express mode must expose a direct service picker action'
)
assert.match(
  expressCartSource,
  /express-table-service-row[\s\S]*?selectedExpressTableName[\s\S]*?expressSelectedServiceLabel/,
  'express cart must show selected table and service side by side'
)
assert.match(
  expressCartSource,
  /express-table-button[\s\S]*?@click="openExpressTableDialog"[\s\S]*?express-service-button[\s\S]*?@click="openExpressServiceDialog"/,
  'express table and service buttons must open their own dialogs'
)
assert.doesNotMatch(
  expressCartSource,
  /express-checkout-heading|Finaliser|Destination, client et encaissement/,
  'express checkout action zone must not spend tablet space on a heading'
)
assert.match(
  expressCartSource,
  /express-checkout-actions/,
  'express checkout must group payment actions in a stronger action surface'
)
assert.match(
  expressCartSource,
  /express-cashout-button[\s\S]*?express-cashout-label[\s\S]*?Encaisser[\s\S]*?express-cashout-total[\s\S]*?formatCurrency\(expressPayableTotal\)/,
  'express checkout total must live inside the cash-out button'
)
assert.doesNotMatch(
  expressCartSource,
  /<div class="express-total-row">/,
  'express checkout must not render the total as a separate row'
)
assert.match(
  menusSource,
  /expressSelectedServiceLabel\(\)[\s\S]*?expressIsTakeaway[\s\S]*?['"]À emporter['"][\s\S]*?['"]Sur place['"]/,
  'express service button must show the current service choice'
)
assert.match(
  menusSource,
  /selectExpressTable\(table\)[\s\S]*?this\.expressSelectedTable = table\.id[\s\S]*?this\.expressTableDialog = false/,
  'express table picker must select the tapped table immediately'
)
assert.match(
  menusSource,
  /selectExpressService\(value\)[\s\S]*?this\.setExpressTakeaway\(value\)[\s\S]*?this\.expressServiceDialog = false/,
  'express service picker must select the tapped service and close the service dialog'
)
assert.match(
  serviceDialogSource,
  /@click="selectExpressService\(false\)"[\s\S]*?Sur place[\s\S]*?@click="selectExpressService\(true\)"[\s\S]*?emporter/,
  'service choices in the service dialog must close automatically after tap'
)
assert.doesNotMatch(
  tableDialogSource,
  /express-service-tile|Sur place|emporter/,
  'table dialog must only contain table choices'
)
assert.match(
  menusSource,
  /express-table-tile/,
  'express table picker must render tables as large touch tiles'
)
assert.doesNotMatch(
  expressSource,
  /<v-select[\s\S]*?expressSelectedTable/,
  'express table selection must not use a dropdown'
)
assert.match(
  menusSource,
  /v-model="expressPhone"/,
  'express mode must allow optional customer phone entry'
)
assert.match(
  expressCartSource,
  /express-customer-fields[\s\S]*?v-model="expressCustomer"[\s\S]*?v-model="expressPhone"/,
  'express customer and phone fields must be stacked in the checkout panel'
)
assert.match(
  menusSource,
  /\.express-customer-fields[\s\S]*?grid-template-columns:\s*1fr/,
  'express customer and phone fields must use one vertical column'
)
assert.match(
  menusSource,
  /v-model="expressCustomer"[\s\S]*?prepend-inner-icon="mdi-account-outline"/,
  'express customer field must reuse a form-style icon'
)
assert.match(
  menusSource,
  /v-model="expressPhone"[\s\S]*?prepend-inner-icon="mdi-phone-outline"/,
  'express phone field must reuse a form-style icon'
)
assert.match(
  menusSource,
  /v-model="expressRemark"/,
  'express mode must let staff enter an optional order note'
)
assert.match(
  menusSource,
  /<v-textarea\s+v-model="expressRemark"/,
  'express staff edit the order note directly in the form'
)
assert.match(
  menusSource,
  /<div class="express-note-row">\s*<v-textarea\s+v-model="expressRemark"[\s\S]*?\/>\s*<PickupReadyTimeSelect\s+v-if="!isOrderEditActive"\s+v-model="requestedReadyTime"\s+compact/,
  'express staff can open the clock picker next to the inline note field'
)
assert.match(
  menusSource,
  /customer: String\(this\.expressCustomer \|\| ''\)\.trim\(\) \|\| 'Client comptoir'/,
  'express customer name must fall back to Client comptoir instead of being required'
)
assert.match(
  menusSource,
  /buildExpressRemark\(\)/,
  'express checkout must submit the order note with the receipt choice'
)
assert.match(
  menusSource,
  /express-cashout-total/,
  'express checkout must show the current total inside the payment action'
)
assert.match(
  menusSource,
  /formatCurrency\(total\)/,
  'express checkout total must use the shared currency formatter'
)
assert.match(
  menusSource,
  /checkoutCounterPayBefore/,
  'express mode must submit paid counter orders from the menu page'
)
assert.match(
  expressCartSource,
  /openExpressPaymentDialog[\s\S]*?Encaisser/,
  'express checkout panel must use one main cash-out button'
)
assert.doesNotMatch(
  expressCartSource,
  /submitExpressPayment\('Carte bancaire'\)|submitExpressPayLater/,
  'express checkout panel must not show payment method buttons directly'
)
assert.match(
  paymentDialogSource,
  /express-payment-grid[\s\S]*?v-for="method in expressPaymentMethods"[\s\S]*?submitExpressPayment\(method\.value\)[\s\S]*?submitExpressPayLater/,
  'express payment methods must live together in the cash-out dialog'
)
assert.match(
  paymentDialogSource,
  /Payer plus tard/,
  'express payment dialog must include the pay-later action'
)
assert.match(
  paymentDialogSource,
  /v-for="method in expressPaymentMethods"/,
  'express payment dialog must render configured payment methods'
)
assert.match(
  paymentDialogSource,
  /submitExpressPayment\(method\.value\)/,
  'express payment dialog must submit the configured payment method value'
)
assert.match(
  paymentMethodsSource,
  /Ticket resto/,
  'express mode must support restaurant tickets'
)
assert.match(
  menusSource,
  /selectExpressService\(false\)[\s\S]*?Sur place/,
  'express mode must offer a one-click sur place choice'
)
assert.match(
  menusSource,
  /selectExpressService\(true\)[\s\S]*?À emporter/,
  'express mode must offer a one-click takeaway choice'
)
assert.match(
  paymentMethodsSource,
  /Carte bancaire/,
  'express mode must offer direct card payment'
)
assert.match(
  serviceDialogSource,
  /express-service-grid[\s\S]*?Sur place[\s\S]*?(?:À|Ã€) emporter/,
  'dine-in/takeaway choice must live in the service dialog'
)
assert.doesNotMatch(
  expressCartSource,
  /express-choice-row/,
  'dine-in/takeaway choice must not take space in the checkout cart panel'
)
assert.match(
  paymentMethodsSource,
  /Chèque/,
  'express mode must offer direct cheque payment'
)
assert.match(
  paymentMethodsSource,
  /Espèces/,
  'express mode must offer direct cash payment'
)
assert.match(
  menusSource,
  /Payer plus tard/,
  'express mode must offer a pay-later counter action'
)
assert.match(
  menusSource,
  /submitExpressPayLater/,
  'express pay-later action must use a dedicated submit handler'
)
assert.match(
  menusSource,
  /payment:\s*this\.expressIsDelivery\s*\?\s*'Paiement a la livraison'\s*:\s*'Paiement au comptoir'[\s\S]*?stripe:\s*false/,
  'express pay-later keeps the unpaid counter flow and collects delivery orders at delivery'
)
assert.match(
  menusSource,
  /expressReceiptDialog/,
  'express payment must ask whether to print/give a receipt'
)
assert.match(
  menusSource,
  /express-receipt-grid/,
  'express receipt dialog must use large touch choices'
)
assert.match(
  menusSource,
  /Imprimer ticket/,
  'express receipt dialog must offer an explicit print ticket action'
)
assert.doesNotMatch(
  menusSource,
  /:loading="expressReceiptPrinting"/,
  'print receipt choice must keep its blue button color while the ticket prints'
)
assert.match(
  menusSource,
  /color="primary"[\s\S]*?v-if="expressReceiptPrinting"[\s\S]*?mdi-loading/,
  'print receipt choice must keep the primary button and show a manual spinner'
)
assert.match(
  menusSource,
  /mdi-loading[\s\S]*?Impression/,
  'print receipt choice must show an explicit loading icon and text after tap'
)
assert.doesNotMatch(
  menusSource,
  /waitForReceiptPrint\(\)[\s\S]*?setTimeout\(resolve,\s*5000\)/,
  'print receipt choice must not block the dialog with a five-second timeout'
)
assert.match(
  menusSource,
  /async confirmExpressReceipt\(wantsReceipt\)[\s\S]*?if \(this\.expressReceiptPrinting\) return/,
  'print receipt confirmation must ignore repeated taps while printing'
)
assert.doesNotMatch(
  menusSource,
  /<span>Pas de ticket<\/span>[\s\S]{0,250}:disabled="expressReceiptPrinting"/,
  'no-ticket choice must not be disabled by the print-loading state'
)
assert.doesNotMatch(
  menusSource,
  /Retour[\s\S]{0,250}:disabled="expressReceiptPrinting"/,
  'receipt dialog back action must not be disabled by the print-loading state'
)
assert.match(
  menusSource,
  /Pas de ticket/,
  'express receipt dialog must offer an explicit no-ticket action'
)
assert.match(
  menusSource,
  /confirmExpressReceipt\(true\)/,
  'express receipt dialog must provide a receipt choice'
)
assert.match(
  menusSource,
  /confirmExpressReceipt\(false\)/,
  'express receipt dialog must provide a no-receipt choice'
)
assert.match(
  menusSource,
  /express-choice-state/,
  'express dine-in/takeaway buttons must show which mode is selected'
)
assert.match(
  menusSource,
  /buildCashierReceiptPayload[\s\S]*sendReceiptBundle/,
  'express receipt printing must reuse the shared receipt bundle helper'
)
assert.doesNotMatch(
  menusSource,
  /sendCashierReceipt/,
  'express receipt printing must not bypass the receipt bundle helper'
)
assert.match(
  menusSource,
  /async printExpressReceipt\(result, paymentMethod, checkoutContext = null[\s\S]*?orders\/getAllOrder[\s\S]*?orders\/getDetailOrder/,
  'express receipt printing must reload the created order and its details'
)
assert.match(
  menusSource,
  /confirmExpressReceipt\(wantsReceipt\)[\s\S]*?printExpressReceipt\(result, paymentMethod, checkoutContext\)/,
  'express receipt choice must trigger printing after checkout succeeds'
)
assert.doesNotMatch(
  menusSource,
  /Ticket de caisse demandé/,
  'receipt choice must not be stored as a fake order note'
)
assert.match(
  historyTicketSource,
  /buildCashierReceiptPayload[\s\S]*sendReceiptBundle/,
  'history receipt printing must use the shared receipt bundle helper'
)
assert.match(
  serviceDialogSource,
  /express-service-grid[\s\S]*?express-service-tile[\s\S]*?Sur place[\s\S]*?express-service-tile[\s\S]*?(?:À|Ã€|Ãƒâ‚¬) emporter/,
  'dine-in/takeaway choice must reuse the large two-tile modal style'
)
assert.match(
  menusSource,
  /Choisi/,
  'express dine-in/takeaway buttons must use clear selected-state text'
)
assert.match(
  menusSource,
  /@click="addToCart\(items\)"/,
  'express product tile click must add directly to cart'
)
assert.match(
  menusSource,
  /express-empty-cart/,
  'express cart must keep a visible empty-cart state on the side'
)
assert.match(
  menusSource,
  /express-cart-summary[\s\S]*?express-cart-summary-meta[\s\S]*?idxCart[\s\S]*?menu-panel-actions[\s\S]*?menu-panel-cart-button/,
  'express cart header must show the item count before the cart shortcut'
)
assert.doesNotMatch(
  expressCartHeaderSource,
  /express-cart-summary-title|Commande|formatCurrency\(total\)/,
  'express cart header must not show a title or total price'
)
assert.match(
  menusSource,
  /\.express-category-btn[\s\S]*?min-height:\s*48px/,
  'express category filters must be large enough for tablet use'
)
assert.match(
  menusSource,
  /\.express-command-bar[\s\S]*?grid-template-columns:\s*minmax\(0,\s*1fr\) auto/,
  'express admin shortcuts must sit in a dedicated action column beside filters'
)
assert.match(
  menusSource,
  /\.express-filter-button--active[\s\S]*?background:\s*var\(--se-color-primary\)/,
  'express filters must share one clear active state'
)
assert.match(
  menusSource,
  /\.express-command-button[\s\S]*?min-height:\s*48px/,
  'express admin shortcut buttons must remain touch-friendly'
)
assert.match(
  menusSource,
  /\.express-command-actions\s*\{[^}]*gap:\s*12px/,
  'express admin shortcut buttons must keep enough spacing to avoid fat-finger taps'
)
assert.match(
  menusSource,
  /\.express-command-button \.express-command-icon\s*\{[^}]*font-size:\s*32px/,
  'express admin shortcut icons must be large enough for quick recognition'
)
assert.match(
  menusSource,
  /\.express-command-icon--cash\s*\{[^}]*color:\s*var\(--se-color-success\) !important/,
  'cash register shortcut icon must use the same success green as checkout'
)
assert.match(
  menusSource,
  /\.cart-action-btn[\s\S]*?height:\s*34px[\s\S]*?width:\s*34px/,
  'express cart quantity actions must keep the lighter compact design'
)
assert.match(
  menusSource,
  /\.cart-qty-btn[\s\S]*?height:\s*36px[\s\S]*?width:\s*36px/,
  'express cart quantity pill must stay readable without overpowering the row'
)
assert.match(
  menusSource,
  /\.product-grid--large[\s\S]*?--product-card-min-width:\s*150px/,
  'express product grid must use tablet-readable product tiles'
)
assert.match(
  menusSource,
  /\.product-card--compact[\s\S]*?min-height:\s*208px/,
  'express product tiles must keep a comfortable tablet touch height'
)
assert.match(
  menusSource,
  /\.product-card--compact:active[\s\S]*?transform:\s*scale\(0\.98\)/,
  'express product tiles must give immediate tap feedback'
)
assert.match(
  menusSource,
  /@media \(prefers-reduced-motion: reduce\)/,
  'express tablet motion must respect reduced motion preferences'
)
assert.match(
  menusSource,
  /\.express-payment-grid ::v-deep \.v-btn[\s\S]*?min-height:\s*62px/,
  'express payment buttons must be large enough to avoid fat-finger mistakes'
)
assert.match(
  menusSource,
  /\.express-checkout[\s\S]*?background:\s*var\(--se-color-surface-muted\)[\s\S]*?border:\s*1px solid var\(--se-color-border-soft\)/,
  'express checkout action zone must read as a dedicated control panel'
)
assert.match(
  menusSource,
  /\.express-cashout-total\s*\{[^}]*font-size:\s*var\(--se-font-title\)[^}]*white-space:\s*nowrap/,
  'express checkout total must stay prominent inside the cash-out button'
)
assert.match(
  menusSource,
  /\.express-checkout ::v-deep \.v-input__slot[\s\S]*?min-height:\s*44px/,
  'express checkout fields must be compact but touch-friendly'
)
assert.doesNotMatch(
  expressSource,
  /openProductPreview\(items\)/,
  'express product tile must not open the description preview'
)
assert.doesNotMatch(
  dashboardSource,
  /Comptoir express/,
  'Comptoir express must not be a separate admin navigation item'
)
assert.match(packageJson.scripts.test, /test\/admin-menu-express-checkout\.test\.js/)

console.log('admin menu express checkout tests passed')

const memberId = '00000000-0000-4000-8000-000000000001'
const otherMemberId = '00000000-0000-4000-8000-000000000002'
const member = { id: memberId, program: { enabled: true }, rewards: [] }
const reward = (totalCents) => ({
  rewardId: 'coffee', grossCents: 1000, totalCents, discountCents: 1000 - totalCents, pointsCost: 30, programVersion: 4,
})
const source = transformSync(parseComponent(menusSource).script.content, {
  babelrc: false, configFile: false, plugins: ['@babel/plugin-transform-modules-commonjs'],
}).code
const menuModule = { exports: {} }
compileFunction(source, ['module', 'exports', 'require', 'localStorage'])(
  menuModule, menuModule.exports,
  name => name.startsWith('@/helpers/') && name !== '@/helpers/price'
    ? require(path.join(root, name.slice(2))) : {},
  { getItem: () => '3' },
)
const menu = menuModule.exports.default
const nextLookup = () => new Promise(resolve => setImmediate(resolve))

const loyaltyCashier = (lookup = () => Promise.resolve(member)) => {
  const calls = []
  const state = Vue.observable({
    profile: null, owner: 'shop:cashier', status: 'idle', attempt: null,
    user: { id: 8, shopid: 2, session_subject: 'staff', access: 0, module_permissions: [] },
  })
  const store = {
    get: name => ({
      'cart/clientOrderStatus': state.status, 'cart/clientOrderPayload': state.attempt,
      'shop/shop_payment_methods': ['Espèces'], 'products/dataProduct': [],
      'users/user': state.user, authenticated: true,
    }[name]),
    dispatch: (name, payload) => {
      calls.push([name, payload])
      if (name === 'loyalty/lookup') return lookup(payload)
      return Promise.resolve({ ok: true, data: { orderId: 22 } })
    },
  }
  const page = new Vue({
    mixins: [staffLoyaltyMixin],
    data: () => ({ ...menu.data(), expressIsDelivery: false }),
    computed: {
      ...menu.computed,
      isAdminView: () => true,
      isLargeProductView: () => true,
      clientPhoneResult: () => state.profile,
      phoneLookupScope: () => state.owner,
      checkoutTerminalReader: () => ({ isActive: true, label: 'Caisse' }),
    },
    watch: menu.watch,
    beforeCreate() {
      this.$store = store
      this.$router = { push: destination => calls.push(['navigate', destination]) }
    },
    methods: {
      ...menu.methods,
      roundPrice: value => value,
      isCheckoutTerminalMethod: value => /_terminal$/.test(value),
      buildExpressDeliveryPayload: () => ({}),
      beginExpressCheckout: () => null,
      isExpressCheckoutCurrent: () => true,
      recoverExpressDelivery: () => {},
      resetExpressDelivery: () => {},
      showAlert: (message, type) => calls.push(['alert', { message, type }]),
      terminalCheckoutLocation: id => ({ orderId: id }),
      printExpressReceipt: (result, payment) => Promise.resolve(calls.push(['receipt', payment])),
    },
  })
  page.cartItem = [{ id: 21, qty: 1, price: 10 }]
  page.total = 10
  const identify = (phone = '+33612345678', id = memberId) => {
    page.expressPhone = phone
    state.profile = { status: 'resolved', phone, loyalty: { id } }
  }
  return { page, state, store, calls, identify }
}

test('express loyalty ignores a late member and requires the current phone profile to match', async () => {
  let releaseFirst
  const entered = []
  const f = loyaltyCashier(({ value }) => {
    entered.push(value)
    if (entered.length === 1) return new Promise(resolve => { releaseFirst = resolve })
    return Promise.resolve(entered.length === 2 ? member : { ...member, id: otherMemberId })
  })
  try {
    f.identify()
    await nextLookup()
    assert.deepEqual(entered, ['+33612345678'])
    f.identify('+33611111111', otherMemberId)
    await nextLookup()
    releaseFirst(member)
    await nextLookup()
    assert.deepEqual(entered, ['+33612345678', '+33611111111'])
    assert.equal(f.page.expressLoyaltyQuoteContext, null)
    assert.ok(f.page.staffLoyaltyError)
    await f.page.refreshStaffLoyaltyMember()
    assert.equal(f.page.expressLoyaltyQuoteContext.loyaltyMemberId, otherMemberId)
    f.page.expressPhone = '+33622222222'
    assert.equal(f.page.expressLoyaltyQuoteContext, null)
  } finally { f.page.$destroy() }
})

test('express loyalty invalidates the displayed discount on basket, customer or manual discount edits', async () => {
  const f = loyaltyCashier()
  try {
    f.identify()
    await nextLookup()
    for (const edit of [
      () => { f.page.cartItem[0].qty++ },
      () => { f.page.expressCustomer = 'Marie' },
      () => { f.page.expressDiscountType = 'amount'; f.page.expressDiscountValue = 2 },
    ]) {
      f.page.setExpressLoyaltyReward(reward(800))
      assert.equal(f.page.expressPayableTotal, 8)
      edit()
      assert.equal(f.page.expressLoyaltyReward, null)
      assert.equal(f.page.expressPayableTotal, f.page.expressCheckoutTotal)
    }
  } finally { f.page.$destroy() }
})

test('cashier sends confirmed loyalty with pre-loyalty total for paid, deferred, and terminal checkout', async () => {
  for (const [payment, action, wirePayment] of [
    ['Espèces', 'cart/checkoutCounterPayBefore', 'Espèces'],
    ['later', 'cart/checkoutOrder', 'Paiement au comptoir'],
    ['stripe_terminal', 'cart/checkoutOrder', 'counter_terminal_prepaid'],
    ['loyalty_zero_total', 'cart/checkoutOrder', 'loyalty_zero_total'],
  ]) {
    const f = loyaltyCashier()
    const free = payment === 'loyalty_zero_total'
    try {
      f.page.setExpressTakeaway(false)
      f.page.requestedReadyTime = '19:30'
      f.identify()
      await nextLookup()
      f.page.setExpressLoyaltyReward(reward(free ? 0 : 800))
      if (payment === 'later') await f.page.submitExpressPayLater()
      else {
        f.page.openExpressPaymentDialog()
        if (!free) f.page.submitExpressPayment(payment)
        assert.equal(f.page.expressReceiptDialog, true)
        await f.page.confirmExpressReceipt(true)
      }
      const [, body] = f.calls.find(([name]) => name === action)
      assert.equal(body.total, 10)
      assert.equal(body.payment, wirePayment)
      assert.equal(body.isTakeaway, false)
      assert.equal(body.requestedReadyTime, '19:30')
      assert.equal(body.loyaltyMemberId, memberId)
      assert.equal(body.loyaltyRewardId, 'coffee')
      assert.equal(body.loyaltyConfirmed, true)
      assert.equal(body.loyaltyExpectedDiscountCents, free ? 1000 : 200)
      assert.equal(body.loyaltyExpectedPointsCost, 30)
      assert.equal(body.loyaltyProgramVersion, 4)
      assert.equal(f.calls.some(([name]) => name === 'navigate'), payment === 'stripe_terminal')
      if (free) assert.ok(f.calls.some(([name, value]) => name === 'receipt' && value === 'loyalty_zero_total'))
    } finally { f.page.$destroy() }
  }
})

test('cashier starts a held split from Encaisser and announces preparation only on paid', async () => {
  const f = loyaltyCashier()
  try {
    assert.match(paymentDialogSource, /@click="startExpressSplitPayment"[\s\S]*?Diviser le paiement/)
    f.page.$axios = { get: async () => ({ data: { data: [] } }) }
    await f.page.startExpressSplitPayment()
    const [, body] = f.calls.find(([name]) => name === 'cart/checkoutOrder')
    assert.equal(body.payment, 'counter_split_prepaid')
    assert.equal(body.total, 10)
    assert.equal(f.page.expressSplitOrder.id, 22)
    assert.equal(f.page.cartItem.length, 0)
    assert.ok(!f.calls.some(([name]) => name === 'notifications/success' || name === 'receipt'))
    f.page.expressSplitPaid({ orderId: 22, remainingCents: 500, parts: [] })
    assert.ok(!f.calls.some(([name]) => name === 'notifications/success'))
    f.page.expressSplitPaid({ orderId: 22, paid: true, remainingCents: 0, parts: [] })
    assert.ok(f.calls.some(([name]) => name === 'notifications/success'))
  } finally { f.page.$destroy() }
})

test('manual express checkout confirms money received in the ticket choice', async () => {
  const f = loyaltyCashier()
  try {
    assert.match(menusSource, /Confirmer l’encaissement[\s\S]*?Confirmez une fois le paiement reçu/)
    f.page.submitExpressPayment('Espèces')
    assert.equal(f.page.expressManualPaymentConfirmation, true)
    assert.equal(f.page.pendingExpressPaymentMethod, 'Espèces')
    assert.ok(!f.calls.some(([name]) => name.startsWith('cart/checkout')))
    f.page.closeExpressReceiptChoice()
    assert.equal(f.page.expressReceiptDialog, false)
    assert.equal(f.page.expressPaymentDialog, true)
    assert.ok(!f.calls.some(([name]) => name.startsWith('cart/checkout')))
    f.page.submitExpressPayment('Espèces')
    await f.page.confirmExpressReceipt(false)
    assert.equal(f.calls.find(([name]) => name === 'cart/checkoutCounterPayBefore')[1].payment, 'Espèces')
  } finally { f.page.$destroy() }
})

test('cashier resumes a saved hold by id and never checks out the new basket again', async () => {
  const f = loyaltyCashier()
  try {
    f.page.expressPrepayments = [{ id: 21, orderNumber: 52, kind: 'split', remainingCents: 500 }]
    f.page.resumeExpressPrepayment(f.page.expressPrepayments[0])
    assert.equal(f.page.expressSplitOrder.id, 21)
    assert.equal(f.page.cartItem.length, 1)
    assert.ok(!f.calls.some(([name]) => name === 'cart/checkoutOrder'))
  } finally { f.page.$destroy() }
})

test('a late pending order list from the previous cashier cannot restore their holds', async () => {
  const f = loyaltyCashier()
  try {
    let reply
    f.page.$axios = { get: () => new Promise(resolve => { reply = resolve }) }
    const pending = f.page.loadExpressPrepayments()
    f.state.user.shopid = 3
    reply({ data: { data: [{ id: 21, orderNumber: 52, kind: 'split', remainingCents: 500 }] } })
    await pending
    assert.deepEqual(f.page.expressPrepayments, [])
    assert.equal(f.page.expressPrepaymentsLoading, false)
    assert.equal(f.page.expressSplitOrder, null)
  } finally { f.page.$destroy() }
})

test('a checkout already paid and closed clears the reserved basket without taking payment', async () => {
  const f = loyaltyCashier()
  try {
    f.state.status = 'uncertain'
    f.state.attempt = { payment_mode: 'counter_split_prepaid', expressPrepaymentScope: '2:8' }
    f.page.$axios = { get: async () => ({ data: { data: [] } }) }
    const dispatch = f.store.dispatch
    f.store.dispatch = (name, payload) => {
      if (name !== 'cart/retryCheckout') return dispatch(name, payload)
      f.state.status = 'idle'
      f.state.attempt = null
      return Promise.resolve({ ok: true, data: { checkoutClosed: true, message: 'Déjà encaissée et clôturée.' } })
    }
    await f.page.retryExpressPrepayment()
    assert.equal(f.page.cartItem.length, 0)
    assert.equal(f.page.expressSplitOrder, null)
    assert.equal(f.page.expressReceiptDialog, false)
    assert.ok(!f.calls.some(([name]) => name === 'receipt' || name === 'navigate'))
    assert.ok(f.calls.some(([name, alert]) => name === 'alert' && alert.message === 'Déjà encaissée et clôturée.'))
  } finally { f.page.$destroy() }
})

test('only an admin or a cashier with the cash register module can open an express hold', async () => {
  const f = loyaltyCashier()
  try {
    f.state.user.access = 4
    f.state.user.module_permissions = ['cashregister']
    assert.equal(f.page.canStartExpressSplit, false)
    f.state.user.access = 1
    f.state.user.module_permissions = ['orders']
    assert.equal(f.page.canStartExpressSplit, false)
    assert.ok(f.page.expressPaymentMethods.some(method => method.value === 'Espèces'))
    assert.ok(!f.page.expressPaymentMethods.some(method => method.value === 'stripe_terminal'))
    f.page.$axios = { get: () => { throw new Error('Unapproved cashiers must not query held orders') } }
    await f.page.loadExpressPrepayments()
    assert.equal(f.page.expressPrepaymentsError, '')
    f.state.user.module_permissions = ['cashregister']
    assert.equal(f.page.canStartExpressSplit, true)
  } finally { f.page.$destroy() }
})

test('cashier offers offline payment for a small balance and cancels a stale receipt choice', async () => {
  const f = loyaltyCashier()
  try {
    f.identify()
    await nextLookup()
    f.page.setExpressLoyaltyReward(reward(49))
    assert.deepEqual(f.page.expressPaymentMethods.map(method => method.value), ['Espèces'])
    f.page.submitExpressPayment('stripe_terminal')
    assert.equal(f.page.expressReceiptDialog, false)
    f.page.submitExpressPayment('Espèces')
    f.page.cartItem[0].qty++
    await f.page.confirmExpressReceipt(false)
    assert.equal(f.page.expressPaymentDialog, false)
    assert.equal(f.calls.some(([name]) => name.startsWith('cart/checkout')), false)
  } finally { f.page.$destroy() }
})

test('a checkout requote clears loyalty and refreshes the current membership', async () => {
  const f = loyaltyCashier()
  try {
    f.identify()
    await nextLookup()
    const originalDispatch = f.store.dispatch
    f.store.dispatch = (name, payload) => {
      if (name === 'cart/checkoutCounterPayBefore') {
        f.state.status = 'prewrite_rejected'
        return Promise.resolve({ ok: false, error: { code: 'LOYALTY_REQUOTE_REQUIRED' } })
      }
      return originalDispatch(name, payload)
    }
    f.page.setExpressLoyaltyReward(reward(800))
    f.page.submitExpressPayment('Espèces')
    await f.page.confirmExpressReceipt(false)
    await nextLookup()
    assert.equal(f.calls.filter(([name]) => name === 'loyalty/lookup').length, 2)
    assert.equal(f.page.expressLoyaltyReward, null)
    assert.equal(f.page.expressPaymentDialog, false)
    assert.ok(f.page.expressLoyaltyQuoteContext)
  } finally { f.page.$destroy() }
})
