<template>
  <v-container
    class="menu-page-container"
    :class="{
      'menu-page-container--express': isLargeProductView,
      'menu-page-container--client': isClientMenuView,
    }"
  >
    <v-alert :value="alert" :type="alertType" dismissible>{{
      alertText
    }}</v-alert>
    <v-alert
      v-if="isKitchenClosed && !isOrderEditActive"
      dense
      text
      type="warning"
    >
      La cuisine est fermée. Aucune nouvelle commande possible.
    </v-alert>
    <v-row
      class="menu-content-row mt-5"
      :class="{ 'menu-content-row--express': isLargeProductView }"
    >
      <v-col v-if="loadPage" sm="7" md="8" cols="12">
        <v-card outlined height="425px" class="overflow-y-auto">
          <Loading />
        </v-card>
      </v-col>
      <v-col v-else sm="7" md="8" cols="12">
        <v-card
          v-if="dataProduct.length === 0"
          outlined
          height="425px"
          class="overflow-y-auto"
        >
          <v-card-text class="text-center" style="margin-top: 25vh">
            <v-icon large>mdi-emoticon-sad-outline</v-icon>
            <p>Menu vide</p>
          </v-card-text>
        </v-card>
        <v-card v-else class="menu-panel-card">
          <div
            v-if="isLargeProductView && !isOrderEditActive"
            class="express-workspace"
          >
            <div v-if="isAdminView" class="express-command-bar">
              <div class="express-filter-row">
                <v-btn
                  depressed
                  class="express-filter-button express-all-chip text-none"
                  aria-label="Toutes les catégories"
                  :class="{
                    'express-filter-button--active': !activeExpressCategory,
                    'express-all-chip--active': !activeExpressCategory,
                  }"
                  @click="setExpressCategory(null)"
                >
                  <v-icon class="express-all-icon">mdi-view-grid-outline</v-icon>
                </v-btn>
                <v-btn
                  v-for="category in categories"
                  :key="category"
                  depressed
                  class="express-filter-button express-category-btn text-none"
                  :class="{
                    'express-filter-button--active':
                      category === activeExpressCategory,
                  }"
                  @click="setExpressCategory(category)"
                >
                  {{ category }}
                </v-btn>
              </div>
              <div class="express-command-actions">
                <v-tooltip bottom>
                  <template #activator="{ on, attrs }">
                    <v-btn
                      icon
                      outlined
                      class="express-command-button"
                      to="/orders"
                      aria-label="Voir les commandes"
                      v-bind="attrs"
                      v-on="on"
                    >
                      <v-icon class="express-command-icon express-command-icon--orders">
                        mdi-order-bool-descending
                      </v-icon>
                    </v-btn>
                  </template>
                  <span>Commandes</span>
                </v-tooltip>
                <v-tooltip bottom>
                  <template #activator="{ on, attrs }">
                    <v-btn
                      icon
                      outlined
                      class="express-command-button"
                      to="/cashregister"
                      aria-label="Ouvrir le tiroir caisse"
                      v-bind="attrs"
                      v-on="on"
                    >
                      <v-icon class="express-command-icon express-command-icon--cash">
                        mdi-cash-register
                      </v-icon>
                    </v-btn>
                  </template>
                  <span>Tiroir caisse</span>
                </v-tooltip>
                <v-tooltip v-if="showExpressPrepayments" bottom>
                  <template #activator="{ on, attrs }">
                    <v-btn
                      icon
                      outlined
                      class="express-command-button"
                      aria-label="Reprendre un encaissement"
                      v-bind="attrs"
                      v-on="on"
                      @click="openExpressPrepayments"
                    >
                      <v-icon>mdi-credit-card-clock-outline</v-icon>
                    </v-btn>
                  </template>
                  <span>Reprendre un encaissement</span>
                </v-tooltip>
              </div>
            </div>
            <div class="express-products-scroll">
              <div class="product-grid product-grid--large">
                <div
                  v-for="items in expressProducts"
                  :key="items.id"
                  class="product-grid-col"
                >
                  <v-card
                    outlined
                    class="
                      d-flex
                      flex-column
                      product-card
                      product-card--compact
                      product-clickable
                    "
                    @click="addToCart(items)"
                  >
                    <v-img
                      :src="productImageSrc(items.image)"
                      :aspect-ratio="1"
                      class="product-card-image rounded-t"
                      @click.stop="addToCart(items)"
                    />

                    <v-card-title class="product-card-title py-2 pb-0 mb-0">
                      <div class="product-card-title-text font-weight-bold">
                        {{ items.name }}
                      </div>
                    </v-card-title>

                    <v-card-text class="product-card-content pt-0 mb-0 pb-2">
                      <div class="product-card-price font-weight-bold">
                        <span
                          v-if="
                            items.minimum_commandable_price != null &&
                            parsePrice(items.minimum_commandable_price) >
                              parsePrice(items.price)
                          "
                        >
                          À partir de
                          {{ formatCurrency(items.minimum_commandable_price) }}
                        </span>
                        <span v-else>{{ formatCurrency(items.price) }}{{ items.sale_unit === 'kg' ? '/kg' : '' }}</span>
                      </div>
                      <div
                        v-if="items.customization_available === false"
                        class="error--text text-caption mt-1"
                      >
                        {{ customizationUnavailableReason(items) }}
                      </div>
                    </v-card-text>
                  </v-card>
                </div>
              </div>
            </div>
          </div>

          <template v-else>
            <div
              class="mobile-category-view"
              :class="{
                'd-sm-none': !isClientMenuView,
                'client-category-view': isClientMenuView,
              }"
            >
              <div
                class="client-category-nav"
                role="navigation"
                aria-label="Categories du menu"
              >
                <v-btn
                  icon
                  outlined
                  class="client-category-arrow"
                  aria-label="Categorie precedente"
                  @click="scrollMobileCategories(-1)"
                >
                  <v-icon>mdi-arrow-left</v-icon>
                </v-btn>
                <div ref="mobileCategoryBar" class="mobile-category-bar">
                  <v-chip
                    v-for="category in categories"
                    :key="category"
                    class="mobile-category-chip"
                    :class="{
                      'mobile-category-chip--active':
                        category === activeMobileCategory,
                    }"
                    :outlined="false"
                    :text-color="
                      category === activeMobileCategory ? 'white' : 'var(--se-color-text)'
                    "
                    label
                    small
                    @click="scrollToMobileCategory(category)"
                  >
                    <v-avatar
                      v-if="categoryImage(category)"
                      left
                      size="28"
                      class="mobile-category-image"
                    >
                      <v-img
                        :src="categoryImageSrc(categoryImage(category))"
                        :alt="category"
                      />
                    </v-avatar>
                    {{ category }}
                  </v-chip>
                </div>
                <v-btn
                  icon
                  outlined
                  class="client-category-arrow"
                  aria-label="Categorie suivante"
                  @click="scrollMobileCategories(1)"
                >
                  <v-icon>mdi-arrow-right</v-icon>
                </v-btn>
              </div>

              <div ref="mobileCategoryProducts" class="mobile-category-products">
                <div v-if="tableLoyaltyRoute" class="d-flex justify-end mb-4">
                  <v-btn :to="tableLoyaltyRoute" outlined color="primary" class="text-none">
                    <v-icon left>mdi-card-account-details-outline</v-icon>Ma fidélité
                  </v-btn>
                </div>
                <section
                  v-for="category in categories"
                  :key="category"
                  :ref="`mobileCategory-${category}`"
                  class="mobile-category-section"
                >
                  <h3 class="mobile-category-title">
                    {{ category }}
                  </h3>
                  <div class="product-grid">
                  <div
                    v-for="items in productsByCategory[category] || []"
                    :key="items.id"
                    class="product-grid-col"
                  >
                    <v-card
                      outlined
                      class="d-flex flex-column product-card product-clickable"
                      :class="{
                        'product-card--client': isClientMenuView,
                        'product-card--in-cart':
                          productCartQuantity(items) > 0,
                      }"
                      @click="openProductPreview(items)"
                    >
                      <!-- Image -->
                      <v-img
                        :src="productImageSrc(items.image)"
                        :aspect-ratio="4 / 3"
                        class="product-card-image rounded-t"
                        @click.stop="openProductPreview(items)"
                      />
                      <div
                        v-if="isClientMenuView && productCartQuantity(items) > 0"
                        class="client-product-quantity"
                      >
                        {{ productCartQuantity(items) }}
                      </div>

                      <!-- Title -->
                      <v-card-title class="product-card-title py-2 pb-0 mb-0">
                        <div class="product-card-title-text font-weight-bold">
                          {{ items.name }}
                        </div>
                      </v-card-title>

                      <!-- Text -->
                      <v-card-text class="product-card-content pt-0 mb-0 pb-1">
                        <div class="text--secondary line-clamp-2">
                          {{ items.description }}
                        </div>

                        <div class="product-card-price font-weight-bold">
                          <span
                            v-if="
                              items.minimum_commandable_price != null &&
                              parsePrice(items.minimum_commandable_price) >
                                parsePrice(items.price)
                            "
                          >
                            À partir de
                            {{
                              formatCurrency(items.minimum_commandable_price)
                            }}
                          </span>
                          <span v-else>{{ formatCurrency(items.price) }}{{ items.sale_unit === 'kg' ? '/kg' : '' }}</span>
                        </div>
                        <div
                          v-if="items.customization_available === false"
                          class="error--text text-caption mt-1"
                        >
                          {{ customizationUnavailableReason(items) }}
                        </div>
                      </v-card-text>

                      <!-- Actions always bottom -->
                      <v-card-actions
                        class="product-card-actions px-4 pt-1 pb-3"
                      >
                        <v-btn
                          color="success"
                          small
                          block
                          :disabled="
                            (isKitchenClosed && !isOrderEditActive) ||
                            items.customization_available === false
                          "
                          class="text-none font-weight-bold"
                          @click.stop="addToCart(items)"
                        >
                          <v-icon class="mr-1">mdi-plus-circle-outline</v-icon>
                          Ajouter
                        </v-btn>
                      </v-card-actions>
                    </v-card>
                  </div>
                  </div>
                </section>
              </div>
            </div>

            <v-expansion-panels v-if="!isClientMenuView" class="d-none d-sm-block">
              <v-expansion-panel v-for="(category, i) in categories" :key="i">
                <v-expansion-panel-header
                  ><h3>{{ category }}</h3></v-expansion-panel-header
                >
                <v-expansion-panel-content>
                  <div class="product-grid">
                    <div
                      v-for="items in productsByCategory[category] || []"
                      :key="items.id"
                      class="product-grid-col"
                    >
                      <v-card
                        outlined
                        class="d-flex flex-column product-card product-clickable"
                        @click="openProductPreview(items)"
                      >
                        <!-- Image -->
                        <v-img
                          :src="productImageSrc(items.image)"
                          :aspect-ratio="4 / 3"
                          class="product-card-image rounded-t"
                          @click.stop="openProductPreview(items)"
                        />

                        <!-- Title -->
                        <v-card-title class="product-card-title py-2 pb-0 mb-0">
                          <div class="product-card-title-text font-weight-bold">
                            {{ items.name }}
                          </div>
                        </v-card-title>

                        <!-- Text -->
                        <v-card-text class="product-card-content pt-0 mb-0 pb-1">
                          <div class="text--secondary line-clamp-2">
                            {{ items.description }}
                          </div>

                          <div class="product-card-price font-weight-bold">
                            <span
                              v-if="
                                items.minimum_commandable_price != null &&
                                parsePrice(items.minimum_commandable_price) >
                                  parsePrice(items.price)
                              "
                            >
                              À partir de
                              {{
                                formatCurrency(items.minimum_commandable_price)
                              }}
                            </span>
                            <span v-else>{{
                              formatCurrency(items.price)
                            }}{{ items.sale_unit === 'kg' ? '/kg' : '' }}</span>
                          </div>
                          <div
                            v-if="items.customization_available === false"
                            class="error--text text-caption mt-1"
                          >
                            {{ customizationUnavailableReason(items) }}
                          </div>
                        </v-card-text>

                        <!-- Actions always bottom -->
                        <v-card-actions
                          class="product-card-actions px-4 pt-1 pb-3"
                        >
                          <v-btn
                            color="success"
                            small
                            block
                            :disabled="
                              (isKitchenClosed && !isOrderEditActive) ||
                              items.customization_available === false
                            "
                            class="text-none font-weight-bold"
                            @click.stop="addToCart(items)"
                          >
                            <v-icon class="mr-1">mdi-plus-circle-outline</v-icon>
                            Ajouter
                          </v-btn>
                        </v-card-actions>
                      </v-card>
                    </div>
                  </div>
                </v-expansion-panel-content>
              </v-expansion-panel>
            </v-expansion-panels>
          </template>
        </v-card>
        <!-- <pre type="json">{{ dataProduct }}</pre> -->
        <!-- <v-card outlined max-height="150px;">
                    <v-img
                      height="100px"
                      :src="`${staticURL}/api/v1/imgproducts/${items.image}`"
                    ></v-img>
                    <v-card-title class="mb-n5">
                      <h6
                        class="text-truncate"
                        style="font-weight: bold; font-size: large"
                      >
                        {{ items.name }}
                      </h6>
                    </v-card-title>
                    <v-card-text class="mb-n5">
                      <p
                        style="
                          border: none;
                          margin: inherit;
                          height: 50px;
                          overflow: auto;
                          overflow-x: hidden;
                        "
                      >
                        {{ items.description }}
                      </p>
                      <br />
                      <span
                        class="mb-2"
                        style="font-weight: bold; font-size: medium"
                        >{{ formatCurrency(items.price) }}{{ items.sale_unit === 'kg' ? '/kg' : '' }}</span
                      >
                    </v-card-text>
                    <v-card-actions>
                      <v-btn
                        color="success"
                        small
                        width="100%"
                        class="text-none"
                        @click="addToCart(items)"
                        >Add</v-btn
                      >
                    </v-card-actions>
                  </v-card>
                </v-col>
              </v-row>
            </div>
          </div>
          
        </v-card> -->
      </v-col>
      <v-col
        sm="5"
        md="4"
        cols="12"
        class="menu-cart-column"
        :class="{ 'd-none d-sm-block': isClientMenuView }"
      >
        <!-- <v-col md="4" class="d-none d-sm-none d-md-block"> -->
        <v-card v-if="loadPage" outlined height="425px">
          <Loading />
        </v-card>
        <div v-else>
          <v-card
            ref="expressCartCard"
            outlined
            height="100%"
            class="pa-2 menu-panel-card"
            :class="{ 'express-cart-card': isLargeProductView }"
            tabindex="-1"
          >
            <div
              v-if="isLargeProductView && !isOrderEditActive"
              class="express-cart-summary"
            >
              <div class="express-cart-summary-meta">
                {{ idxCart }} article{{ idxCart > 1 ? 's' : '' }}
              </div>
              <div
                v-if="canUseLargeProductView && !isOrderEditActive"
                class="menu-panel-actions"
              >
                <v-btn
                  icon
                  outlined
                  class="menu-panel-cart-button"
                  aria-label="Ouvrir le panier"
                  @click.stop="openCart"
                >
                  <v-icon small>mdi-cart-outline</v-icon>
                </v-btn>
              </div>
            </div>
            <div
              v-if="isClientMenuView && !isOrderEditActive"
              class="client-cart-table"
            >
              <v-icon color="primary" size="22">mdi-table-chair</v-icon>
              <span>{{ clientServiceSubtitle }}</span>
            </div>
            <div
              v-if="isClientMenuView && !isOrderEditActive"
              class="client-cart-summary"
            >
              <div>
                <strong>Votre panier</strong>
                <span>
                  {{ idxCart }} article{{ idxCart > 1 ? 's' : '' }}
                </span>
              </div>
              <v-icon color="primary">mdi-cart-outline</v-icon>
            </div>
            <div class="express-cart-items-scroll">
            <div
              v-if="cartItem.length === 0"
              class="express-empty-cart text-center"
            >
              <div>
                <v-icon size="90">mdi-room-service-outline</v-icon>
                <p class="font-weight-bold">Votre assiette est vide !</p>
              </div>
            </div>
            <div v-else height="100%">
              <v-card
                v-for="(itm, itemIndex) in cartItem"
                :key="itm.configurationSignature || `${itm.id}-${itemIndex}`"
                outlined
                class="cart-item-card d-flex mb-2 flex-column"
                rounded="7"
              >
                <v-row
                  class="
                    cart-item-row
                    d-flex
                    align-center
                    flex-nowrap
                    mr-2
                    ml-2
                    mt-2
                    mb-2
                  "
                  no-gutters
                >
                  <!-- Left block: avatar + texts -->
                  <v-col
                    class="cart-item-info d-flex align-center"
                    :class="{
                      'cart-item-info--editable': (
                        itm.customization_steps || []
                      ).length,
                    }"
                    :role="
                      (itm.customization_steps || []).length ? 'button' : null
                    "
                    :tabindex="
                      (itm.customization_steps || []).length ? 0 : null
                    "
                    @click="editCartLine(itemIndex)"
                    @keydown.enter.prevent="editCartLine(itemIndex)"
                  >
                    <v-avatar
                      size="64"
                      rounded
                      tile
                      class="cart-item-avatar mr-2"
                    >
                      <v-img
                        class="rounded-lg"
                        :src="productImageSrc(itm.image)"
                      />
                    </v-avatar>

                    <div class="cart-item-text">
                      <div
                        class="cart-item-name text-truncate font-weight-bold"
                      >
                        {{ itm.name }}
                      </div>
                      <div v-if="itm.weight_grams" class="text-caption">{{ weightLabel(itm) }}</div>
                      <div class="cart-item-price font-weight-bold">
                        {{ formatCurrency(itm.price) }}
                      </div>
                    </div>
                  </v-col>

                  <!-- Right block: actions -->
                  <v-col
                    class="cart-item-actions d-flex align-center justify-end"
                    cols="auto"
                  >
                    <v-btn
                      class="cart-action-btn"
                      :disabled="expressCartLocked"
                      outlined
                      color="warning"
                      small
                      icon
                      :aria-label="itm.weight_grams ? 'Retirer la pesée' : 'Retirer une unité'"
                      @click="minusBtn(itm, itemIndex)"
                    >
                      <v-icon>{{ itm.weight_grams ? 'mdi-delete-outline' : 'mdi-minus' }}</v-icon>
                    </v-btn>

                    <v-btn
                      v-if="!itm.weight_grams"
                      class="cart-qty-btn"
                      color="success"
                      fab
                      small
                      dark
                      depressed
                      elevation="0"
                    >
                      {{ itm.qty }}
                    </v-btn>

                    <v-btn
                      v-if="!itm.weight_grams"
                      class="cart-action-btn"
                      outlined
                      color="success"
                      small
                      icon
                      :disabled="expressCartLocked"
                      @click="plusBtn(itm, itemIndex)"
                    >
                      <v-icon>mdi-plus</v-icon>
                    </v-btn>
                  </v-col>
                </v-row>

                <div
                  v-if="cartLineCustomizationGroups(itm).length"
                  class="cart-item-customizations"
                >
                  <div
                    v-for="group in cartLineCustomizationGroups(itm)"
                    :key="group.key || group.stepId || group.stepName"
                    class="cart-item-customization-row"
                  >
                    <span class="cart-item-customization-step">
                      {{ group.context ? `${group.context} · ${group.stepName}` : group.stepName }}
                    </span>
                    <span class="cart-item-customization-choice">
                      {{
                        group.choices.map((choice) => choice.name).join(', ')
                      }}
                    </span>
                  </div>
                </div>
              </v-card>
            </div>
            </div>
            <div
              v-if="isLargeProductView && !isOrderEditActive && cartItem.length > 0"
              class="express-checkout"
            >
              <div class="express-table-service-row">
                <v-btn
                  class="express-table-button text-none justify-start"
                  :disabled="expressCartLocked"
                  color="grey lighten-3"
                  depressed
                  @click="openExpressTableDialog"
                >
                  <v-icon left>mdi-table-chair</v-icon>
                  {{ selectedExpressTableName }}
                </v-btn>
                <v-btn
                  class="express-service-button text-none justify-start"
                  :disabled="expressCartLocked"
                  color="grey lighten-3"
                  depressed
                  @click="openExpressServiceDialog"
                >
                  <v-icon left>
                    {{
                      expressIsDelivery
                        ? 'mdi-truck-delivery-outline'
                        : expressIsTakeaway
                        ? 'mdi-shopping-outline'
                        : 'mdi-storefront-outline'
                    }}
                  </v-icon>
                  {{ expressSelectedServiceLabel }}
                </v-btn>
              </div>
              <div class="express-customer-fields">
                <v-text-field
                  v-model="expressCustomer"
                  :disabled="expressCartLocked"
                  dense
                  outlined
                  hide-details
                  label="Client"
                  placeholder="Optionnel"
                  prepend-inner-icon="mdi-account-outline"
                />
                <v-text-field
                  v-model="expressPhone"
                  :disabled="expressCartLocked"
                  dense
                  outlined
                  :hide-details="!phoneLookupEnabled"
                  hint="Le numéro complet permet de retrouver la fiche client."
                  persistent-hint
                  label="Téléphone (facultatif)"
                  type="tel"
                  inputmode="tel"
                  autocomplete="tel"
                  placeholder="06 12 34 56 78"
                  prepend-inner-icon="mdi-phone-outline"
                />
              </div>
              <p v-if="expressLoyaltyPoints !== null" class="mt-2 mb-2 text-body-2" role="status"><strong>{{ clientPhoneResult.created && !clientPhoneResult.knownFromHistory ? 'Nouvelle fiche client' : (clientPhoneResult.customer && clientPhoneResult.customer.name) || 'Client retrouvé' }}</strong> · {{ expressLoyaltyPoints }} point{{ expressLoyaltyPoints > 1 ? 's' : '' }} disponible{{ expressLoyaltyPoints > 1 ? 's' : '' }}</p>
              <p v-else-if="clientPhoneMessage" class="mt-2 mb-2 text-body-2 text--secondary" role="status">{{ clientPhoneMessage }}</p>
              <LoyaltyGiftRequest
                v-if="expressGiftScope"
                v-model="expressLoyaltyGiftRewardId"
                :shop-id="expressDeliveryShopId"
                :available-points="expressLoyaltyPoints"
                :disabled="expressSubmitDisabled"
              />
              <div v-if="staffLoyaltyError" class="d-flex align-center flex-wrap text-body-2" role="status">
                {{ staffLoyaltyError }}
                <v-btn text small color="primary" class="text-none" :disabled="expressSubmitDisabled" @click="refreshStaffLoyaltyMember">
                  Réessayer
                </v-btn>
              </div>
              <div class="express-note-row">
                <v-textarea
                  v-model="expressRemark"
                  :disabled="expressCartLocked"
                  class="express-note-field"
                  dense
                  outlined
                  hide-details
                  rows="1"
                  auto-grow
                  label="Note commande"
                  placeholder="Optionnel"
                  prepend-inner-icon="mdi-note-text-outline"
                />
                <PickupReadyTimeSelect
                  v-if="!isOrderEditActive"
                  v-model="requestedReadyTime"
                  compact
                  :hours="$store.get('shop/shop_hours') || []"
                  :disabled="expressCartLocked"
                  label="Choisir l’heure de préparation"
                />
              </div>
              <div class="express-checkout-actions">
                <v-btn
                  color="success"
                  class="express-cashout-button text-none font-weight-bold"
                  :disabled="expressSubmitDisabled"
                  :loading="expressPaymentLoading === 'counter_terminal_prepaid'"
                  depressed
                  @click="openExpressPaymentDialog"
                >
                  <span class="express-cashout-label">
                    <v-icon left>mdi-cash-register</v-icon>
                    {{ expressLoyaltyIsFree ? 'Valider la commande offerte' : 'Encaisser' }}
                  </span>
                  <span class="express-cashout-total">
                    {{ formatCurrency(expressPayableTotal) }}
                  </span>
                </v-btn>
              </div>
            </div>
            <v-card-actions
              v-if="
                cartItem.length > 0 &&
                (!isLargeProductView ||
                  (embeddedOrderEdit && isOrderEditActive))
              "
              class="cart-order-actions"
            >
              <v-btn
                color="primary"
                class="
                  cart-order-btn cart-order-btn--submit
                  text-none
                  font-weight-bold
                "
                @click="btnOrder"
              >
                <span class="cart-order-btn__label">
                  Commander
                </span>
                <span class="cart-order-btn__total">
                  {{ formatCurrency(total) }}
                </span>
              </v-btn>
              <v-btn
                color="red lighten-1"
                class="cart-order-btn cart-order-btn--cancel text-none"
                dark
                @click="btnCancel"
                >Annuler <v-icon small right>mdi-close-circle</v-icon></v-btn
              >
            </v-card-actions>
          </v-card>
        </div>
      </v-col>
    </v-row>
    <div
      v-if="isClientMenuView && cartItem.length > 0"
      class="client-mobile-checkout d-sm-none"
    >
      <v-btn
        block
        depressed
        class="client-mobile-checkout-button text-none"
        :class="{ 'client-mobile-checkout-button--pulse': clientCartPulse }"
        :disabled="isKitchenClosed && !isOrderEditActive"
        @click="btnOrder"
      >
        <span class="client-mobile-checkout-count">
          <v-icon color="primary">mdi-shopping-outline</v-icon>
          {{ idxCart }}
        </span>
        <span class="client-mobile-checkout-label">Voir ma commande</span>
        <strong>{{ formatCurrency(total) }}</strong>
      </v-btn>
    </div>

    <v-dialog v-model="previewDialog" max-width="620">
      <v-card v-if="previewItem" class="product-preview-card">
        <v-btn
          class="product-preview-close"
          color="white"
          elevation="3"
          fab
          small
          aria-label="Fermer"
          @click="closeProductPreview"
        >
          <v-icon color="grey darken-3">mdi-close</v-icon>
        </v-btn>

        <v-img
          :src="productImageSrc(previewItem.image)"
          max-height="420"
          contain
          class="grey lighten-4"
        />

        <v-card-text class="pt-4">
          <div class="text-h6 font-weight-bold mb-2">
            {{ previewItem.name }}
          </div>
          <div class="text-body-2 text--secondary mb-3">
            {{ previewItem.description }}
          </div>
          <div class="text-h6 font-weight-bold">
            {{ formatCurrency(previewItem.price) }}{{ previewItem.sale_unit === 'kg' ? '/kg' : '' }}
          </div>
        </v-card-text>

        <v-card-actions class="justify-center px-4 py-4">
          <v-btn
            color="success"
            class="text-none font-weight-bold"
            :disabled="
              (isKitchenClosed && !isOrderEditActive) ||
              previewItem.customization_available === false
            "
            @click="addPreviewItemToCart"
          >
            <v-icon class="mr-1">mdi-plus-circle-outline</v-icon>
            Ajouter
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog
      v-if="!isOrderEditActive"
      v-model="expressPaymentDialog"
      :persistent="expressPaymentLoading !== null"
      max-width="640"
    >
      <v-card class="payment-picker">
        <v-card-title class="se-modal-title">Encaisser</v-card-title>
        <v-card-text>
          <div class="express-payment-total mb-4">
            <div class="d-flex justify-space-between">
              <span>Total à payer</span>
              <strong>{{ formatCurrency(expressPayableTotal) }}</strong>
            </div>
            <div
              v-if="expressDiscountType !== 'none'"
              class="d-flex justify-space-between warning--text"
            >
              <span>Remise appliquée</span>
              <strong>
                - {{ formatCurrency(expressIsDelivery ? (expressDeliveryQuote && expressDeliveryQuote.itemsDiscountCents || 0) / 100 : total - expressCheckoutTotal) }}
              </strong>
            </div>
            <div v-if="expressLoyaltyReward" class="d-flex justify-space-between">
              <span>Remise fidélité</span>
              <strong>− {{ formatCurrency(expressLoyaltyReward.discountCents / 100) }}</strong>
            </div>
          </div>
          <v-btn
            v-if="expressLoyaltyIsFree"
            color="success"
            class="text-none"
            :disabled="expressSubmitDisabled"
            depressed
            @click="submitExpressPayment('loyalty_zero_total')"
          >
            Valider la commande offerte
          </v-btn>
          <div v-else class="express-payment-grid">
            <v-btn
              v-for="method in expressPaymentMethods"
              :key="method.value"
              class="express-payment-tile payment-choice text-none font-weight-bold"
              :class="`payment-choice--${method.tone}`"
              :disabled="expressSubmitDisabled"
              :loading="expressPaymentLoading === method.value || (isCheckoutTerminalMethod(method.value) && expressPaymentLoading === 'counter_terminal_prepaid')"
              depressed
              @click="submitExpressPayment(method.value)"
            >
              <v-icon class="mb-2">{{ method.icon }}</v-icon>
              <span>{{ method.text }}</span>
            </v-btn>
          </div>
          <v-btn
            v-if="canStartExpressSplit"
            class="text-none font-weight-bold mt-3"
            color="primary"
            block
            outlined
            :disabled="expressSubmitDisabled"
            :loading="expressPaymentLoading === 'counter_split_prepaid'"
            @click="startExpressSplitPayment"
          >
            <v-icon left>mdi-cash-multiple</v-icon>
            Diviser le paiement
          </v-btn>
          <div class="payment-picker-utilities">
            <v-btn
              v-if="!expressLoyaltyIsFree"
              class="payment-picker-utility text-none"
              :disabled="expressSubmitDisabled"
              :loading="expressPaymentLoading === 'Paiement au comptoir'"
              depressed
              @click="submitExpressPayLater"
            >
              <v-icon left>mdi-clock-outline</v-icon>
              <span>{{ expressIsDelivery ? 'Payer a la livraison' : 'Payer plus tard' }}</span>
            </v-btn>
            <v-btn
              class="payment-picker-utility text-none"
              :disabled="expressSubmitDisabled"
              depressed
              @click="openExpressDiscountDialog"
            >
              <v-icon left>mdi-percent</v-icon>
              <span>{{ expressDiscountLabel }}</span>
            </v-btn>
          </div>
        </v-card-text>
        <v-card-actions class="pt-0">
          <v-spacer />
          <v-btn text class="text-none" :disabled="expressPaymentLoading !== null" @click="expressPaymentDialog = false">
            Retour
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-if="expressPrepaymentIdentity && !isOrderEditActive" v-model="expressPrepaymentsDialog" max-width="520">
      <v-card>
        <v-card-title class="se-modal-title">Encaissements à reprendre</v-card-title>
        <v-card-text>
          <v-alert v-if="expressPrepaymentsError" dense outlined type="error" role="alert">
            {{ expressPrepaymentsError }}
          </v-alert>
          <v-progress-linear v-if="expressPrepaymentsLoading" indeterminate color="primary" />
          <v-btn
            v-if="expressPrepaymentAttempt"
            color="primary"
            class="text-none my-2"
            :loading="expressPaymentLoading !== null"
            @click="retryExpressPrepayment"
          >
            Vérifier la dernière commande
          </v-btn>
          <v-list v-if="expressPrepayments.length" class="py-0">
            <v-list-item
              v-for="order in expressPrepayments"
              :key="order.id"
              :disabled="expressPaymentLoading !== null || !!expressPrepaymentAttempt"
              @click="resumeExpressPrepayment(order)"
            >
              <v-list-item-content>
                <v-list-item-title>Commande #{{ order.orderNumber || order.id }}</v-list-item-title>
                <v-list-item-subtitle>Reste à payer {{ formatCurrency(order.remainingCents / 100) }}</v-list-item-subtitle>
              </v-list-item-content>
              <v-list-item-icon><v-icon>mdi-chevron-right</v-icon></v-list-item-icon>
            </v-list-item>
          </v-list>
          <p v-else-if="!expressPrepaymentsLoading && !expressPrepaymentsError && !expressPrepaymentAttempt" class="mb-0">
            Aucun paiement en attente.
          </p>
        </v-card-text>
        <v-card-actions>
          <v-btn v-if="expressPrepaymentsError" text class="text-none" @click="loadExpressPrepayments">Actualiser</v-btn>
          <v-spacer />
          <v-btn text class="text-none" @click="expressPrepaymentsDialog = false">Fermer</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <SplitPaymentDialog
      v-if="expressSplitOrder && !isOrderEditActive"
      :key="expressSplitOrder.id"
      :order="expressSplitOrder"
      express
      @close="closeExpressSplit"
      @discarded="closeExpressSplit"
      @paid="expressSplitPaid"
    />

    <v-dialog
      v-if="!isOrderEditActive"
      v-model="expressDiscountDialog"
      max-width="520"
    >
      <v-card>
        <v-card-title class="se-modal-title">Remise globale</v-card-title>
        <v-card-text>
          <div class="text-body-2 mb-3">
            La remise s'applique à toute la commande.
          </div>
          <v-btn-toggle
            v-model="expressDiscountDraftType"
            mandatory
            color="primary"
            class="d-flex mb-4"
          >
            <v-btn value="percent" class="flex-grow-1 text-none">
              Pourcentage
            </v-btn>
            <v-btn value="amount" class="flex-grow-1 text-none">
              Montant en euros
            </v-btn>
          </v-btn-toggle>
          <div v-if="expressDiscountDraftType === 'percent'" class="d-flex flex-wrap">
            <v-btn
              v-for="percentage in expressDiscountPercentages"
              :key="percentage"
              outlined
              color="primary"
              class="mr-2 mb-2 text-none"
              @click="expressDiscountDraftValue = percentage"
            >
              {{ percentage }} %
            </v-btn>
          </div>
          <v-text-field
            v-model="expressDiscountDraftValue"
            :label="expressDiscountDraftType === 'percent' ? 'Pourcentage' : 'Montant de la remise'"
            :suffix="expressDiscountDraftType === 'percent' ? '%' : '€'"
            type="number"
            min="0"
            step="0.01"
            outlined
            autofocus
          ></v-text-field>
          <div class="express-discount-preview">
            <div class="d-flex justify-space-between">
              <span>Total avant remise</span>
              <strong>{{ formatCurrency(total) }}</strong>
            </div>
            <div class="d-flex justify-space-between warning--text">
              <span>Remise</span>
              <strong>- {{ formatCurrency(expressDiscountPreview.amount) }}</strong>
            </div>
            <div class="d-flex justify-space-between text-h6 mt-2">
              <span>Total à payer</span>
              <strong>{{ formatCurrency(expressDiscountPreview.total) }}</strong>
            </div>
          </div>
        </v-card-text>
        <v-card-actions>
          <v-btn text class="text-none" @click="clearExpressDiscount">
            Supprimer
          </v-btn>
          <v-spacer />
          <v-btn
            text
            class="text-none"
            @click="expressPaymentDialog = true; expressDiscountDialog = false"
          >
            Annuler
          </v-btn>
          <v-btn color="primary" class="text-none" @click="applyExpressDiscount">
            Appliquer
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog
      v-if="!isOrderEditActive"
      v-model="expressReceiptDialog"
      max-width="560"
      persistent
    >
      <v-card>
        <v-card-title class="se-modal-title">
          {{ expressManualPaymentConfirmation ? 'Confirmer l’encaissement' : 'Ticket de caisse' }}
        </v-card-title>
        <v-card-text>
          <div v-if="expressManualPaymentConfirmation" class="mb-4">
            <div class="d-flex justify-space-between">
              <span>{{ pendingExpressPaymentMethod }}</span>
              <strong>{{ formatCurrency(expressPayableTotal) }}</strong>
            </div>
            <p class="mb-0 mt-2">Confirmez une fois le paiement reçu.</p>
          </div>
          <div class="express-receipt-grid">
            <v-btn
              class="express-receipt-tile text-none"
              color="primary"
              :disabled="expressReceiptPrinting"
              depressed
              dark
              @click="confirmExpressReceipt(true)"
            >
              <template v-if="expressReceiptPrinting">
                <v-icon class="mb-2 mdi-spin">mdi-loading</v-icon>
                <span>Impression...</span>
              </template>
              <template v-else>
                <v-icon class="mb-2">mdi-printer-outline</v-icon>
                <span>{{ expressManualPaymentConfirmation ? 'Encaisser et imprimer' : 'Imprimer ticket' }}</span>
              </template>
            </v-btn>
            <v-btn
              class="express-receipt-tile text-none"
              color="grey lighten-3"
              depressed
              @click="confirmExpressReceipt(false)"
            >
              <v-icon class="mb-2">mdi-receipt-text-remove-outline</v-icon>
              <span>{{ expressManualPaymentConfirmation ? 'Encaisser sans ticket' : 'Pas de ticket' }}</span>
            </v-btn>
          </div>
        </v-card-text>
        <v-card-actions class="pt-0">
          <v-spacer />
          <v-btn
            text
            class="text-none"
            @click="closeExpressReceiptChoice"
          >
            Retour
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="expressTableDialog" max-width="720">
      <v-card>
        <v-card-title class="se-modal-title">Choisir la table</v-card-title>
        <v-card-text>
          <div class="express-table-grid">
            <v-btn
              v-for="table in dataTables"
              :key="table.id"
              class="express-table-tile text-none"
              :color="
                String(expressSelectedTable) === String(table.id)
                  ? 'primary'
                  : 'grey lighten-3'
              "
              :dark="String(expressSelectedTable) === String(table.id)"
              depressed
              @click="selectExpressTable(table)"
            >
              <v-icon class="mb-2">mdi-table-chair</v-icon>
              <span>{{ table.name }}</span>
            </v-btn>
          </div>
        </v-card-text>
      </v-card>
    </v-dialog>

    <v-dialog v-model="expressServiceDialog" max-width="560">
      <v-card>
        <v-card-title class="se-modal-title">{{ canUseDeliveryService ? 'Mode de remise' : 'Sur place ou à emporter' }}</v-card-title>
        <v-card-text>
          <div class="express-service-grid" :class="{ 'express-service-grid--delivery': canUseDeliveryService && !isOrderEditActive }">
            <v-btn
              class="express-service-tile text-none"
              :class="{ 'express-service-tile--active': !expressIsTakeaway && !expressIsDelivery }"
              :color="!expressIsTakeaway && !expressIsDelivery ? 'primary' : 'grey lighten-3'"
              :dark="!expressIsTakeaway && !expressIsDelivery"
              :disabled="canUseDeliveryService && expressDeliveryLocked"
              depressed
              @click="selectExpressService(false)"
            >
              <v-icon class="mb-2">mdi-storefront-outline</v-icon>
              <span>
                Sur place
                <small v-if="!expressIsTakeaway && !expressIsDelivery" class="express-choice-state">
                  Choisi
                </small>
              </span>
            </v-btn>
            <v-btn
              class="express-service-tile text-none"
              :class="{ 'express-service-tile--active': expressIsTakeaway && !expressIsDelivery }"
              :color="expressIsTakeaway && !expressIsDelivery ? 'primary' : 'grey lighten-3'"
              :dark="expressIsTakeaway && !expressIsDelivery"
              :disabled="canUseDeliveryService && expressDeliveryLocked"
              depressed
              @click="selectExpressService(true)"
            >
              <v-icon class="mb-2">mdi-shopping-outline</v-icon>
              <span>
                À emporter
                <small v-if="expressIsTakeaway && !expressIsDelivery" class="express-choice-state">
                  Choisi
                </small>
              </span>
            </v-btn>
            <v-btn v-if="canUseDeliveryService && !isOrderEditActive" class="express-service-tile text-none"
              :class="{ 'express-service-tile--active': expressIsDelivery }" :color="expressIsDelivery ? 'primary' : 'grey lighten-3'"
              :dark="expressIsDelivery" :disabled="expressDeliveryUnavailable || expressDeliveryLocked || containsWeighing" depressed @click="openExpressDeliveryDialog">
              <v-icon class="mb-2">mdi-truck-delivery-outline</v-icon>
              <span>Livraison<small v-if="containsWeighing">Indisponible avec une pesée</small><small v-else-if="expressIsDelivery" class="express-choice-state">Choisi</small></span>
            </v-btn>
          </div>
        </v-card-text>
      </v-card>
    </v-dialog>

    <DeliveryOrderDialog v-if="canUseDeliveryService && expressDeliveryMounted && !isOrderEditActive" :key="expressDeliveryEpoch" ref="expressDelivery"
      v-model="expressDeliveryDialog" :shop-id="expressDeliveryShopId"
      :customer.sync="expressCustomer" :phone.sync="expressPhone" :remark.sync="expressRemark"
      :phone-profile="clientPhoneResult && clientPhoneResult.customer" :phone-lookup-message="clientPhoneMessage"
      :cart="expressDeliveryDialog || expressIsDelivery ? cartItem : []" :discount="expressDeliveryDiscount" :locked="expressDeliveryLocked"
      @address="expressDeliveryResolution = $event" @quote="expressDeliveryQuote = $event" @ready="expressDeliveryReady = $event" @confirm="confirmExpressDelivery" />

    <ScaleDialog
      v-if="weighingProduct && canWeigh"
      :key="expressDeliveryShopId"
      :product="weighingProduct"
      :shop-id="expressDeliveryShopId"
      @close="weighingProduct = null"
      @confirm="confirmWeighing"
    />

    <v-dialog
      v-model="customizationDialog"
      content-class="customization-dialog"
      max-width="920"
      persistent
    >
      <ProductCustomizationWizard
        v-if="selectedItem"
        v-model="selectedChoiceIds"
        :linked-choice-configurations.sync="linkedChoiceConfigurations"
        :product="selectedItem"
        :initial-step-id="customizationStepId"
        @confirm="confirmCustomization"
        @cancel="closeCustomizationWizard"
      />
    </v-dialog>
    <!-- <pre>{{ dataProduct }}</pre> -->
    <!-- <pre>server{{ mainconfig.default.server }}</pre> -->
    <!-- <pre>{{ breakpoint }}</pre> -->
    <!-- <pre>acces :{{ access }}</pre>
    <pre>ici {{ itemDialog }}</pre> -->
    <v-snackbar
      v-if="showMenuSnackbars"
      v-model="kitchenClosedSnackbar"
      color="warning"
      timeout="4500"
      top
    >
      {{ kitchenClosedMessage }}
      <template #action="{ attrs }">
        <v-btn text v-bind="attrs" @click="kitchenClosedSnackbar = false">
          Fermer
        </v-btn>
      </template>
    </v-snackbar>
    <v-snackbar
      v-if="showMenuSnackbars"
      v-model="cartAddSnackbar"
      color="success"
      timeout="2200"
      bottom
    >
      <v-icon left>mdi-cart-check</v-icon>
      {{ cartAddSnackbarText }}
      <template #action="{ attrs }">
        <v-btn text v-bind="attrs" @click="openCart">Voir le panier</v-btn>
      </template>
    </v-snackbar>
  </v-container>
