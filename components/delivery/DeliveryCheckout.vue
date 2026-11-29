<template>
  <section class="delivery-checkout" :class="{ 'delivery-checkout--dialog': orderDialog }">
    <v-select v-if="!hideMode" :value="value" :items="modes" label="Mode de remise" outlined :disabled="disabled || locked" @change="selectMode" />
    <template v-if="site && !locked">
      <div class="delivery-account-actions">
        <span v-if="session"><v-icon small>mdi-account-check-outline</v-icon> Compte connecté</span>
        <v-btn v-if="session" text :disabled="disabled" @click="logout">Continuer en invité</v-btn>
        <v-btn v-else text :disabled="disabled" @click="loginOpen = !loginOpen"><v-icon left>mdi-account-outline</v-icon>{{ loginOpen ? 'Continuer en invité' : 'Retrouver mon profil' }}</v-btn>
      </div>
      <CustomerCodeLogin v-if="loginOpen && !session" :shop-id="shopId" :initial-phone="customerPhone" />
      <v-alert v-if="accountError" type="warning" text>{{ accountError }}</v-alert>
    </template>
    <template v-if="value === 'delivery'">
      <v-alert v-if="!available && !locked" type="warning" text role="alert">La livraison est indisponible. Votre panier est conserve.</v-alert>
      <template v-if="!locked">
        <template v-if="!site && !orderDialog">
          <v-text-field v-model="customerQuery" label="Client : nom ou contact" outlined :disabled="disabled" @keydown.enter.prevent="searchCustomers">
            <template #append><v-btn icon :disabled="disabled || searching" aria-label="Trouver un client" title="Trouver un client" @click="searchCustomers"><v-icon>mdi-magnify</v-icon></v-btn></template>
          </v-text-field>
          <v-select :value="profileId" :items="profiles" :item-text="profileLabel" item-value="id" label="Fiche client" outlined clearable :disabled="disabled" @change="selectProfile" />
          <v-expansion-panels v-if="!phoneProfile" flat>
            <v-expansion-panel><v-expansion-panel-header>Creer une fiche client</v-expansion-panel-header><v-expansion-panel-content>
              <template v-if="!customerDraft">
                <v-text-field v-model="newCustomer.name" label="Nom" outlined />
                <v-text-field v-model="newCustomer.contactPhone" label="Telephone" type="tel" outlined />
              </template>
              <v-btn text :disabled="disabled || !customerToCreate.name.trim() || searching" @click="createCustomer"><v-icon left>mdi-account-plus-outline</v-icon>Creer</v-btn>
            </v-expansion-panel-content></v-expansion-panel>
          </v-expansion-panels>
        </template>
        <v-select v-if="!orderDialog || addresses.length" :value="selectedAddressId" :items="addressOptions" item-text="label" item-value="id" :label="orderDialog ? 'Carnet d’adresses' : 'Adresse de livraison'" outlined :dense="orderDialog" :disabled="disabled" :class="{ 'delivery-saved-book': orderDialog && selectedAddress }" @change="selectAddress">
          <template v-if="orderDialog" #selection="{ item }"><span class="delivery-saved-selection">{{ savedAddressText(item) }}</span></template>
          <template #item="{ item }"><div><strong>{{ item.label }}</strong><CustomerAddressSummary v-if="item.id" :value="item" :loader="displayAddress" :context-key="bookContext" /></div></template>
        </v-select>
        <DeliveryAddressInput :key="addressContext" ref="addressInput" :value="selectedAddress" :context-key="addressContext" :resolver="resolveAddress" :suggester="suggestAddresses" :disabled="disabled || !available" :compact="orderDialog" @resolved="onResolved" />
        <div v-if="distanceLabel || (orderDialog && canEditFee)" class="delivery-address-meta">
          <div v-if="distanceLabel" aria-live="polite">
            <v-chip small outlined color="primary" title="Distance à vol d’oiseau">{{ distanceLabel }}</v-chip>
            <v-chip v-if="preview && !preview.inRange" small outlined color="error" class="ml-2">Hors zone de livraison</v-chip>
          </div>
          <v-btn v-if="orderDialog && canEditFee && !showFeeOptions" text class="text-none" color="primary" :disabled="disabled" @click="showFeeOptions = true">Modifier les frais</v-btn>
        </div>
        <v-select v-if="canEditFee && (!orderDialog || showFeeOptions)" :value="feeSelection"
          :items="feeChoices" label="Frais de livraison" outlined dense :disabled="disabled"
          @change="selectFee" />
        <v-text-field v-if="canChooseFee && feeSelection === 'custom' && resolution" :value="customFee"
          label="Montant des frais TTC" inputmode="decimal" suffix="€" outlined dense :disabled="disabled"
          :error-messages="customFee && feeOverrideCents === null ? ['Saisissez un montant valide en euros.'] : []"
          @input="editCustomFee" @change="applyCustomFee" @keydown.enter.prevent="applyCustomFee" />
        <v-btn v-if="selectedAddress && !resolution" text :disabled="disabled || !available || loading" @click="resolveStored"><v-icon left>mdi-map-marker-check-outline</v-icon>Valider cette adresse</v-btn>
        <v-btn v-if="site && session && resolution && !selectedAddressId" text :disabled="disabled || saving" @click="saveAddress"><v-icon left>mdi-content-save-outline</v-icon>Ajouter au carnet</v-btn>
      </template>
      <v-alert v-if="error || (!currentQuote && previewError)" type="error" text role="alert">{{ error || previewError }}</v-alert>
      <div v-if="currentQuote && !orderDialog" class="delivery-totals" aria-live="polite">
        <div><span>Produits</span><span>{{ money(currentQuote.itemsTotalCents) }}</span></div>
        <div v-if="currentQuote.itemsDiscountCents"><span>Remise produits</span><span>-{{ money(currentQuote.itemsDiscountCents) }}</span></div>
        <div><span>Livraison</span><span>{{ money(currentQuote.deliveryFeeCents) }}</span></div>
        <div class="font-weight-bold"><span>Total</span><span>{{ money(currentQuote.grandTotalCents) }}</span></div>
      </div>
      <v-btn v-if="!locked && resolution && !currentQuote" text :loading="loading" :disabled="disabled || !available" @click="refreshQuote"><v-icon left>mdi-refresh</v-icon>Actualiser le devis</v-btn>
      <v-btn v-if="!orderDialog && !locked && currentQuote && !ready" block color="primary" :disabled="disabled || loading || !available" @click="confirmQuote"><v-icon left>mdi-check</v-icon>Confirmer ce total</v-btn>
      <p v-if="ready && !orderDialog" role="status"><v-icon small color="success">mdi-check-circle-outline</v-icon> Total confirme</p>
    </template>
  </section>