</template>
<script>
import Loading from '@/components/loading'
import ProductCustomizationWizard from '@/components/products/ProductCustomizationWizard'
import PickupReadyTimeSelect from '@/components/orders/PickupReadyTimeSelect.vue'
import price from '@/helpers/price'
import { weighedCartLine } from '@/helpers/weightedProduct'
import { canAccessModule } from '@/helpers/staffRoles'
import {
  buildCartCustomizationProduct,
  findCartTargetForCheckoutError,
  getLinkedChoiceConfigurations,
  getSelectedChoiceIds,
  groupCustomizationSelections,
  mergeConfiguredCartLine,
  replaceConfiguredCartLine,
} from '@/helpers/customizations'
import {
  buildCashierReceiptPayload,
} from '@/helpers/cashierReceipt'
import {
  sendReceiptBundle,
} from '@/helpers/receiptBundle'
import { getPaymentMethodOptions } from '@/helpers/paymentMethods'
import { calculateDiscount } from '@/helpers/discount'
import { buildCheckoutIntentSignature } from '@/helpers/counterCheckout'
import { expressPrepaymentScope, isExpressPrepayment, splitPrepayment, terminalPrepayment } from '@/helpers/expressPrepayment'
import { canUseStaffLoyalty, staffLoyaltyMixin } from '@/helpers/staffLoyalty'
import DeliveryOrderDialog from '@/components/delivery/DeliveryOrderDialog.vue'
import LoyaltyGiftRequest from '@/components/loyalty/LoyaltyGiftRequest.vue'
import cashierDelivery from '@/mixins/cashierDelivery'
import terminalCheckout from '@/mixins/terminalCheckout'
import { completePhone, phoneLookupMixin } from '@/helpers/clientPhone'
// import * as config from '@/nuxt.config'
const productTracksStock = (product = {}) =>
  [true, 1, '1'].includes(product.track_stock)
export default {
  components: {
    Loading,
    ProductCustomizationWizard,
    PickupReadyTimeSelect,
    DeliveryOrderDialog,
    LoyaltyGiftRequest,
    ScaleDialog: () => import('@/components/cashregister/ScaleDialog.vue'),
    SplitPaymentDialog: () => import('@/components/cashregister/SplitPaymentDialog.vue'),
  },
  mixins: [price, cashierDelivery, terminalCheckout, phoneLookupMixin, staffLoyaltyMixin],
  async beforeRouteLeave(to, from, next) {
    if (
      this.isOrderEditActive &&
      this.orderEditDirty &&
      !this.allowRouteLeave
    ) {
      if (!window.confirm('Quitter sans enregistrer les modifications ?')) {
        next(false)
        return
      }
      await this.$store.dispatch('orderEdit/cancel')
      next()
      return
    }
    if ((this.expressIsDelivery && this.expressPaymentLoading !== null) || isExpressPrepayment(this.expressPaymentLoading)) {
      next(false)
      return
    }
    next()
  },
  layout() {
    return parseInt(localStorage.getItem('access')) === 0
      ? 'default'
      : 'clientside'
  },
  middleware: 'auth',
  props: {
    embeddedOrderEdit: {
      type: Boolean,
      default: false,
    },
  },
  data: () => ({
    weighingProduct: null,
    customizationDialog: false,
    previewDialog: false,
    previewItem: null,
    selectedItem: null,
    selectedChoiceIds: [],
    linkedChoiceConfigurations: [],
    customizationStepId: null,
    customizationCatalogRequest: null,
    editingCartIndex: null,
    // config: config,
    alert: null,
    alertType: null,
    alertText: null,
    dialog: false,
    loadPage: false,
    kitchenClosedSnackbar: false,
    kitchenClosedMessage:
      'La cuisine est fermée. Aucune nouvelle commande possible.',
    cartAddSnackbar: false,
    cartAddSnackbarText: 'Produit ajouté au panier',
    cartItem: [],
    total: 0,
    idxCart: 0,
    clientCartPulse: false,
    clientCartPulseTimer: null,
    allowRouteLeave: false,
    productViewMode: 'all',
    activeMobileCategory: null,
    activeExpressCategory: null,
    expressSelectedTable: parseInt(localStorage.getItem('service_point_id')) || null,
    expressCustomer: '',
    expressPhone: '',
    expressRemark: '',
    expressIsTakeaway: false,
    requestedReadyTime: '',
    expressPaymentLoading: null,
    expressPaymentDialog: false,
    expressPrepayments: [],
    expressPrepaymentsDialog: false,
    expressPrepaymentsLoading: false,
    expressPrepaymentsError: '',
    expressPrepaymentsRequest: 0,
    expressPrepaymentEpoch: 0,
    expressSplitOrder: null,
    expressSplitReceipt: null,
    expressDiscountDialog: false,
    expressDiscountType: 'none',
    expressDiscountValue: 0,
    expressDiscountDraftType: 'percent',
    expressDiscountDraftValue: 0,
    expressReceiptDialog: false,
    expressReceiptPrinting: false,
    expressTableDialog: false,
    expressServiceDialog: false,
    pendingExpressPaymentMethod: null,
    pendingExpressLoyaltyReward: null,
    expressLoyaltyReward: null,
    expressLoyaltyGiftRewardId: null,
  }),

  computed: {
    phoneLookupInput() { return this.expressPhone },
    phoneLookupName() { return this.expressCustomer },
    phoneLookupEnabled() { return this.isAdminView && !this.isOrderEditActive },
    staffLoyaltyEnabled() {
      return this.phoneLookupEnabled && !this.expressIsDelivery && canUseStaffLoyalty(this.$store.get('users/user'))
    },
    expressLoyaltyPoints() { return this.staffLoyaltyMember?.available ?? this.clientPhonePoints },
    categories() {
      const items = this.dataProduct
        .map((x) => String(x.category || '').trim())
        .filter(Boolean)
      return [...new Set(items)]
    },
    categoryImages() {
      return this.dataProduct.reduce((images, product) => {
        const category = String(product.category || '').trim()
        if (!category || images[category]) return images
        images[category] = product.category_image || product.categoryImage || ''
        return images
      }, {})
    },
    staticURL() {
      return this.$store.get('staticURL').replace(/\/+$/, '')
    },
    canWeigh() {
      const user = this.$store.get('users/user') || {}
      const cashier = Number(user.access) === 1 && canAccessModule(user.access, 'cashregister', user.module_permissions)
      return user.access != null && (Number(user.access) === 0 || cashier) &&
        !['service_point', 'customer'].includes(user.session_subject) && this.expressDeliveryShopId > 0 &&
        !this.isOrderEditActive && !this.expressIsDelivery
    },
    containsWeighing() {
      return this.cartItem.some(line => line.weight_grams)
    },
    dataProduct() {
      return this.$store
        .get('products/dataProduct')
        .filter((x) => x.archived === 0 && !this.isProductHidden(x))
        .filter(x => x.sale_unit !== 'kg' || this.canWeigh)
    },
    dataTables() {
      return this.$store.get('servicePoints/items') || []
    },
    productsByCategory() {
      return this.dataProduct.reduce((groups, product) => {
        const category = String(product.category || '').trim()
        if (!category) return groups
        if (!groups[category]) groups[category] = []
        groups[category].push(product)
        return groups
      }, {})
    },
    totalPage() {
      return this.$store.get('products/totalPage')
    },
    stateDialog() {
      return this.$store.get('stateDialog')
    },
    isKitchenClosed() {
      return [true, 1, '1', 'true'].includes(
        this.$store.get('shop/kitchen_closed')
      )
    },
    shopInfo() {
      return {
        shop_name: this.$store.get('shop/shop_name'),
        shop_adress: this.$store.get('shop/shop_adress'),
        shop_siret: this.$store.get('shop/shop_siret'),
        shop_naf: this.$store.get('shop/shop_naf'),
        shop_vat_number: this.$store.get('shop/shop_vat_number'),
        receipt_review_qr_url: this.$store.get('shop/receipt_review_qr_url'),
        receipt_review_qr_label: this.$store.get('shop/receipt_review_qr_label'),
        cash_register_number: this.$store.get('shop/cash_register_number'),
        shop_phone: this.$store.get('shop/shop_phone'),
        shop_printer_ip: this.$store.get('shop/shop_printer_ip'),
        smart_print_app: this.$store.get('shop/smart_print_app'),
        activate_tva: this.$store.get('shop/activate_tva'),
      }
    },
    clientOrderStatus() {
      return this.$store.get('cart/clientOrderStatus') || 'idle'
    },
    clientOrderOrderId() {
      return this.$store.get('cart/clientOrderOrderId') || null
    },
    hasUnsafeCheckoutAttempt() {
      return !this.isOrderEditActive && (
        Boolean(this.clientOrderOrderId) ||
        ['pending', 'uncertain', 'stripe_prepared'].includes(
          this.clientOrderStatus
        )
      )
    },
    expressPrepaymentIdentity() {
      return this.$store.get('authenticated') ? expressPrepaymentScope(this.$store.get('users/user')) : null
    },
    expressPrepaymentAttempt() {
      const attempt = this.$store.get('cart/clientOrderPayload')
      return this.hasUnsafeCheckoutAttempt && this.expressPrepaymentIdentity &&
        attempt?.expressPrepaymentScope === this.expressPrepaymentIdentity &&
        isExpressPrepayment(attempt.payment_mode) ? attempt : null
    },
    showExpressPrepayments() {
      return Boolean(this.expressPrepaymentIdentity && !this.isOrderEditActive &&
        (this.expressPrepaymentAttempt || this.expressPrepayments.length || this.expressPrepaymentsError))
    },
    canStartExpressSplit() {
      return Boolean(this.expressPrepaymentIdentity && !this.isOrderEditActive && !this.expressIsDelivery &&
        this.expressPayableTotal > 0)
    },
    expressCartLocked() {
      return !this.isOrderEditActive && (
        this.expressIsDelivery && this.expressDeliveryLocked ||
        Boolean(this.expressPrepaymentAttempt) || isExpressPrepayment(this.expressPaymentLoading)
      )
    },
    isOrderEditActive() {
      return this.$store.get('orderEdit/active') === true
    },
    isQrBootstrapReady() {
      const user = this.$store.get('users/user') || {}
      return (
        user.qrSessionReady === true &&
        user.qrSessionToken === localStorage.getItem('table_access_token')
      )
    },
    orderEditDirty() {
      return this.$store.get('orderEdit/dirty') === true
    },
    isAdminView() {
      const user = this.$store.get('users/user') || {}
      const storedAccess = process.client ? localStorage.getItem('access') : null
      const access = user.access === undefined ? storedAccess : user.access
      return Number(access) === 0
    },
    isClientMenuView() {
      return !this.isAdminView && !this.isOrderEditActive
    },
    tableLoyaltyRoute() {
      const user = this.$store.get('users/user') || {}
      const shopId = Number(user.shopid)
      if (!this.isClientMenuView || user.session_subject !== 'service_point' ||
        (user.source || user.order_source) !== 'table_qr' || !Number.isInteger(shopId) || shopId < 1) return null
      return { path: '/compte/fidelite', query: { shopId: String(shopId) } }
    },
    selectedClientTable() {
      const storedTable = process.client
        ? localStorage.getItem('service_point_id')
        : null
      const selectedId =
        (this.$store.get('users/user') || {}).service_point_id || storedTable
      return (
        this.dataTables.find((table) => {
          return String(table.id) === String(selectedId)
        }) || null
      )
    },
    clientServiceSubtitle() {
      const tableName =
        (this.selectedClientTable && this.selectedClientTable.name) ||
        (this.$store.get('users/user') || {}).service_point_name ||
        (process.client ? localStorage.getItem('service_point_name') : '') ||
        ''
      return tableName || ''
    },
    isLargeProductView() {
      return this.canUseLargeProductView && this.productViewMode === 'all'
    },
    canUseLargeProductView() {
      return this.isAdminView && this.$vuetify.breakpoint.smAndUp
    },
    showMenuSnackbars() {
      return this.$vuetify.breakpoint.smAndUp
    },
    expressProducts() {
      if (!this.activeExpressCategory) return this.dataProduct
      return this.dataProduct.filter(
        (product) =>
          String(product.category || '').trim() === this.activeExpressCategory
      )
    },
    selectedExpressTable() {
      return (
        this.dataTables.find((table) => {
          return String(table.id) === String(this.expressSelectedTable)
        }) || null
      )
    },
    selectedExpressTableName() {
      if (this.selectedExpressTable) return this.selectedExpressTable.name
      return 'Choisir une destination'
    },
    expressSelectedServiceLabel() {
      if (this.expressIsDelivery) return 'Livraison'
      return this.expressIsTakeaway ? 'À emporter' : 'Sur place'
    },
    expressPaymentMethods() {
      const terminalReader = (!this.expressIsDelivery && (!this.expressPrepaymentIdentity || this.expressPayableTotal < 0.5)) ||
        (this.expressLoyaltyReward && this.expressLoyaltyReward.totalCents < 50)
        ? null : this.checkoutTerminalReader
      return getPaymentMethodOptions(this.$store.get('shop/shop_payment_methods'), terminalReader)
    },
    expressManualPaymentConfirmation() {
      const method = this.pendingExpressPaymentMethod
      return Boolean(method && method !== 'loyalty_zero_total' && !this.expressIsDelivery &&
        !this.isCheckoutTerminalMethod(method))
    },
    expressDiscountPercentages() {
      return (
        this.$store.get('shop/shop_discount_percentages') || [5, 10, 15, 20]
      )
    },
    expressDiscountPreview() {
      return calculateDiscount({
        subtotal: this.total,
        type: this.expressDiscountDraftType,
        value: this.expressDiscountDraftValue,
      })
    },
    expressCheckoutTotal() {
      if (this.expressIsDelivery) return (this.expressDeliveryQuote?.grandTotalCents || 0) / 100
      return calculateDiscount({
        subtotal: this.total,
        type: this.expressDiscountType,
        value: this.expressDiscountValue,
      }).total
    },
    expressLoyaltyQuoteContext() {
      if (!this.staffLoyaltyMember || !this.isLargeProductView || !this.expressSelectedTable || !this.cartItem.length) return null
      return {
        customer: String(this.expressCustomer || '').trim() || 'Client comptoir',
        servicePointId: this.expressSelectedTable,
        total: this.roundPrice(this.expressCheckoutTotal),
        discountType: this.expressDiscountType,
        discountValue: this.expressDiscountValue,
        phone: String(this.expressPhone || '').trim(),
        isTakeaway: this.expressIsTakeaway,
        dataCart: this.cartItem,
        loyaltyMemberId: this.staffLoyaltyMember.id,
      }
    },
    expressLoyaltyContextKey() {
      return this.expressLoyaltyQuoteContext ? buildCheckoutIntentSignature(this.expressLoyaltyQuoteContext) : null
    },
    expressGiftScope() {
      const phone = completePhone(this.expressPhone)
      return this.staffLoyaltyEnabled && this.expressSelectedTable && phone
        ? JSON.stringify([this.expressDeliveryShopId, this.expressSelectedTable, phone]) : null
    },
    expressLoyaltyIsFree() {
      return this.expressLoyaltyReward?.totalCents === 0
    },
    expressPayableTotal() {
      return this.expressLoyaltyReward ? this.expressLoyaltyReward.totalCents / 100 : this.expressCheckoutTotal
    },
    expressLoyaltyCheckoutPayload() {
      if (this.expressGiftScope && this.expressLoyaltyGiftRewardId) return { loyaltyGiftRewardId: this.expressLoyaltyGiftRewardId }
      const reward = this.expressLoyaltyReward
      return reward && this.expressLoyaltyQuoteContext ? {
        loyaltyMemberId: this.expressLoyaltyQuoteContext.loyaltyMemberId,
        loyaltyRewardId: reward.rewardId,
        loyaltyConfirmed: true,
        loyaltyExpectedDiscountCents: reward.discountCents,
        loyaltyExpectedPointsCost: reward.pointsCost,
        loyaltyProgramVersion: reward.programVersion,
      } : {}
    },
    expressDiscountLabel() {
      if (this.expressDiscountType === 'percent') {
        return `Remise ${this.expressDiscountValue} %`
      }
      if (this.expressDiscountType === 'amount') {
        return `Remise ${this.formatCurrency(this.expressDiscountValue)}`
      }
      return 'Remise'
    },
    expressSubmitDisabled() {
      return (
        this.isKitchenClosed ||
        this.expressPaymentLoading !== null ||
        this.cartItem.length === 0 ||
        this.hasUnsafeCheckoutAttempt ||
        (this.expressIsDelivery ? !this.expressDeliveryValid : !this.expressSelectedTable)
      )
    },
  },
  watch: {
    expressPrepaymentIdentity: {
      sync: true,
      handler() {
        this.expressPrepaymentEpoch++
        this.expressPrepaymentsRequest++
        this.expressPrepayments = []
        this.expressPrepaymentsError = ''
        this.expressPrepaymentsLoading = false
        this.expressPrepaymentsDialog = false
        this.expressSplitOrder = null
        if (this.expressSplitReceipt) this.expressReceiptDialog = false
        this.expressSplitReceipt = null
        if (isExpressPrepayment(this.expressPaymentLoading)) {
          this.expressPaymentLoading = null
          this.expressReceiptPrinting = false
          this.expressPaymentDialog = false
          this.expressReceiptDialog = false
        }
        if (this._isMounted) this.loadExpressPrepayments()
      },
    },
    expressLoyaltyContextKey: { sync: true, handler() { this.expressLoyaltyReward = null } },
    expressGiftScope: { sync: true, handler() { this.expressLoyaltyGiftRewardId = null } },
    dataTables(points) {
      if (!this.expressSelectedTable && Array.isArray(points)) {
        const counter = points.find((point) => point.system_key === 'counter')
        if (counter) this.expressSelectedTable = counter.id
      }
    },
    categories() {
      this.ensureActiveMobileCategory()
      if (typeof this.ensureActiveExpressCategory === 'function') {
        this.ensureActiveExpressCategory()
      }
    },
  },
  async mounted() {
    this.loadPage = true
    if (this.isOrderEditActive) {
      this.cartItem = JSON.parse(
        JSON.stringify(this.$store.get('orderEdit/draftCart') || [])
      )
      this.total = Number(this.$store.get('orderEdit/draftTotal') || 0)
      this.indexCart()
      await Promise.all([
        this.$store.dispatch('products/getProducts'),
        this.$store.dispatch('shop/getCurrentShopInfo'),
        this.$store.dispatch('servicePoints/getAll'),
      ])
      if (typeof this.ensureActiveMobileCategory === 'function') {
        this.ensureActiveMobileCategory()
      }
      if (typeof this.ensureActiveExpressCategory === 'function') {
        this.ensureActiveExpressCategory()
      }
      this.loadPage = false
      return
    }

    if (this.hasUnsafeCheckoutAttempt) {
      this.restorePersistedCheckoutCart()
      if (!this.expressPrepaymentAttempt) {
        this.loadPage = false
        this.$router.replace('/cart')
        return
      }
      this.expressPrepaymentsDialog = true
    }

    const shouldResetRejectedCheckout = [
      'prewrite_rejected',
      'reprice_required',
    ].includes(this.clientOrderStatus)

    if (shouldResetRejectedCheckout) {
      await this.$store.dispatch('cart/abandonCheckout', { safe: true })
    }

    const existingCart = shouldResetRejectedCheckout
      ? null
      : this.$store.get('cart/dataCart')
    if (Array.isArray(existingCart) && existingCart.length > 0) {
      this.restorePersistedCheckoutCart()
    } else {
      this.cartItem = []
    }

    if (this.isQrBootstrapReady) {
      if (typeof this.ensureActiveMobileCategory === 'function') {
        this.ensureActiveMobileCategory()
      }
      if (typeof this.ensureActiveExpressCategory === 'function') {
        this.ensureActiveExpressCategory()
      }
      this.loadPage = false
      return
    }

    const calls = [
      this.$store.dispatch('products/getProducts'),
      this.$store.dispatch('shop/getCurrentShopInfo'),
      this.$store.dispatch('servicePoints/getAll'),
    ]
    if (this.expressPrepaymentIdentity) calls.push(this.loadExpressPrepayments())
    if (!Array.isArray(existingCart) || existingCart.length === 0) {
      calls.push(
        this.$store.dispatch('cart/setTotal', 0),
        this.$store.dispatch('cart/setIndex', 0),
        this.$store.dispatch('cart/setTocart', null)
      )
    }
    Promise.all(calls).finally(() => {
      if (typeof this.ensureActiveMobileCategory === 'function') {
        this.ensureActiveMobileCategory()
      }
      if (typeof this.ensureActiveExpressCategory === 'function') {
        this.ensureActiveExpressCategory()
      }
      this.loadPage = false
    })
  },
  beforeDestroy() {
    if (this.clientCartPulseTimer) {
      clearTimeout(this.clientCartPulseTimer)
    }
  },

  methods: {
    onClientPhoneResolved(result) {
      if (this.expressCartLocked || String(this.expressCustomer || '').trim()
        || result?.status !== 'resolved' || !result.customer?.name) return
      this.expressCustomer = result.customer.name
      this.clientPhoneSuggestedName = { phone: result.phone, name: result.customer.name, scope: this.phoneLookupScope }
    },
    clearClientPhoneName() { this.expressCustomer = '' },
    ensureActiveMobileCategory() {
      if (!this.categories.length) {
        this.activeMobileCategory = null
        return
      }
      if (!this.categories.includes(this.activeMobileCategory)) {
        this.activeMobileCategory = this.categories[0]
      }
    },
    setActiveMobileCategory(category) {
      this.activeMobileCategory = category
    },
    scrollMobileCategories(direction) {
      const scroller = this.$refs.mobileCategoryBar
      if (!scroller) return
      const distance = Math.max(160, scroller.clientWidth * 0.7)
      if (typeof scroller.scrollBy === 'function') {
        scroller.scrollBy({
          left: direction * distance,
          behavior: 'smooth',
        })
        return
      }
      scroller.scrollLeft += direction * distance
    },
    scrollToMobileCategory(category) {
      this.setActiveMobileCategory(category)
      this.$nextTick(() => {
        const target = this.$refs[`mobileCategory-${category}`]
        const element = Array.isArray(target) ? target[0] : target
        const scroller = this.$refs.mobileCategoryProducts
        if (!element) {
          return
        }
        if (this.isClientMenuView) {
          const stickyOffset = this.$vuetify.breakpoint.xsOnly ? 74 : 92
          const top =
            element.getBoundingClientRect().top +
            window.pageYOffset -
            stickyOffset
          window.scrollTo({ top: Math.max(top, 0), behavior: 'smooth' })
          return
        }
        if (!scroller) {
          return
        }
        const top =
          element.getBoundingClientRect().top -
          scroller.getBoundingClientRect().top +
          scroller.scrollTop
        if (typeof scroller.scrollTo === 'function') {
          scroller.scrollTo({ top, behavior: 'smooth' })
          return
        }
        scroller.scrollTop = top
      })
    },
    cartLineCustomizationGroups(item) {
      return groupCustomizationSelections(
        item && (item.selections || item.customizationList)
      )
    },
    productCartQuantity(product) {
      const productId = product && product.id
      return this.cartItem.reduce((sum, line) => {
        return String(line.id) === String(productId)
          ? sum + Number(line.qty || 0)
          : sum
      }, 0)
    },
    restorePersistedCheckoutCart() {
      const payload = this.$store.get('cart/clientOrderPayload') || {}
      const persistedCart = Array.isArray(payload.dataCart)
        ? payload.dataCart
        : this.$store.get('cart/dataCart')
      this.cartItem = Array.isArray(persistedCart)
        ? JSON.parse(JSON.stringify(persistedCart))
        : []
      this.total = Number(
        payload.expected_total == null
          ? this.$store.get('cart/totalCart') || 0
          : payload.expected_total
      )
      this.idxCart = this.cartItem.reduce(
        (sum, line) => sum + Number(line.qty || line.quantity || 0),
        0
      )
      this.$store.dispatch('cart/setTocart', this.cartItem)
      this.$store.dispatch('cart/setTotal', this.total)
      this.$store.dispatch('cart/setIndex', this.idxCart)
    },
    openProductPreview(item) {
      this.previewItem = item
      this.previewDialog = true
    },
    closeProductPreview() {
      this.previewDialog = false
    },
    productImageSrc(image) {
      const fileName = image || 'default.png'
      return `${this.staticURL}/api/v1/imgproducts/${fileName}`
    },
    categoryImage(category) {
      return this.categoryImages[String(category || '').trim()] || ''
    },
    categoryImageSrc(image) {
      return `${this.staticURL}/api/v1/imgcategories/${image}`
    },
    addPreviewItemToCart() {
      if (!this.previewItem) return

      const item = this.previewItem
      this.previewDialog = false
      this.addToCart(item)
    },
    closeCustomizationWizard() {
      this.customizationDialog = false
      this.customizationCatalogRequest = null
      this.selectedItem = null
      this.selectedChoiceIds = []
      this.linkedChoiceConfigurations = []
      this.customizationStepId = null
      this.editingCartIndex = null
    },
    editCartLine(lineIndex, productStepId = null, refreshCatalog = false) {
      if (this.expressCartLocked) return
      const line = this.cartItem[lineIndex]
      if (!line) return

      const request = {}
      this.customizationCatalogRequest = request
      const openEditor = () => {
        if (this._isDestroyed || this.customizationCatalogRequest !== request ||
          this.cartItem[lineIndex] !== line || this.expressCartLocked) return
        this.customizationCatalogRequest = null
        const product = buildCartCustomizationProduct(line, this.dataProduct)
        if (!product.customization_steps?.length && !line.customization_steps?.length) return

        this.editingCartIndex = lineIndex
        this.selectedItem = product
        this.selectedChoiceIds = getSelectedChoiceIds(line)
        this.linkedChoiceConfigurations = getLinkedChoiceConfigurations(line)
        this.customizationStepId = productStepId
        this.customizationDialog = true
      }
      if (refreshCatalog && !line.usesOrderCustomizationSteps) {
        return this.$store.dispatch('products/getProducts', { preserveOnError: true }).then(openEditor)
      }
      openEditor()
    },
    confirmCustomization(customization) {
      if (this.expressCartLocked) return
      if (!this.selectedItem) return

      const isEditing = Number.isInteger(this.editingCartIndex)
      const sourceLine = isEditing ? this.cartItem[this.editingCartIndex] : null
      if (isEditing && !sourceLine) {
        this.closeCustomizationWizard()
        return
      }
      const qty = sourceLine ? Number(sourceLine.qty || 1) : 1
      const price = this.roundPrice(customization.unitPrice)
      const selections = (customization.selections || []).map((selection) => ({
        ...selection,
      }))
      const line = {
        ...this.selectedItem,
        basePrice: this.selectedItem.price,
        selectedChoiceIds: [...(customization.selectedChoiceIds || [])],
        linkedChoiceConfigurations: getLinkedChoiceConfigurations(customization),
        ...(sourceLine?.requiresReconfiguration && { requiresReconfiguration: false }),
        selections,
        customizationList: selections.map((selection) => ({
          ...selection,
          name: selection.choice_name || selection.name,
          price: selection.extra_price,
        })),
        price,
        qty,
        subtotal: this.roundPrice(price * qty),
      }
      this.cartItem = sourceLine
        ? replaceConfiguredCartLine(this.cartItem, this.editingCartIndex, line)
        : mergeConfiguredCartLine(this.cartItem, line)
      this.closeCustomizationWizard()
      this.totalPrice()
      this.indexCart()
      if (!isEditing) {
        this.showCartAddFeedback(line)
      }
    },
    customizationUnavailableReason(product) {
      const reason = product && product.customization_unavailable_reason
      if (typeof reason === 'string' && reason.trim()) return reason
      if (reason && reason.code === 'INSUFFICIENT_AVAILABLE_CHOICES') {
        return `Choix disponibles insuffisants (${Number(
          reason.available_choice_count || 0
        )}/${Number(reason.minimum_choices || 0)}).`
      }
      return 'La personnalisation requise est indisponible.'
    },
    change() {
      this.dialog = this.stateDialog
    },
    toggleProductViewMode() {
      this.productViewMode = this.isLargeProductView ? 'categories' : 'all'
    },
    ensureActiveExpressCategory() {
      if (!this.categories.length) {
        this.activeExpressCategory = null
        return
      }
      if (
        this.activeExpressCategory &&
        !this.categories.includes(this.activeExpressCategory)
      ) {
        this.activeExpressCategory = null
      }
    },
    setExpressCategory(category) {
      this.activeExpressCategory = category
    },
    openExpressTableDialog() {
      this.expressTableDialog = true
    },
    openExpressServiceDialog() {
      this.expressServiceDialog = true
    },
    openExpressPaymentDialog() {
      if (this.isOrderEditActive) return
      if (this.expressSubmitDisabled) return
      if (this.expressLoyaltyIsFree) {
        this.submitExpressPayment('loyalty_zero_total')
        return
      }
      this.expressPaymentDialog = true
    },
    openExpressDiscountDialog() {
      if (this.isOrderEditActive) return
      this.expressDiscountDraftType =
        this.expressDiscountType === 'none'
          ? 'percent'
          : this.expressDiscountType
      this.expressDiscountDraftValue =
        this.expressDiscountType === 'none' ? 0 : this.expressDiscountValue
      this.expressPaymentDialog = false
      this.expressDiscountDialog = true
    },
    applyExpressDiscount() {
      if (this.isOrderEditActive) return
      const preview = this.expressDiscountPreview
      if (!preview.value || !preview.amount) {
        this.clearExpressDiscount()
        return
      }
      this.expressDiscountType = preview.type
      this.expressDiscountValue = preview.value
      this.expressDiscountDialog = false
      this.expressPaymentDialog = true
    },
    clearExpressDiscount({ reopenPaymentDialog = true } = {}) {
      this.expressDiscountType = 'none'
      this.expressDiscountValue = 0
      this.expressDiscountDraftValue = 0
      this.expressDiscountDialog = false
      if (reopenPaymentDialog) this.expressPaymentDialog = true
    },
    selectExpressTable(table) {
      if (!table) return
      this.expressSelectedTable = table.id
      this.expressTableDialog = false
    },
    selectExpressService(value) {
      if (this.canUseDeliveryService && this.expressDeliveryLocked) return
      this.setExpressTakeaway(value)
      this.expressServiceDialog = false
    },
    setExpressTakeaway(value) {
      if (this.canUseDeliveryService && this.expressDeliveryLocked) return
      this.resetExpressDelivery()
      this.expressIsTakeaway = value === true
    },
    isProductHidden(product) {
      return [true, 1, '1'].includes(product.is_hidden)
    },
    totalPrice() {
      this.total = this.cartItem.reduce((sum, el) => {
        return this.roundPrice(sum + this.parsePrice(el.subtotal))
      }, 0)
      if (this.isOrderEditActive) {
        return this.$store.dispatch('orderEdit/setDraft', { cart: this.cartItem, total: this.total })
      }
      this.$store.dispatch('cart/setTotal', this.total)
      this.$store.dispatch(
        'cart/setTocart',
        this.cartItem.length > 0 ? this.cartItem : null
      )
    },
    indexCart() {
      this.idxCart = this.cartItem.reduce(
        (total, item) => total + Number(item.qty || 0),
        0
      )
      if (!this.isOrderEditActive) this.$store.dispatch('cart/setIndex', this.idxCart)
    },
    showAlert(text, type) {
      this.alert = true
      this.alertText = text
      this.alertType = type
      window.scrollTo(0, 0)
      setTimeout(() => {
        this.alert = null
      }, 5000)
    },
    showKitchenClosedSnackbar() {
      this.kitchenClosedSnackbar = true
    },
    showCartAddFeedback() {
      this.cartAddSnackbarText = 'Produit ajouté au panier'
      this.cartAddSnackbar = true
      if (this.isClientMenuView) {
        this.clientCartPulse = false
        if (this.clientCartPulseTimer) clearTimeout(this.clientCartPulseTimer)
        this.$nextTick(() => {
          this.clientCartPulse = true
          this.clientCartPulseTimer = setTimeout(() => {
            this.clientCartPulse = false
          }, 420)
        })
      }
    },
    confirmWeighing(grams) {
      const product = this.weighingProduct
      this.weighingProduct = null
      if (!product || !this.canWeigh || this.expressCartLocked || this.isKitchenClosed) return
      const current = this.dataProduct.find(item => item.id === product.id)
      if (!current || current.sale_unit !== 'kg' || this.roundPrice(current.price) !== this.roundPrice(product.price)) {
        return this.showAlert('Le produit a changé. Relancez la pesée.', 'error')
      }
      const line = weighedCartLine(current, grams)
      if (!line) return
      this.cartItem = mergeConfiguredCartLine(this.cartItem, line)
      this.totalPrice()
      this.indexCart()
      this.showCartAddFeedback(line)
    },
    addToCart(params) {
      if (this.expressCartLocked) return
      if (this.isKitchenClosed && !this.isOrderEditActive) {
        this.showKitchenClosedSnackbar()
        return
      }

      if (params.customization_available === false) {
        this.showAlert(this.customizationUnavailableReason(params), 'error')
        return
      }

      if (productTracksStock(params) && Number(params.stock) < 1) {
        this.showAlert('Produit non disponible', 'error')
        return
      }

      if (params.sale_unit === 'kg') {
        if (!this.canWeigh || (params.customization_steps || []).length || productTracksStock(params)) {
          return this.showAlert('Pesée indisponible pour ce produit ou ce mode de vente.', 'error')
        }
        this.weighingProduct = { ...params }
        return
      }

      if ((params.customization_steps || []).length > 0) {
        this.customizationCatalogRequest = null
        this.selectedItem =
          this.dataProduct.find((product) => product.id === params.id) || params
        this.selectedChoiceIds = []
        this.linkedChoiceConfigurations = []
        this.customizationStepId = null
        this.customizationDialog = true
        return
      }

      const price = this.roundPrice(params.price)
      this.cartItem = mergeConfiguredCartLine(this.cartItem, {
        ...params,
        selectedChoiceIds: [],
        selections: [],
        customizationList: [],
        price,
        subtotal: price,
        qty: 1,
      })
      this.totalPrice()
      this.indexCart()
      this.showCartAddFeedback(params)
    },
    minusBtn(params, index) {
      if (this.expressCartLocked) return
      const item = this.cartItem[index]
      if (!item) return

      if (item.qty <= 1) {
        this.cartItem = this.cartItem.filter((_, itemIndex) => {
          return itemIndex !== index
        })
      } else {
        const nextQty = Number(item.qty || 0) - 1
        this.cartItem = this.cartItem.map((cartLine, itemIndex) => {
          if (itemIndex !== index) return cartLine
          return {
            ...cartLine,
            qty: nextQty,
            subtotal: this.roundPrice(nextQty * this.parsePrice(cartLine.price)),
          }
        })
      }

      this.totalPrice()
      this.indexCart()
    },
    plusBtn(params, index) {
      if (this.expressCartLocked) return
      const item = this.cartItem[index]
      if (!item || item.weight_grams) return

      const nextQty = Number(item.qty || 0) + 1
      this.cartItem = this.cartItem.map((cartLine, itemIndex) => {
        if (itemIndex !== index) return cartLine
        return {
          ...cartLine,
          qty: nextQty,
          subtotal: this.roundPrice(nextQty * this.parsePrice(cartLine.price)),
        }
      })
      // this.cartItem.forEach((e) => {
      //   if (e.id === params.id) {
      //     e.qty += 1
      //     e.subtotal = e.qty * e.price
      //     if (e.qty > e.stock) {
      //       e.qty = e.stock
      //       e.subtotal = e.stock * e.price
      //     }
      //   }
      // })
      this.totalPrice()
      this.indexCart()
    },
    deleteBtn(params) {
      if (this.expressCartLocked) return
      this.cartItem = this.cartItem.filter((item) => item.id !== params.id)
      this.totalPrice()
      this.indexCart()
    },
    openCart() {
      if (this.embeddedOrderEdit && this.isOrderEditActive) {
        this.$emit('show-cart')
        return
      }
      this.$router.push('/cart')
    },
    async btnOrder() {
      if (this.isOrderEditActive) {
        this.allowRouteLeave = true
        return this.openCart()
      }
      if (this.isKitchenClosed) {
        this.showKitchenClosedSnackbar()
        return
      }

      if (this.expressPrepaymentAttempt) {
        this.openExpressPrepayments()
        return
      }
      if (this.hasUnsafeCheckoutAttempt) {
        this.restorePersistedCheckoutCart()
        this.openCart()
        return
      }

      if (this.expressIsDelivery) {
        if (this.validateExpressDelivery()) this.openExpressPaymentDialog()
        else this.openExpressDeliveryDialog()
        return
      }

      if (
        ['prewrite_rejected', 'reprice_required'].includes(
          this.clientOrderStatus
        )
      ) {
        await this.$store.dispatch('cart/abandonCheckout', { safe: true })
      }

      this.$store.dispatch('cart/setTocart', this.cartItem)
      this.allowRouteLeave = true
      this.openCart()
    },
    clearMenuCart() {
      this.resetExpressDelivery()
      this.requestedReadyTime = ''
      this.cartItem = []
      this.total = 0
      this.idxCart = 0
      this.$store.dispatch('cart/setTotal', 0)
      this.$store.dispatch('cart/setIndex', 0)
      this.$store.dispatch('cart/setTocart', null)
    },
    setExpressLoyaltyReward(reward) {
      this.expressLoyaltyReward = this.expressLoyaltyQuoteContext ? reward : null
    },
    recoverExpressLoyalty(result) {
      if (this.hasUnsafeCheckoutAttempt || !result?.error?.code?.startsWith('LOYALTY_')) return false
      this.expressLoyaltyGiftRewardId = null
      this.expressLoyaltyReward = null
      this.refreshStaffLoyaltyMember()
      this.showAlert('La récompense a changé ou n’est plus disponible. Vérifiez la carte et choisissez à nouveau.', 'warning')
      return true
    },
    isExpressPrepaymentCurrent(scope, epoch) {
      return Boolean(scope && scope === this.expressPrepaymentIdentity && epoch === this.expressPrepaymentEpoch &&
        !this._isDestroyed && !this._isBeingDestroyed)
    },
    async loadExpressPrepayments() {
      const scope = this.expressPrepaymentIdentity
      if (!scope || this.isOrderEditActive) return
      const epoch = this.expressPrepaymentEpoch
      const request = ++this.expressPrepaymentsRequest
      const current = () => this.isExpressPrepaymentCurrent(scope, epoch) && request === this.expressPrepaymentsRequest
      this.expressPrepaymentsLoading = true
      this.expressPrepaymentsError = ''
      try {
        const response = await this.$axios.get('/baseurl/api/v1/cash-register/split-prepayments', {
          headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
          skipGlobalErrorNotification: true,
        })
        const orders = response.data.data
        if (!Array.isArray(orders)) throw new TypeError('Encaissements indisponibles.')
        if (current()) this.expressPrepayments = orders
      } catch (_) {
        if (current()) this.expressPrepaymentsError = 'Impossible de récupérer les encaissements à reprendre.'
      } finally {
        if (current()) this.expressPrepaymentsLoading = false
      }
    },
    openExpressPrepayments() {
      if (!this.showExpressPrepayments) return
      this.expressPrepaymentsDialog = true
      this.loadExpressPrepayments()
    },
    startExpressSplitPayment() {
      if (!this.canStartExpressSplit || this.expressSubmitDisabled) return
      return this.prepareExpressPrepayment(splitPrepayment)
    },
    retryExpressPrepayment() {
      if (!this.expressPrepaymentAttempt || this.expressPaymentLoading !== null) return
      return this.prepareExpressPrepayment(this.expressPrepaymentAttempt.payment_mode, { retry: true })
    },
    async prepareExpressPrepayment(payment, { retry = false, wantsReceipt = null } = {}) {
      const scope = this.expressPrepaymentIdentity
      if (!scope) return
      const epoch = this.expressPrepaymentEpoch
      const hasLoyaltyReward = Boolean(this.expressLoyaltyReward || this.expressLoyaltyGiftRewardId)
      this.expressPaymentLoading = payment
      const result = await (retry
        ? this.$store.dispatch('cart/retryCheckout')
        : this.$store.dispatch('cart/checkoutOrder', {
          customer: String(this.expressCustomer || '').trim() || 'Client comptoir',
          servicePointId: this.expressSelectedTable,
          total: this.roundPrice(this.expressCheckoutTotal),
          discountType: this.expressDiscountType,
          discountValue: this.expressDiscountValue,
          payment,
          remark: this.buildExpressRemark(),
          phone: String(this.expressPhone || '').trim(),
          isTakeaway: this.expressIsTakeaway,
          requestedReadyTime: this.requestedReadyTime,
          dataCart: this.cartItem,
          ...this.expressLoyaltyCheckoutPayload,
        }))
      if (!this.isExpressPrepaymentCurrent(scope, epoch)) return
      this.expressPaymentLoading = null
      this.expressReceiptPrinting = false
      if (!result?.ok || (!result.data?.orderId && !result.data?.checkoutClosed)) {
        if (this.expressPrepaymentAttempt) {
          this.expressPaymentDialog = false
          this.openExpressPrepayments()
        }
        if (hasLoyaltyReward && this.recoverExpressLoyalty(result)) return
        this.showAlert(result?.error?.message || 'Impossible de préparer la commande à encaisser.', 'error')
        if (result?.error?.root_product_step_id) await this.recoverExpressCustomization(result.error)
        return
      }
      this.clearMenuCart()
      this.expressCustomer = ''
      this.expressPhone = ''
      this.expressRemark = ''
      this.clearExpressDiscount({ reopenPaymentDialog: false })
      this.expressIsTakeaway = false
      this.expressPaymentDialog = false
      if (result.data.checkoutClosed) {
        this.expressPrepaymentsDialog = false
        this.loadExpressPrepayments()
        this.showAlert(result.data.message || 'Cette commande est déjà encaissée et clôturée.', 'info')
        return
      }
      return this.resumeExpressPrepayment({
        id: result.data.orderId,
        orderNumber: result.data.orderNumber,
        kind: payment === terminalPrepayment ? 'terminal' : 'split',
      }, wantsReceipt)
    },
    resumeExpressPrepayment(order, wantsReceipt = null) {
      if (!this.expressPrepaymentIdentity || this.isOrderEditActive || this.expressPaymentLoading !== null ||
        this.expressPrepaymentAttempt) return
      this.expressPrepaymentsDialog = false
      if (order.kind === 'terminal') {
        const location = this.terminalCheckoutLocation(order.id, wantsReceipt)
        return this.$router.push({
          ...location, query: { ...location.query, expressPrepayment: '1' },
        })
      }
      this.expressSplitOrder = { id: order.id, ordernumber: order.orderNumber }
    },
    closeExpressSplit() {
      this.expressSplitOrder = null
      this.loadExpressPrepayments()
    },
    expressSplitPaid(snapshot) {
      if (snapshot.paid !== true || !this.expressSplitOrder || String(snapshot.orderId) !== String(this.expressSplitOrder.id)) return
      this.closeExpressSplit()
      this.expressSplitReceipt = snapshot
      this.expressReceiptDialog = true
      this.$store.dispatch('notifications/success', 'Commande encaissée et envoyée en cuisine.')
    },
    submitExpressPayment(paymentMethod) {
      if (this.isOrderEditActive) return
      if (this.expressSubmitDisabled) return
      if ((paymentMethod === 'loyalty_zero_total') !== this.expressLoyaltyIsFree) return
      if (!this.expressIsDelivery && (!this.expressPrepaymentIdentity || this.expressPayableTotal < 0.5) &&
        this.isCheckoutTerminalMethod(paymentMethod)) return
      this.pendingExpressPaymentMethod = paymentMethod
      this.pendingExpressLoyaltyReward = this.expressLoyaltyReward
      this.expressPaymentDialog = false
      this.expressReceiptDialog = true
    },
    async submitExpressPayLater() {
      if (this.isOrderEditActive) return
      if (this.expressIsDelivery && !this.validateExpressDelivery()) return
      if (this.expressSubmitDisabled || this.expressLoyaltyIsFree) return
      const hasLoyaltyReward = Boolean(this.expressLoyaltyReward || this.expressLoyaltyGiftRewardId)
      const paymentMethod = 'Paiement au comptoir'
      const deliveryPayload = this.buildExpressDeliveryPayload()
      const checkoutContext = this.beginExpressCheckout()
      this.expressPaymentDialog = false
      this.expressPaymentLoading = paymentMethod
      const result = await this.$store.dispatch('cart/checkoutOrder', {
        customer: String(this.expressCustomer || '').trim() || 'Client comptoir',
        servicePointId: this.expressSelectedTable,
        total: this.roundPrice(this.expressCheckoutTotal),
        discountType: this.expressDiscountType,
        discountValue: this.expressDiscountValue,
        payment: this.expressIsDelivery ? 'Paiement a la livraison' : 'Paiement au comptoir',
        remark: this.buildExpressRemark(),
        phone: String(this.expressPhone || '').trim(),
        isTakeaway: this.expressIsTakeaway,
        requestedReadyTime: this.requestedReadyTime,
        dataCart: this.cartItem,
        stripe: false,
        ...deliveryPayload,
        ...this.expressLoyaltyCheckoutPayload,
      })
      if (!this.isExpressCheckoutCurrent(checkoutContext)) return
      this.expressPaymentLoading = null
      if (!result || !result.ok) {
        if (hasLoyaltyReward && this.recoverExpressLoyalty(result)) return
        await this.recoverExpressDelivery(result)
        if (!this.isExpressCheckoutCurrent(checkoutContext)) return
        const message =
          result && result.error && result.error.message
            ? result.error.message
            : 'Impossible d’envoyer la commande.'
        this.showAlert(message, 'error')
        if (result?.error?.root_product_step_id) await this.recoverExpressCustomization(result.error)
        return
      }
      this.clearMenuCart()
      this.expressCustomer = ''
      this.expressPhone = ''
      this.expressRemark = ''
      this.clearExpressDiscount({ reopenPaymentDialog: false })
      this.expressIsTakeaway = false
      this.$store.dispatch(
        'notifications/success',
        'Commande envoyée, paiement à encaisser plus tard.'
      )
    },
    buildExpressRemark() {
      const remarks = []
      const orderNote = String(this.expressRemark || '').trim()
      if (orderNote) remarks.push(orderNote)
      return remarks.join('\n')
    },
    recoverExpressCustomization(error) {
      const target = findCartTargetForCheckoutError(this.cartItem, error)
      if (target) return this.editCartLine(target.lineIndex, target.productStepId, true)
      return this.$store.dispatch('products/getProducts', { preserveOnError: true })
    },
    async printExpressReceipt(result, paymentMethod, checkoutContext = null, splitReceipt = null) {
      const orderId = result && result.data && result.data.orderId
      if (!orderId) {
        throw new Error('La commande est introuvable pour l’impression.')
      }

      const [orderLoaded, detailsLoaded] = await Promise.all([
        this.$store.dispatch('orders/getAllOrder'),
        this.$store.dispatch('orders/getDetailOrder', orderId),
      ])
      if (!this.isExpressCheckoutActorCurrent(checkoutContext)) return
      if (splitReceipt && !this.isExpressPrepaymentCurrent(splitReceipt.scope, splitReceipt.epoch)) return
      if (!orderLoaded || !detailsLoaded) {
        throw new Error('Impossible de récupérer les données du ticket.')
      }

      const orders = this.$store.get('orders/dataOrders') || []
      const order = orders.find((item) => String(item.id) === String(orderId))
      if (!order) {
        throw new Error('La commande créée est introuvable.')
      }

      const payload = buildCashierReceiptPayload({
        order,
        details: this.$store.get('orders/detailOrder') || [],
        shopInfo: this.shopInfo,
        fallbackPaymentMethod: paymentMethod === 'loyalty_zero_total' ? 'Récompense fidélité' : paymentMethod,
        fallbackCustomer:
          String(this.expressCustomer || '').trim() || 'Client comptoir',
        fallbackTable: this.selectedExpressTableName,
        fallbackRemark: this.expressRemark,
        paymentParts: splitReceipt?.parts,
      })

      return sendReceiptBundle({
        receiptPayload: payload,
        smartPrint: this.shopInfo.smart_print_app,
        printerIp: this.$store.get('shop/cashPrintDestination') || this.shopInfo.shop_printer_ip,
        dispatch: this.$store.dispatch,
      })
    },
    closeExpressReceiptChoice() {
      if (this.expressReceiptPrinting) return
      const reopenPaymentPicker = this.expressManualPaymentConfirmation
      this.expressReceiptDialog = false
      this.expressSplitReceipt = null
      this.pendingExpressPaymentMethod = null
      this.pendingExpressLoyaltyReward = null
      if (reopenPaymentPicker) this.openExpressPaymentDialog()
    },
    async confirmExpressReceipt(wantsReceipt) {
      if (this.isOrderEditActive) return
      if (this.expressReceiptPrinting) return
      if (this.expressSplitReceipt) {
        const snapshot = this.expressSplitReceipt
        const scope = this.expressPrepaymentIdentity
        const epoch = this.expressPrepaymentEpoch
        if (wantsReceipt) {
          this.expressReceiptPrinting = true
          try {
            await this.printExpressReceipt({ data: { orderId: snapshot.orderId } }, 'Paiement fractionné', null, {
              scope, epoch, parts: snapshot.parts,
            })
          } catch (error) {
            if (this.isExpressPrepaymentCurrent(scope, epoch)) this.showAlert(error.message, 'error')
          } finally {
            this.expressReceiptPrinting = false
          }
        }
        this.expressSplitReceipt = null
        this.expressReceiptDialog = false
        return
      }
      const paymentMethod = this.pendingExpressPaymentMethod
      const pendingReward = this.pendingExpressLoyaltyReward
      if (wantsReceipt) {
        this.expressReceiptPrinting = true
      }
      this.expressReceiptDialog = false
      this.pendingExpressPaymentMethod = null
      this.pendingExpressLoyaltyReward = null
      if (this.expressIsDelivery && !this.validateExpressDelivery()) {
        this.expressReceiptPrinting = false
        return
      }
      if (!paymentMethod || this.expressSubmitDisabled) {
        this.expressReceiptPrinting = false
        return
      }
      const loyaltyReward = this.expressLoyaltyReward
      const loyaltyOnly = paymentMethod === 'loyalty_zero_total'
      if ((pendingReward || null) !== (loyaltyReward || null) || (loyaltyOnly && !this.expressLoyaltyIsFree)) {
        this.expressReceiptPrinting = false
        this.showAlert('Le total a changé. Vérifiez la commande avant de l’encaisser.', 'warning')
        return
      }
      const terminal = this.isCheckoutTerminalMethod(paymentMethod)
      if (terminal && !this.expressIsDelivery) {
        if (!this.expressPrepaymentIdentity || this.expressPayableTotal < 0.5) {
          this.expressReceiptPrinting = false
          return
        }
        return this.prepareExpressPrepayment(terminalPrepayment, { wantsReceipt })
      }
      const deliveryPayload = this.buildExpressDeliveryPayload()
      const checkoutContext = this.beginExpressCheckout()
      this.expressPaymentLoading = paymentMethod
      const result = await this.$store.dispatch(terminal || loyaltyOnly ? 'cart/checkoutOrder' : 'cart/checkoutCounterPayBefore', {
        customer: String(this.expressCustomer || '').trim() || 'Client comptoir',
        servicePointId: this.expressSelectedTable,
        total: this.roundPrice(this.expressCheckoutTotal),
        discountType: this.expressDiscountType,
        discountValue: this.expressDiscountValue,
        payment: terminal ? 'Paiement a la livraison' : paymentMethod,
        remark: this.buildExpressRemark(),
        phone: String(this.expressPhone || '').trim(),
        isTakeaway: this.expressIsTakeaway,
        requestedReadyTime: this.requestedReadyTime,
        dataCart: this.cartItem,
        ...deliveryPayload,
        ...this.expressLoyaltyCheckoutPayload,
      })
      if (!this.isExpressCheckoutCurrent(checkoutContext)) return
      if (result && result.ok && wantsReceipt && !terminal) {
        this.printExpressReceipt(result, paymentMethod, checkoutContext).catch(() => {})
      }
      this.expressPaymentLoading = null
      this.expressReceiptPrinting = false
      if (!result || !result.ok) {
        if ((loyaltyReward || this.expressLoyaltyGiftRewardId) && this.recoverExpressLoyalty(result)) return
        await this.recoverExpressDelivery(result)
        if (!this.isExpressCheckoutCurrent(checkoutContext)) return
        const message =
          result && result.error && result.error.message
            ? result.error.message
            : 'Impossible d’envoyer la commande.'
        this.showAlert(message, 'error')
        if (result?.error?.root_product_step_id) await this.recoverExpressCustomization(result.error)
        return
      }
      this.clearMenuCart()
      this.expressCustomer = ''
      this.expressPhone = ''
      this.expressRemark = ''
      this.clearExpressDiscount({ reopenPaymentDialog: false })
      this.expressIsTakeaway = false
      if (terminal) {
        await this.$router.push(this.terminalCheckoutLocation(result.data.orderId, wantsReceipt))
        return
      }
      this.$store.dispatch(
        'notifications/success',
        loyaltyOnly ? 'Commande offerte et envoyée en attente.' : 'Commande encaissée et envoyée en attente.'
      )
    },
    async btnCancel() {
      if (this.isOrderEditActive) {
        if (this.embeddedOrderEdit) {
          this.$emit('request-close')
          return
        }
        if (!window.confirm('Annuler les modifications de cette commande ?')) {
          return
        }
        const orderId = this.$store.get('orderEdit/orderId')
        await this.$store.dispatch('orderEdit/cancel')
        this.allowRouteLeave = true
        this.$router.push(`/orders/detail/${orderId}`)
        return
      }
      if (this.expressCartLocked) return
      this.clearMenuCart()
    },
    pageProduct() {
      this.$store.dispatch('products/getProducts')
    },
  },
}
</script>
<style scoped>
.box {
  border: 1px solid #eeeeee;
}