</template>

<script>
import DeliveryAddressInput from '@/components/delivery/DeliveryAddressInput.vue'
import CustomerCodeLogin from '@/components/customer/CustomerCodeLogin.vue'
import CustomerAddressSummary from '@/components/customer/CustomerAddressSummary.vue'
import { operatorIdentity } from '@/store/delivery'
const { buildAddressDisplayQueue } = require('@/helpers/deliveryAddressDisplay')
const { parseDeclarationCents } = require('@/helpers/cashReconciliation')
const { completePhone } = require('@/helpers/clientPhone')

export default {
  components: { DeliveryAddressInput, CustomerCodeLogin, CustomerAddressSummary },
  props: {
    shopId: { type: Number, required: true },
    cart: { type: Array, default: () => [] },
    discount: { type: Object, default: () => ({ type: 'none', value: 0 }) },
    value: { type: String, default: 'takeaway' },
    site: { type: Boolean, default: false },
    disabled: { type: Boolean, default: false },
    locked: { type: Boolean, default: false },
    hideMode: { type: Boolean, default: false },
    orderDialog: { type: Boolean, default: false },
    cashier: { type: Boolean, default: false },
    customerDraft: { type: Object, default: null },
    phoneProfile: { type: Object, default: null },
  },
  data: () => ({ resolution: null, currentQuote: null, quotedBasis: null, confirmedBasis: null, sequence: 0, loading: false,
    error: '', loginOpen: false, selectedAddressId: null, profileId: null, profileAddresses: [],
    automaticProfileId: null, addressDraftVersion: 0, customerQuery: '', searching: false,
    newCustomer: { name: '', contactPhone: '' }, saving: false, expiryTimer: null, actorEpoch: 0,
    preview: null, previewError: '', feeSelection: 'auto', customFee: '', recommendedFee: null, showFeeOptions: false }),
  computed: {
    delivery() { return this.$store.state.delivery },
    customerToCreate() { return this.customerDraft || this.newCustomer },
    available() { return this.delivery.shopId === this.shopId && this.delivery.enabled },
    account() { return this.$store.state.customer },
    session() { return this.site && this.account && this.account.shopId === this.shopId ? this.account.session : null },
    accountError() { return this.account && this.account.error && this.account.error.message },
    modes() { return [...(this.site ? [] : [{ text: 'Sur place', value: 'dine_in' }]), { text: 'Emporter', value: 'takeaway' },
      ...(this.available || this.value === 'delivery' ? [{ text: 'Livraison', value: 'delivery', disabled: !this.available }] : [])] },
    customerPhone() { return completePhone(this.customerDraft?.contactPhone) },
    profiles() {
      if (!this.phoneProfile || this.delivery.profiles.some(profile => profile.id === this.phoneProfile.id)) return this.delivery.profiles
      const { id, name, phone, email } = this.phoneProfile
      return [{ id, name, contactPhone: phone, contactEmail: email }, ...this.delivery.profiles]
    },
    addresses() { return this.session ? this.account.addresses : this.profileAddresses },
    addressOptions() { return [{ id: null, label: 'Nouvelle adresse' }, ...this.addresses] },
    selectedAddress() { return this.addresses.find(address => address.id === this.selectedAddressId) || null },
    distanceLabel() {
      const meters = this.currentQuote?.distanceMeters ?? this.preview?.distanceMeters
      if (typeof meters !== 'number' || !Number.isFinite(meters) || meters < 0) return ''
      return `${new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(meters / 1000)} km`
    },
    canChooseFee() { return this.cashier && !this.site },
    canEditFee() { return this.canChooseFee && (this.recommendedFee !== null || Boolean(this.preview?.inRange)) },
    feeOverrideCents() {
      if (!this.canChooseFee || this.feeSelection === 'auto') return undefined
      return this.feeSelection === 'custom' ? parseDeclarationCents(this.customFee) : this.feeSelection
    },
    feeChoices() {
      const recommended = this.recommendedFee ?? this.preview?.suggestedFeeCents
      const amounts = new Set([0, ...(this.preview?.feeOptionsCents || [])])
      if (Number.isSafeInteger(this.feeSelection)) amounts.add(this.feeSelection)
      return [
        { text: recommended == null ? 'Tarif du palier' : this.feeText(recommended) + ' (suggéré)', value: 'auto' },
        ...[...amounts].sort((a, b) => a - b).map(value => ({ text: this.feeText(value), value })),
        { text: 'Autre montant…', value: 'custom' },
      ]
    },
    bookContext() { return `${this.shopId}:${this.session ? this.account.epoch : this.profileId || 'guest'}:${this.actorEpoch}` },
    addressContext() {
      return this.selectedAddressId ? `${this.bookContext}:${this.selectedAddressId}`
        : `${this.shopId}:${this.session ? this.account.epoch : 'guest'}:${this.actorEpoch}:new:${this.addressDraftVersion}`
    },
    basis() { return JSON.stringify({ shop: this.shopId, cart: this.cart, discount: this.discount, resolution: this.resolution, account: this.session && this.session.customerId, feeOverrideCents: this.feeOverrideCents }) },
    canConfirmQuote() {
      return Boolean(!this.disabled && !this.locked && this.available && !this.loading && this.currentQuote && this.quotedBasis === this.basis)
    },
    ready() { return Boolean(!this.locked && this.available && !this.loading && this.currentQuote &&
      this.confirmedBasis === this.basis && Date.parse(this.currentQuote.expiresAt) > Date.now()) },
  },
  watch: {
    bookContext() { this.addressDisplayQueue.clear() },
    cart: { deep: true, handler() { this.refreshQuote() } },
    discount: { deep: true, handler() { this.refreshQuote() } },
    shopId() { this.openShop() },
    value(value) {
      if (value !== 'delivery') return this.invalidate()
      this.applyPhoneProfile(this.phoneProfile)
      this.refreshQuote()
    },
    phoneProfile(value) { this.applyPhoneProfile(value) },
    customerPhone(value, previous) {
      if (this.site || this.locked || !previous || !this.profileId || this.automaticProfileId) return
      const selected = this.profiles.find(profile => profile.id === this.profileId)
      if (value !== completePhone(selected?.contactPhone)) this.selectProfile(null)
    },
    session() {
      if (this.locked) return
      this.$emit('verified-profile', null)
      if (this.value === 'delivery') {
        this.selectedAddressId = null; this.resolution = null; this.resetAddressPricing(); this.invalidate()
      }
      this.loadBook()
    },
    ready(value) { this.$emit('ready', value) },
  },
  mounted() { this.openShop() },
  created() {
    this.addressDisplayQueue = buildAddressDisplayQueue(addressId => this.$store.dispatch('delivery/displayAddress', {
      addressId, personal: this.site, ...(!this.session ? { customerId: this.profileId } : {}),
    }))
    this.stopActorWatch = this.$store.watch(root => [root.users && root.users.user, operatorIdentity(root), root.users?.user?.token],
      (next, previous) => { if (next.some((value, index) => value !== previous[index]) && !(this.site && this.session)) this.clearActorContext() }, { sync: true })
  },
  beforeDestroy() { this.stopActorWatch(); this.addressDisplayQueue.clear(); this.sequence++; clearTimeout(this.expiryTimer) },
  methods: {
    clearActorContext() {
      this.actorEpoch++; this.sequence++; clearTimeout(this.expiryTimer); this.addressDisplayQueue.clear()
      this.profileId = null; this.automaticProfileId = null; this.profileAddresses = []
      this.selectedAddressId = null; this.resolution = null; this.currentQuote = null; this.confirmedBasis = null
      this.resetAddressPricing()
      this.customerQuery = ''; this.newCustomer = { name: '', contactPhone: '' }; this.error = ''; this.loading = false
      this.$store.commit('delivery/CLEAR_ADDRESS_CONTEXT')
      if (!this.locked) { this.$emit('address', null); this.$emit('quote', null); this.$emit('ready', false) }
    },
    money(cents) { return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(cents / 100) },
    feeText(cents) { return cents === 0 ? 'Gratuit' : this.money(cents) },
    resetAddressPricing() {
      this.preview = null
      this.previewError = ''
      this.feeSelection = 'auto'
      this.customFee = ''
      this.recommendedFee = null
      this.showFeeOptions = false
    },
    selectFee(value) {
      this.feeSelection = value
      if (value === 'custom') {
        this.customFee = ''
        this.invalidate()
        return
      }
      return this.refreshQuote()
    },
    editCustomFee(value) {
      this.customFee = value
      this.invalidate()
    },
    applyCustomFee() {
      if (this.feeSelection === 'custom' && this.feeOverrideCents !== null && !this.loading && !this.currentQuote) return this.refreshQuote()
    },
    invalidate() { if (this.locked) return; this.sequence++; this.quotedBasis = null; this.confirmedBasis = null; this.currentQuote = null; this.loading = false; clearTimeout(this.expiryTimer); this.$emit('quote', null); this.$emit('ready', false) },
    selectMode(mode) { if (!this.locked && (!this.site || mode !== 'dine_in') && (mode !== 'delivery' || this.available)) this.$emit('input', mode) },
    async openShop() {
      if (this.locked) return
      this.invalidate()
      this.resolution = null
      this.resetAddressPricing()
      this.selectedAddressId = null
      this.profileId = null
      this.automaticProfileId = null
      this.profileAddresses = []
      await this.$store.dispatch('delivery/loadSettings', this.shopId)
      if (this.site && this.account.shopId !== this.shopId) await this.$store.dispatch('customer/loadSession', { shopId: this.shopId })
      await this.loadBook()
      this.applyPhoneProfile(this.phoneProfile)
    },
    async loadBook() {
      const session = this.session
      if (!session) return
      const addressRead = this.$store.dispatch('customer/loadAddresses')
      if (this.site) {
        const profile = await this.$store.dispatch('customer/loadProfile')
        if (!this._isDestroyed && !this.locked && this.session === session && profile) this.$emit('verified-profile', profile)
      }
      await addressRead
    },
    async logout() { await this.$store.dispatch('customer/logout'); this.loginOpen = false },
    async searchCustomers() {
      this.searching = true
      this.error = ''
      try { await this.$store.dispatch('delivery/searchCustomers', this.customerQuery) }
      catch (_) { this.error = 'Le carnet client est indisponible. Saisissez une adresse pour cette commande.' }
      finally { this.searching = false }
    },
    async createCustomer() {
      this.searching = true
      try {
        const profile = await this.$store.dispatch('delivery/createCustomer', this.customerToCreate)
        if (profile) { this.$store.commit('delivery/PROFILES', [profile]); await this.selectProfile(profile.id) }
      } catch (_) { this.error = 'La fiche client ne peut pas etre creee. Reessayez.' }
      finally { this.searching = false }
    },
    selectProfile(id) {
      this.automaticProfileId = null
      this.addressDraftVersion++
      this.profileId = id
      this.selectedAddressId = null
      this.resolution = null
      this.resetAddressPricing()
      this.invalidate()
      this.$emit('customer', this.profiles.find(profile => profile.id === id) || null)
      return this.loadProfileAddresses(id)
    },
    profileLabel(profile) { return profile.name || profile.contactPhone || 'Client sans nom' },
    savedAddressText(item) {
      if (!item.id) return item.label
      const address = this.resolution?.addressSnapshot || item.addressSnapshot
      const locality = [address?.postalCode, address?.city].filter(Boolean).join(' ')
      return [address?.street, locality].filter(Boolean).join(', ') || item.label
    },
    applyPhoneProfile(profile) {
      if (this.site || this.locked || this.value !== 'delivery' || this._isDestroyed) return
      const id = profile?.id || null
      if (id === this.profileId || (!id && !this.automaticProfileId)) return
      if (this.selectedAddressId) this.selectAddress(null)
      this.profileId = id
      this.automaticProfileId = id
      return this.loadProfileAddresses(id)
    },
    async loadProfileAddresses(id) {
      this.profileAddresses = []
      if (!id) return
      const scope = this.bookContext
      try {
        const addresses = await this.$store.dispatch('delivery/loadAddresses', id)
        if (!this._isDestroyed && scope === this.bookContext) this.profileAddresses = addresses || []
      } catch (_) {
        if (!this._isDestroyed && scope === this.bookContext) this.error = 'Le carnet est indisponible. Saisissez une adresse pour cette commande.'
      }
    },
    async selectAddress(id) {
      this.selectedAddressId = id
      this.resolution = null
      this.resetAddressPricing()
      this.invalidate()
      await this.$nextTick()
      if (id) await this.resolveStored()
    },
    resolveStored() { return this.$refs.addressInput && this.$refs.addressInput.resolve() },
    suggestAddresses(body) { return this.$store.dispatch('delivery/suggestAddresses', { ...body, personal: this.site, includeDistance: true }) },
    displayAddress(address) { return this.addressDisplayQueue.load(address.id) },
    resolveAddress(body) { return this.$store.dispatch('delivery/resolveAddress', { ...body, personal: this.site, ...(body.addressId && !this.session ? { customerId: this.profileId } : {}) }) },
    // The shared input emits resolved(null) on teardown when the attempt locks.
    onResolved(resolution) {
      if (this.locked) return null
      const changed = resolution?.addressResolutionToken !== this.resolution?.addressResolutionToken
      if (changed) this.resetAddressPricing()
      this.resolution = resolution
      this.$emit('address', resolution)
      if (resolution && (changed || !this.preview)) this.loadAddressPreview(resolution.addressResolutionToken)
      return this.refreshQuote()
    },
    async loadAddressPreview(addressResolutionToken) {
      const shopId = this.shopId
      const isCurrentAddress = () => !this._isDestroyed && !this.locked && this.shopId === shopId
        && this.resolution?.addressResolutionToken === addressResolutionToken
      try {
        const result = await this.$store.dispatch('delivery/previewAddress', { addressResolutionToken })
        if (isCurrentAddress()) {
          this.preview = result
          this.previewError = ''
        }
      } catch (failure) {
        if (isCurrentAddress() && failure.code === 'DELIVERY_ORIGIN_UNAVAILABLE') {
          this.previewError = this.site ? failure.message : 'Vérifiez l’adresse de départ dans les réglages de livraison.'
        }
      }
    },
    async refreshQuote() {
      if (this.locked) return null
      this.invalidate()
      if (this.value !== 'delivery' || !this.available || !this.resolution || !this.cart.length || this.feeOverrideCents === null) return null
      const sequence = this.sequence
      const basis = this.basis
      this.error = ''
      this.loading = true
      const result = await this.$store.dispatch('delivery/quote', { cart: this.cart, resolution: this.resolution, discount: this.discount,
        ...(this.feeOverrideCents !== undefined && { deliveryFeeOverrideCents: this.feeOverrideCents }) })
      if (this._isDestroyed || sequence !== this.sequence || basis !== this.basis) return null
      this.loading = false
      this.currentQuote = result
      this.quotedBasis = result ? basis : null
      if (result) this.recommendedFee = result.suggestedFeeCents ?? result.deliveryFeeCents
      this.error = result ? '' : this.delivery.error || 'Le devis est indisponible. Votre panier est conserve.'
      this.$emit('quote', result)
      return result
    },
    confirmQuote() {
      if (!this.canConfirmQuote) return
      if (Date.parse(this.currentQuote.expiresAt) <= Date.now()) { this.refreshQuote(); return }
      this.confirmedBasis = this.basis
      this.$emit('ready', true)
      clearTimeout(this.expiryTimer)
      this.expiryTimer = setTimeout(() => { this.confirmedBasis = null; this.$emit('ready', false) }, Math.max(1, Math.min(300000, Date.parse(this.currentQuote.expiresAt) - Date.now())))
    },
    async saveAddress() {
      if (!this.session || !this.resolution || this.saving) return
      this.saving = true
      try {
        const fresh = await this.$refs.addressInput.resolve()
        if (fresh) await this.$store.dispatch('customer/saveAddress', { addressResolutionToken: fresh.addressResolutionToken,
          complement: fresh.complement, instructions: fresh.instructions })
      } finally { this.saving = false }
    },
    acceptServerQuote(quote) {
      this.invalidate()
      if (this.locked || !quote || quote.shopId !== this.shopId) return
      this.currentQuote = quote
      this.quotedBasis = this.basis
      this.recommendedFee = quote.suggestedFeeCents ?? quote.deliveryFeeCents
      this.$emit('quote', quote)
      this.error = 'Le prix a changé. Vérifiez le nouveau total avant de valider.'
    },
  },
}
</script>

<style scoped>
.delivery-checkout { min-width: 0; margin-block: 16px; }
.delivery-checkout--dialog { margin-block: 0; }
.delivery-address-meta { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 4px 12px; margin-bottom: 8px; }
.delivery-saved-selection { min-width: 0; overflow-wrap: anywhere; }
.delivery-saved-book ::v-deep .v-select__selections { flex-wrap: nowrap; }
.delivery-saved-book ::v-deep .v-select__selections input { flex: 0 0 0; min-width: 0; padding: 0; }
.delivery-checkout .v-btn { min-height: 44px; height: auto; white-space: normal; }
.delivery-checkout ::v-deep .v-btn__content { white-space: normal; }
.delivery-account-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 12px; }
.delivery-totals { margin-block: 16px; font-variant-numeric: tabular-nums; }
.delivery-totals > div { display: flex; justify-content: space-between; gap: 12px; padding-block: 4px; }
.delivery-totals span { overflow-wrap: anywhere; }
</style>