.menu-page-container {
  background: var(--se-color-bg);
}

.line-clamp-2 {
  display: -webkit-box;
  height: 2.7em;
  line-height: 1.35;
  margin-top: 6px;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.product-clickable {
  cursor: pointer;
}

.menu-panel-actions {
  align-items: center;
  display: flex;
  gap: 8px;
  justify-content: flex-end;
  margin-left: auto;
  min-width: 0;
}

.menu-panel-cart-button {
  background: var(--se-color-surface) !important;
  border-color: var(--se-color-border) !important;
  color: var(--se-color-text) !important;
  height: 40px !important;
  min-width: 40px !important;
  width: 40px !important;
}

.menu-panel-cart-button:hover,
.menu-panel-cart-button:focus-visible {
  background: var(--se-color-surface-muted) !important;
  border-color: var(--se-color-primary) !important;
  color: var(--se-color-primary) !important;
}

.product-grid {
  --product-card-min-width: 200px;
  display: grid;
  gap: 12px;
  grid-template-columns: repeat(
    auto-fill,
    minmax(var(--product-card-min-width), 1fr)
  );
}

.product-grid--large {
  --product-card-min-width: 150px;
  gap: 12px;
}

.menu-page-container--client {
  background: transparent;
  max-width: none;
  padding-top: 0 !important;
}

.menu-page-container--client .menu-panel-card {
  overflow: visible;
}

.client-cart-summary {
  align-items: center;
  background: var(--se-color-surface);
  border-bottom: 1px solid var(--se-color-border-soft);
  color: var(--se-color-text);
  display: flex;
  justify-content: space-between;
  margin: -8px -8px 12px;
  min-height: 58px;
  padding: 12px 16px;
}

.client-cart-table {
  align-items: center;
  background: var(--se-color-primary-soft);
  border: 1px solid #d7e8fb;
  border-radius: 8px;
  color: #123a63;
  display: flex;
  gap: 8px;
  font-size: 0.98rem;
  font-weight: 900;
  line-height: 1.2;
  margin: -2px 0 10px;
  min-height: 46px;
  padding: 10px 12px;
}

.client-cart-table span {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.client-cart-summary div {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.client-cart-summary strong {
  font-size: 1.12rem;
  line-height: 1.2;
}

.client-cart-summary span {
  color: rgba(18, 24, 38, 0.62);
  font-size: 0.86rem;
  font-weight: 700;
  line-height: 1.2;
}

.client-category-nav {
  align-items: center;
  background: var(--se-color-surface);
  border-bottom: 0;
  display: flex;
  flex: 0 0 auto;
  gap: 12px;
  margin: 0 auto;
  max-width: 1180px;
  padding: 12px 6vw;
  position: sticky;
  top: 0;
  z-index: 3;
  width: 100%;
}

.client-category-arrow {
  background: var(--se-color-surface-muted) !important;
  border-color: var(--se-color-border) !important;
  border-radius: 999px !important;
  color: var(--se-color-primary) !important;
  flex: 0 0 44px;
  height: 44px !important;
  width: 44px !important;
}

.client-category-arrow:hover,
.client-category-arrow:focus-visible {
  background: var(--se-color-primary-soft) !important;
  border-color: #b7d7fb !important;
}

.client-category-view {
  height: auto;
  min-height: 0;
}

.client-category-view .mobile-category-bar {
  flex: 1 1 auto;
  min-width: 0;
}

.client-category-view .mobile-category-products {
  overflow-y: visible;
  padding: 28px 0;
}

.client-category-view .mobile-category-title {
  color: #123a63;
  font-size: 1.55rem;
  font-weight: 900;
  margin-bottom: 18px;
}

.client-category-view .mobile-category-section {
  margin-left: auto;
  margin-right: auto;
  max-width: 980px;
  padding: 0 8px;
}

@media (min-width: 600px) {
  .menu-page-container--client .menu-cart-column {
    align-self: flex-start;
  }

  .menu-page-container--client .menu-cart-column .menu-panel-card {
    display: flex;
    flex-direction: column;
    max-height: calc(100vh - 108px);
    position: fixed;
    right: 24px;
    top: 92px;
    width: min(calc(33.333vw - 32px), 420px);
    z-index: 4;
  }

  .menu-page-container--client .menu-cart-column .express-cart-items-scroll {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
  }
}

.client-product-quantity {
  align-items: center;
  background: var(--se-color-primary);
  border: 2px solid var(--se-color-surface);
  border-radius: 999px;
  color: var(--se-color-surface);
  display: inline-flex;
  font-size: 0.86rem;
  font-weight: 900;
  height: 32px;
  justify-content: center;
  min-width: 32px;
  padding: 0 9px;
  position: absolute;
  right: 14px;
  top: 14px;
  z-index: 2;
}

.client-mobile-checkout {
  bottom: 16px;
  left: 0;
  padding: 0 14px;
  position: fixed;
  right: 0;
  z-index: 8;
}

.client-mobile-checkout-button {
  background: var(--se-color-primary) !important;
  border-radius: 8px !important;
  box-shadow: 0 8px 14px rgba(18, 24, 38, 0.18) !important;
  color: var(--se-color-surface) !important;
  min-height: 64px !important;
  padding: 0 16px !important;
  transition: transform 180ms ease, box-shadow 180ms ease;
}

.client-mobile-checkout-button--pulse {
  animation: client-cart-pop 420ms ease-out;
}

.client-mobile-checkout-button ::v-deep .v-btn__content {
  align-items: center;
  display: grid;
  gap: 10px;
  grid-template-columns: auto minmax(0, 1fr) auto;
  width: 100%;
}

.client-mobile-checkout-count {
  align-items: center;
  background: var(--se-color-surface);
  border-radius: 8px;
  color: var(--se-color-primary);
  display: inline-flex;
  font-size: 1.15rem;
  font-weight: 900;
  gap: 6px;
  justify-content: center;
  min-height: 42px;
  min-width: 58px;
  padding: 0 10px;
}

.client-mobile-checkout-label {
  font-size: 1.02rem;
  font-weight: 900;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.client-mobile-checkout-button strong {
  font-size: 1rem;
  font-weight: 900;
  white-space: nowrap;
}

@keyframes client-cart-pop {
  0% {
    transform: translateY(0) scale(1);
  }
  45% {
    transform: translateY(-4px) scale(1.025);
  }
  100% {
    transform: translateY(0) scale(1);
  }
}

@media (prefers-reduced-motion: reduce) {
  .client-mobile-checkout-button--pulse {
    animation: none;
  }

  .product-card--client,
  .product-card--client .product-card-image,
  .client-mobile-checkout-button {
    transition: none !important;
  }

  .product-card--client.product-clickable:hover,
  .product-card--client.product-clickable:focus-visible,
  .product-card--client.product-clickable:hover .product-card-image {
    transform: none;
  }
}

.menu-page-container--express {
  padding-top: 0 !important;
  padding-bottom: 0 !important;
}

.menu-content-row--express {
  margin-top: 0 !important;
}

.express-workspace {
  display: flex;
  flex-direction: column;
  height: calc(100vh - 126px);
  min-height: 520px;
  overflow: hidden;
  padding: 12px;
}

.express-filter-row {
  align-items: center;
  display: flex;
  flex: 0 0 auto;
  flex-wrap: wrap;
  gap: 8px;
  overflow: visible;
  white-space: normal;
  -ms-overflow-style: none;
  scrollbar-width: none;
}

.express-filter-row::-webkit-scrollbar {
  display: none;
}

.express-command-bar {
  align-items: flex-start;
  background: var(--se-color-surface-muted);
  border: 1px solid var(--se-color-border-soft);
  border-radius: 8px;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  flex: 0 0 auto;
  gap: 12px;
  margin-bottom: 12px;
  padding: 8px;
}

.express-command-actions {
  align-items: center;
  display: flex;
  gap: 12px;
  justify-content: flex-end;
  min-width: 0;
  padding-top: 2px;
}

.express-filter-row {
  flex: 1 1 auto;
  min-width: 0;
  padding: 0;
}

.express-filter-button {
  background: var(--se-color-surface) !important;
  border: 1px solid var(--se-color-border) !important;
  border-radius: 8px !important;
  color: var(--se-color-text) !important;
  cursor: pointer;
  flex: 0 0 auto;
  font-size: 0.98rem !important;
  font-weight: 700 !important;
  height: 48px !important;
  justify-content: center;
  letter-spacing: 0 !important;
  padding: 0 16px !important;
  transition: background-color 140ms ease, border-color 140ms ease,
    color 140ms ease, transform 120ms ease;
}

.express-all-chip {
  min-width: 76px !important;
}

.express-all-icon {
  font-size: 26px !important;
}

.express-filter-button:hover,
.express-filter-button:focus-visible {
  background: var(--se-color-surface-muted) !important;
  border-color: #b9c8dc !important;
}

.express-filter-button:active {
  transform: scale(0.98);
}

.express-filter-button--active,
.express-all-chip--active {
  background: var(--se-color-primary) !important;
  border-color: var(--se-color-primary) !important;
  color: var(--se-color-surface) !important;
}

.express-command-button {
  background: var(--se-color-surface) !important;
  border-color: var(--se-color-border) !important;
  border-radius: 6px !important;
  color: var(--se-color-text) !important;
  height: 48px !important;
  min-width: 48px !important;
  width: 48px !important;
}

.express-command-button .express-command-icon {
  font-size: 32px;
}

.express-command-icon--orders {
  color: var(--se-color-primary) !important;
}

.express-command-icon--cash {
  color: var(--se-color-success) !important;
}

.express-command-button:hover,
.express-command-button:focus-visible {
  background: var(--se-color-primary-soft) !important;
  border-color: var(--se-color-primary) !important;
}

.express-products-scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding-right: 4px;
}

.express-category-btn {
  min-height: 48px !important;
  min-width: 112px !important;
}

.express-category-btn:hover,
.express-category-btn:focus-visible {
  background: var(--se-color-surface-muted) !important;
  border-color: #b9c8dc !important;
}

.express-category-btn.express-filter-button--active:hover,
.express-category-btn.express-filter-button--active:focus-visible {
  background: var(--se-color-primary) !important;
  border-color: var(--se-color-primary) !important;
  color: var(--se-color-surface) !important;
}

.express-category-btn:active {
  transform: scale(0.98);
}

.express-category-btn.primary {
  background: var(--se-color-primary) !important;
  border-color: var(--se-color-primary) !important;
  box-shadow: 0 2px 6px rgba(25, 118, 210, 0.18) !important;
  color: var(--se-color-surface) !important;
}

.express-category-btn.primary:hover,
.express-category-btn.primary:focus-visible {
  background: var(--se-color-primary-hover) !important;
  border-color: var(--se-color-primary-hover) !important;
}

.express-filter-button ::v-deep .v-btn__content,
.express-category-btn ::v-deep .v-btn__content {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.product-grid-col {
  display: flex;
  min-width: 0;
}

.product-card {
  background: var(--se-color-surface) !important;
  border-color: #e1e7ef !important;
  border-radius: 8px !important;
  box-shadow: none !important;
  height: 100%;
  min-height: 320px;
  overflow: hidden;
  transition: border-color 140ms ease, background-color 140ms ease,
    transform 120ms ease;
  width: 100%;
}

.product-card--client {
  position: relative;
  transform: translateZ(0);
}

.product-card--client.product-clickable:hover,
.product-card--client.product-clickable:focus-visible {
  background: var(--se-color-surface) !important;
  box-shadow: 0 6px 8px rgba(18, 24, 38, 0.08) !important;
  transform: translateY(-2px);
}

.product-card--client.product-card--in-cart {
  border-color: var(--se-color-primary) !important;
}

.product-card--client .product-card-image {
  transition: transform 180ms ease, filter 180ms ease;
}

.product-card--client.product-clickable:hover .product-card-image {
  filter: saturate(1.04) contrast(1.02);
  transform: scale(1.015);
}

.menu-panel-card,
.cart-item-card,
.product-clickable:hover,
.product-clickable:focus {
  box-shadow: none !important;
}

.product-clickable:hover,
.product-clickable:focus-visible {
  border-color: var(--se-color-primary) !important;
  background: var(--se-color-surface) !important;
}

.product-clickable:active {
  transform: scale(0.985);
}

.product-card--compact {
  min-height: 208px;
}

.product-card--compact:active {
  transform: scale(0.98);
}

.product-card--compact .product-card-title {
  min-height: 46px;
}

.product-card--compact .product-card-title-text {
  font-size: 0.98rem;
  line-height: 1.2;
}

.product-card--compact .product-card-content {
  min-height: 42px;
}

.product-card--compact ::v-deep .v-card__title {
  padding-left: 10px !important;
  padding-right: 10px !important;
}

.product-card--compact ::v-deep .v-card__text {
  padding-left: 10px !important;
  padding-right: 10px !important;
}

.product-card--compact ::v-deep .v-card__actions {
  padding: 0 8px 8px !important;
}

.product-card--compact ::v-deep .v-btn {
  height: 26px !important;
  font-size: 0.72rem !important;
}

.product-card--compact ::v-deep .v-btn .v-icon {
  font-size: 15px !important;
}

.product-card-image {
  background: var(--se-color-surface-muted);
  border-radius: 6px !important;
  flex: 0 0 auto;
  margin: 6px 6px 0;
  overflow: hidden;
  width: calc(100% - 12px);
}

.product-card-image ::v-deep .v-image__image {
  background-size: cover;
  background-position: center;
}

/* Réserve 2 lignes sur le conteneur ; v-card-title centre déjà son contenu
   verticalement (align-items: center), donc un titre court est centré dans
   l'espace au lieu de laisser un trou avant la description. */
.product-card-title {
  align-items: center;
  min-height: 56px;
}

.product-card-title-text {
  color: var(--se-color-text);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  font-size: 1.05rem;
  line-height: 1.25;
  min-width: 0;
  width: 100%;
  word-break: break-word;
}

.product-card-content {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-height: 72px;
  padding-top: 2px !important;
}

.product-card-actions {
  flex: 0 0 auto;
  margin-top: 0;
}

.product-card-price {
  align-items: center;
  border-top: 1px solid var(--se-color-border-soft);
  color: var(--se-color-text);
  display: inline-flex;
  font-size: 1.12rem;
  font-weight: 800;
  justify-content: flex-start;
  line-height: 1.2;
  margin-top: auto;
  margin-bottom: 0px;
  min-height: 1.35em;
  padding: 9px 0 0;
  width: 100%;
}

.product-card--compact .product-card-price {
  font-size: 1.08rem;
  min-height: 34px;
  padding: 8px 0 0;
}

.cart-item-row {
  min-width: 0;
}

.cart-item-info {
  flex: 1 1 auto;
  min-width: 0;
}

.cart-item-info--editable {
  cursor: pointer;
  border-radius: 6px;
}

.cart-item-info--editable:focus-visible {
  outline: 2px solid var(--v-primary-base);
  outline-offset: 2px;
}

.cart-item-avatar {
  flex: 0 0 64px;
}

.cart-item-text {
  min-width: 0;
}

.cart-item-name {
  color: var(--se-color-text);
  font-size: 1rem !important;
  line-height: 1.2;
  max-width: 100%;
}

.cart-item-price {
  color: rgba(18, 24, 38, 0.78);
  font-size: 0.92rem;
  line-height: 1.2;
  margin-top: 2px;
}

.cart-item-customizations {
  background: var(--se-color-surface-muted);
  border-top: 1px solid var(--se-color-border-soft);
  display: grid;
  gap: 6px;
  margin-top: 10px;
  padding: 10px 12px 12px;
}

.cart-item-customization-row {
  align-items: baseline;
  display: grid;
  gap: 8px;
  grid-template-columns: minmax(88px, 0.42fr) minmax(0, 1fr);
  min-width: 0;
}

.cart-item-customization-step {
  color: rgba(18, 24, 38, 0.58);
  font-size: 0.78rem;
  font-weight: 800;
  line-height: 1.2;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cart-item-customization-choice {
  color: var(--se-color-text);
  font-size: 0.86rem;
  font-weight: 700;
  line-height: 1.25;
  min-width: 0;
  overflow-wrap: anywhere;
}

.cart-item-actions {
  flex: 0 0 auto;
  gap: 4px;
  white-space: nowrap;
}

.cart-action-btn {
  height: 34px !important;
  width: 34px !important;
}

.cart-qty-btn {
  box-shadow: none !important;
  font-size: 1.12rem !important;
  height: 36px !important;
  min-width: 36px !important;
  width: 36px !important;
}

.express-empty-cart {
  align-items: center;
  display: flex;
  justify-content: center;
  min-height: 360px;
  padding: 28px 12px;
}

.express-cart-card {
  display: flex;
  flex-direction: column;
  height: calc(100vh - 126px) !important;
  min-height: 520px;
  overflow: hidden;
}

.express-cart-summary {
  align-items: center;
  background: var(--se-color-surface-muted);
  border: 1px solid var(--se-color-border-soft);
  border-radius: 8px;
  display: flex;
  flex: 0 0 auto;
  justify-content: space-between;
  margin-bottom: 12px;
  min-height: 56px;
  padding: 8px 12px;
}

.express-cart-summary-meta {
  color: var(--se-color-text);
  font-size: 0.98rem;
  font-weight: 700;
  line-height: 1.2;
  white-space: nowrap;
}

.express-cart-items-scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding-bottom: 14px;
  padding-right: 2px;
}

.cart-order-actions {
  display: flex;
  gap: 8px;
  padding: 12px 8px 8px;
}

.cart-order-btn {
  min-width: 0 !important;
}

.cart-order-btn--submit {
  flex: 1.35 1 0;
}

.cart-order-btn--cancel {
  flex: 1 1 0;
}

.cart-order-btn ::v-deep .v-btn__content {
  align-items: center;
  display: flex;
  gap: 8px;
  min-width: 0;
  white-space: nowrap;
  width: 100%;
}

.cart-order-btn__label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.cart-order-btn__total {
  font-size: 1.02rem;
  font-weight: 900;
  margin-left: auto;
  white-space: nowrap;
}

.express-checkout {
  background: var(--se-color-surface-muted);
  border: 1px solid var(--se-color-border-soft);
  border-radius: 8px;
  display: grid;
  flex: 0 0 auto;
  gap: 12px;
  margin-top: 12px;
  padding: 12px;
}

.express-table-button {
  flex: 1 1 0;
  background: var(--se-color-surface) !important;
  border: 1px solid var(--se-color-border) !important;
  min-height: 64px !important;
  min-width: 0 !important;
}

.express-service-button {
  flex: 1 1 0;
  background: var(--se-color-surface) !important;
  border: 1px solid var(--se-color-border) !important;
  min-height: 64px !important;
  min-width: 0 !important;
}

.express-table-service-row {
  display: flex;
  gap: 12px;
}

.express-customer-fields {
  display: grid;
  gap: 12px;
  grid-template-columns: 1fr;
}

.express-checkout ::v-deep .v-input__slot {
  background: var(--se-color-surface) !important;
  min-height: 44px !important;
}

.express-note-row {
  display: flex;
  align-items: flex-start;
  gap: var(--se-space-2);
}

.express-note-field {
  flex: 1;
  min-width: 0;
}

.express-note-field ::v-deep textarea {
  line-height: var(--se-line-body);
  min-height: calc(var(--se-touch-target) - var(--se-space-3));
}

@supports (field-sizing: content) {
  .express-note-field ::v-deep textarea {
    field-sizing: content;
    height: auto !important;
  }
}

.express-choice-row,
.express-payment-grid {
  display: grid;
  gap: 12px;
}

.express-choice-row {
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
}

.express-choice-row--modal {
  grid-template-columns: minmax(0, 1fr);
}

.express-payment-grid {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.express-choice-btn {
  min-height: 58px !important;
  min-width: 0 !important;
}

.express-choice-btn--active {
  box-shadow: inset 0 0 0 3px rgba(255, 255, 255, 0.42) !important;
}

.express-choice-state {
  display: block;
  font-size: 0.72rem;
  font-weight: 800;
  line-height: 1.1;
  margin-top: 2px;
  text-transform: uppercase;
}

.express-checkout-actions {
  display: grid;
  gap: 8px;
}

.express-payment-grid ::v-deep .v-btn {
  min-height: 62px !important;
  min-width: 0 !important;
  padding-left: 8px !important;
  padding-right: 8px !important;
}

.express-cashout-button {
  border-radius: var(--se-radius-sm);
  min-height: calc(var(--se-touch-target) + var(--se-space-3)) !important;
  min-width: 0 !important;
  width: 100%;
}

.express-cashout-button:not(.v-btn--disabled) {
  color: var(--se-color-surface) !important;
}

.express-cashout-button:focus-visible {
  outline: 2px solid var(--se-color-primary);
  outline-offset: 2px;
}

.express-cashout-button ::v-deep .v-btn__content {
  align-items: center;
  display: flex;
  gap: var(--se-space-2);
  justify-content: space-between;
  min-width: 0;
  width: 100%;
}

.express-cashout-label {
  align-items: center;
  display: inline-flex;
  line-height: var(--se-line-tight);
  min-width: 0;
  text-align: left;
  white-space: normal;
}

.express-cashout-total {
  flex: none;
  font-size: var(--se-font-title);
  font-variant-numeric: tabular-nums;
  font-weight: var(--se-weight-bold);
  line-height: var(--se-line-tight);
  white-space: nowrap;
}

.express-payment-tile {
  border-radius: 8px !important;
  flex-direction: column;
  font-size: 1.05rem !important;
  height: 112px !important;
  min-width: 0 !important;
}

.express-payment-tile ::v-deep .v-btn__content {
  display: flex;
  flex-direction: column;
  min-width: 0;
  white-space: normal;
}

.express-payment-grid ::v-deep .v-btn__content,
.express-choice-btn ::v-deep .v-btn__content,
.express-service-tile ::v-deep .v-btn__content {
  min-width: 0;
  white-space: normal;
}

.express-table-grid {
  display: grid;
  gap: 14px;
  grid-template-columns: repeat(auto-fill, minmax(126px, 1fr));
}

.express-service-grid {
  display: grid;
  gap: 14px;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.express-service-grid--delivery {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

@media (max-width: 599px) {
  .express-service-grid--delivery {
    grid-template-columns: minmax(0, 1fr);
  }
}

.express-service-tile {
  border-radius: 8px !important;
  flex-direction: column;
  font-size: 1.05rem !important;
  font-weight: 800 !important;
  height: 118px !important;
  min-width: 0 !important;
}

.express-service-tile--active {
  box-shadow: inset 0 0 0 3px rgba(255, 255, 255, 0.42) !important;
}

.express-service-tile ::v-deep .v-btn__content {
  display: flex;
  flex-direction: column;
}

.express-table-tile {
  border-radius: 8px !important;
  flex-direction: column;
  font-size: 1.05rem !important;
  font-weight: 700 !important;
  height: 112px !important;
  min-width: 0 !important;
}

.express-table-tile ::v-deep .v-btn__content {
  display: flex;
  flex-direction: column;
  min-width: 0;
  white-space: normal;
}

.express-receipt-grid {
  display: grid;
  gap: 14px;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.express-receipt-tile {
  border-radius: 8px !important;
  flex-direction: column;
  font-size: 1.05rem !important;
  font-weight: 800 !important;
  height: 118px !important;
  min-width: 0 !important;
}

.express-receipt-tile ::v-deep .v-btn__content {
  display: flex;
  flex-direction: column;
  min-width: 0;
  white-space: normal;
}

.mobile-category-view {
  background: transparent;
  display: flex;
  flex-direction: column;
  height: calc(100vh - 56px);
  min-height: 0;
}

.mobile-category-bar {
  align-items: center;
  background: transparent;
  display: flex;
  flex: 0 0 auto;
  gap: 10px;
  justify-content: flex-start;
  overflow-x: auto;
  padding: 4px 2px;
  white-space: nowrap;
  -ms-overflow-style: none;
  scrollbar-width: none;
}

.mobile-category-bar::-webkit-scrollbar {
  display: none;
}

.mobile-category-chip {
  background: #f1f5f9 !important;
  border: 1px solid #e1e7ef !important;
  border-radius: 999px !important;
  color: var(--se-color-text) !important;
  flex: 0 0 auto;
  font-size: 0.96rem !important;
  font-weight: 800;
  min-height: 40px !important;
  padding: 0 16px !important;
  transition: background-color 160ms ease, border-color 160ms ease,
    color 160ms ease, transform 160ms ease;
}

.mobile-category-chip--active {
  background: var(--se-color-primary) !important;
  border-color: var(--se-color-primary) !important;
  color: var(--se-color-surface) !important;
  transform: translateY(-2px);
}

.mobile-category-chip--active ::v-deep .v-chip__content {
  color: var(--se-color-surface) !important;
}

.mobile-category-image {
  background: var(--se-color-surface);
  border: 2px solid var(--se-color-surface);
  margin-left: -8px !important;
  margin-right: 9px !important;
}

.mobile-category-image ::v-deep .v-image {
  height: 100%;
  width: 100%;
}

.mobile-category-chip:hover,
.mobile-category-chip:focus-visible {
  background: var(--se-color-primary-soft) !important;
  border-color: #b7d7fb !important;
}

.mobile-category-chip--active:hover,
.mobile-category-chip--active:focus-visible {
  background: var(--se-color-primary) !important;
  border-color: var(--se-color-primary) !important;
}

.mobile-category-products {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding: 12px;
}

.mobile-category-section {
  scroll-margin-top: 64px;
}

.mobile-category-section + .mobile-category-section {
  margin-top: 18px;
}

.mobile-category-title {
  color: rgba(0, 0, 0, 0.78);
  font-size: 1.08rem;
  font-weight: 700;
  line-height: 1.25;
  margin: 2px 0 10px;
}

@media (min-width: 600px) and (max-width: 1263px) {
  .product-grid {
    --product-card-min-width: 185px;
  }

  .product-grid--large {
    --product-card-min-width: 150px;
    gap: 10px;
  }

  .product-card {
    min-height: 296px !important;
  }

  .product-card--compact {
    min-height: 208px !important;
  }

  .product-card ::v-deep .v-card__title {
    padding-top: 7px !important;
    padding-bottom: 2px !important;
  }

  .product-card ::v-deep .v-card__text {
    padding-top: 2px !important;
    padding-bottom: 4px !important;
  }

  .product-card-content {
    min-height: 62px;
  }

  .product-card ::v-deep .v-card__actions {
    padding-bottom: 8px !important;
    padding-top: 0 !important;
  }

  .product-card-title {
    min-height: 50px;
  }

  .product-card-title-text {
    font-size: 0.98rem !important;
  }

  .line-clamp-2 {
    font-size: 0.82rem;
    height: 2.5em;
    line-height: 1.25;
    margin-top: 4px;
  }

  .product-card-price {
    font-size: 1rem;
    margin-top: auto;
    padding: 8px 0 0;
  }

  .product-card ::v-deep .v-btn {
    height: 28px !important;
  }

  .cart-item-avatar {
    flex-basis: 56px;
    height: 56px !important;
    min-width: 56px !important;
    width: 56px !important;
  }

  .cart-item-row {
    margin-left: 4px !important;
    margin-right: 4px !important;
  }

  .cart-item-name {
    font-size: 0.9rem !important;
  }

  .cart-item-actions {
    gap: 4px;
    margin-left: 8px;
  }

  .cart-action-btn {
    height: 34px !important;
    width: 34px !important;
  }

  .cart-qty-btn {
    font-size: 1.12rem !important;
    height: 36px !important;
    min-width: 36px !important;
    width: 36px !important;
  }

  .cart-order-actions {
    padding-left: 4px;
    padding-right: 4px;
  }

  .cart-order-btn {
    font-size: 0.78rem !important;
    padding-left: 8px !important;
    padding-right: 8px !important;
  }

  .express-command-bar {
    align-items: stretch;
    flex-wrap: wrap;
  }

  .express-command-actions {
    flex: 0 0 auto;
  }

  .express-command-button {
    flex: 0 0 48px;
  }
}

@media (max-width: 599px) {
  .menu-page-container--client {
    padding-bottom: 92px !important;
  }

  .menu-page-container--client .menu-content-row {
    margin-left: 0 !important;
    margin-right: 0 !important;
  }

  .menu-page-container--client .menu-content-row > .col {
    padding-left: 0 !important;
    padding-right: 0 !important;
  }

  .menu-page-container--client .menu-panel-card {
    background: transparent !important;
    box-shadow: none !important;
  }

  .client-category-nav {
    margin: 0;
    padding: 10px 14px;
    position: fixed;
    top: 56px;
    left: 0;
    right: 0;
    z-index: 8;
  }

  .client-category-view .mobile-category-bar {
    gap: 10px;
    padding: 4px 1px;
  }

  .client-category-view .mobile-category-chip {
    font-size: 0.9rem !important;
    min-height: 38px !important;
    padding: 0 14px !important;
  }

  .client-category-view .mobile-category-products {
    flex: 0 0 auto;
    min-height: unset;
    overflow-y: visible;
    padding: 148px 22px 12px;
  }

  .client-category-view .mobile-category-title {
    font-size: 1.75rem;
    margin-bottom: 22px;
  }

  .client-category-view .mobile-category-section {
    padding: 0;
  }

  .menu-content-row {
    margin-top: 0 !important;
  }

  .product-grid {
    --product-card-min-width: 0;
    gap: 28px 22px;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .product-card {
    min-height: 270px !important;
  }

  .product-card-content {
    min-height: 56px;
  }

  .product-card-title {
    min-height: 46px;
  }

  .product-card-title-text {
    font-size: 0.92rem !important;
    line-height: 1.2;
  }

  .line-clamp-2 {
    font-size: 0.8rem;
    height: 2.4em;
    line-height: 1.2;
    margin-top: 4px;
  }

  .product-card-price {
    font-size: 0.95rem;
    padding: 8px 0 0;
  }
}

@media (max-width: 420px) {
  .client-mobile-checkout-button {
    padding-left: 10px !important;
    padding-right: 10px !important;
  }

  .client-mobile-checkout-label {
    font-size: 0.92rem;
  }

  .cart-order-actions {
    flex-direction: column;
  }

  .cart-order-btn {
    width: 100%;
  }

  .express-choice-row {
    grid-template-columns: 1fr;
  }

  .express-payment-tile {
    font-size: var(--se-font-small) !important;
    height: 104px !important;
  }
}

@media (min-width: 768px) and (max-width: 1263px) {
  .product-card {
    min-height: 284px !important;
  }

  .product-card--compact {
    min-height: 208px !important;
  }

  .product-card ::v-deep .v-card__title {
    padding-left: 8px !important;
    padding-right: 8px !important;
    padding-top: 7px !important;
  }

  .product-card ::v-deep .v-card__text {
    padding-left: 8px !important;
    padding-right: 8px !important;
  }

  .product-card-content {
    min-height: 56px;
  }

  .product-card-title {
    min-height: 48px;
  }

  .product-card-title-text {
    font-size: 0.95rem !important;
    line-height: 1.2;
  }

  .line-clamp-2 {
    font-size: 0.78rem;
    height: 2.4em;
    line-height: 1.2;
    margin-top: 4px;
  }

  .product-card-price {
    font-size: 0.98rem;
    line-height: 1.12;
    margin-top: auto;
    padding: 8px 0 0;
  }

  .product-card ::v-deep .v-card__actions {
    padding-bottom: 7px !important;
    padding-left: 8px !important;
    padding-right: 8px !important;
  }

  .product-card ::v-deep .v-btn {
    font-size: 0.78rem !important;
    height: 26px !important;
  }

  .product-card ::v-deep .v-btn .v-icon {
    font-size: 16px !important;
  }
}

@media (prefers-reduced-motion: reduce) {
  .product-card,
  .product-card--compact,
  .express-all-chip,
  .express-category-btn {
    transition: none !important;
  }

  .product-clickable:active,
  .product-card--compact:active,
  .express-all-chip:active,
  .express-category-btn:active {
    transform: none !important;
  }
}

.product-preview-card {
  position: relative;
}

.product-preview-close {
  position: absolute;
  right: 12px;
  top: 12px;
  z-index: 2;
}
</style>
