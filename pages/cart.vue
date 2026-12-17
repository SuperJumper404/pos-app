<template>
  <v-container>
    <v-alert
      v-if="checkoutErrorMessage"
      type="error"
      dismissible
      @input="checkoutErrorMessage = ''"
    >
      {{ checkoutErrorMessage }}
    </v-alert>
    <v-alert v-if="deliveryTrackingError" type="error" dismissible @input="deliveryTrackingError = ''">
      {{ deliveryTrackingError }}
    </v-alert>
    <v-alert v-if="checkoutFinalized && isDelivery" type="success" text>
      Commande transmise au restaurant.
      <a v-if="deliveryTrackingUrl" :href="deliveryTrackingUrl" rel="noreferrer">Suivre la livraison</a>
      <v-btn v-if="deliveryTrackingUrl" icon title="Copier le lien de suivi" aria-label="Copier le lien de suivi" @click="copyDeliveryTracking"><v-icon>mdi-content-copy</v-icon></v-btn>
      <v-btn v-if="!deliveryTrackingUrl && deliveryTrackingRecovery" text :loading="deliveryTrackingBusy" @click="renewDeliveryTracking"><v-icon left>mdi-link-variant</v-icon>Renouveler le lien de suivi</v-btn>
    </v-alert>
    <v-row class="mt-8">
      <v-col md="8" sm="12" cols="12">
        <v-card outlined height="100%" class="pa-2 overflow-y-auto">
          <v-card-text v-if="!dataCart || !dataCart.length" class="row justify-center">
            <p style="margin-top: 30vh">
              <v-icon size="90">mdi-room-service-outline</v-icon> Votre assiette
              est vide !
            </p>
          </v-card-text>
          <div v-else>
            <v-card
              v-for="(itm, itemIndex) in dataCart"
              :key="itm.configurationSignature || `${itm.id}-${itemIndex}`"
              outlined
              class="d-flex mb-2 flex-column"
              rounded="7"
            >
              <v-alert
                v-if="itm.requiresReconfiguration"
                type="warning"
                dense
                tile
                class="mb-0"
              >
                Les suppléments de ce produit ont changé. Configurez-les avant
                d’enregistrer.
              </v-alert>
              <v-row
                class="cart-summary-row d-flex align-center mr-2 ml-2 mt-2"
                no-gutters
              >
                <!-- Left block: avatar + texts -->
                <v-col class="cart-summary-main d-flex align-center">
                  <v-avatar
                    size="75"
                    rounded
                    tile
                    class="cart-summary-avatar mr-3"
                  >
                    <v-img
                      class="cart-item-image rounded-lg"
                      :src="productImageSrc(itm.image)"
                    />
                  </v-avatar>

                  <div class="cart-summary-text">
                    <div
                      class="cart-summary-name text-truncate font-weight-bold"
                      style="font-size: large; color: rgba(0, 0, 0, 0.8)"
                    >
                      {{ itm.name }}
                    </div>
                    <div v-if="itm.weight_grams" class="text-caption">{{ weightLabel(itm) }}</div>
                    <div
                      class="font-weight-bold"
                      style="color: rgba(0, 0, 0, 0.8)"
                    >
                      {{ formatCurrency(itm.price) }}
                    </div>
                    <v-btn
                      v-if="(itm.customization_steps || []).length > 0"
                      :disabled="deliveryAttemptLocked || orderEditDeliveryLocked"
                      text
                      x-small
                      color="primary"
                      class="cart-summary-edit-btn text-none px-0 mt-1"
                      @click="editCartLine(itemIndex)"
                    >
                      <v-icon x-small left>mdi-pencil</v-icon>
                      Modifier toutes les options
                    </v-btn>
                  </div>
                </v-col>

                <!-- Right block: qty -->
                <v-col
                  class="cart-summary-qty-col d-flex align-center justify-end"
                  cols="auto"
                >
                  <v-btn
                    icon
                    small
                    color="warning"
                    :aria-label="itm.weight_grams ? 'Retirer la pesée' : 'Retirer une unité'"
                    :disabled="deliveryAttemptLocked || orderEditDeliveryLocked"
                    @click="changeQuantity(itemIndex, -1)"
                  >
                    <v-icon>{{ itm.weight_grams ? 'mdi-delete-outline' : 'mdi-minus' }}</v-icon>
                  </v-btn>
                  <v-btn
                    v-if="!itm.weight_grams"
                    class="cart-summary-qty mx-2"
                    style="font-size: x-large"
                    color="success"
                    fab
                    small
                    dark
                  >
                    {{ itm.qty }}
                  </v-btn>
                  <v-btn
                    v-if="!itm.weight_grams"
                    icon
                    small
                    color="success"
                    aria-label="Ajouter une unité"
                    :disabled="deliveryAttemptLocked || orderEditDeliveryLocked"
                    @click="changeQuantity(itemIndex, 1)"
                  >
                    <v-icon>mdi-plus</v-icon>
                  </v-btn>
                </v-col>
              </v-row>

              <v-col class="cart-summary-customizations pt-2">
                <CustomizationSummary
                  v-if="(itm.customization_steps || []).length > 0"
                  :groups="customizationGroups(itm)"
                  :unit-price="itm.price"
                  editable
                  show-total
                  @edit="editCartLine(itemIndex, $event)"
                />
              </v-col>
            </v-card>
          </div>
        </v-card>
      </v-col>
      <v-col md="4" sm="12" cols="12">
        <v-card
          v-if="access === 0 && !isOrderEditActive"
          outlined
          class="pa-2 mb-3"
        >
          <v-select
            v-model="selectedTable"
            :items="dataTables"
            item-text="name"
            item-value="id"
            :rules="[(v) => !!v || 'Veuillez sélectionner une table']"
            label="Sélectionner une table"
            default
            required
          ></v-select>
        </v-card>
        <v-card v-if="loadPage" outlined class="pa-2">
          <Loading />
        </v-card>
        <v-card v-else outlined class="pa-2 overflow-x-hidden overflow-y-auto">
          <DeliveryCheckout
            v-if="deliveryContext && dataCart && !isOrderEditActive"
            ref="deliveryCheckout"
            v-model="fulfillmentType"
            :shop-id="checkoutShopId"
            :cart="dataCart || []"
            :discount="deliveryDiscount"
            :site="isSiteCheckout"
            :cashier="!isSiteCheckout"
            :customer-draft="{ name: formuser.customer, contactPhone: formuser.phone }"
            :phone-profile="clientPhoneResult && clientPhoneResult.customer"
            :customer-session="siteCheckoutSession"
            :disabled="loadingBtn || stripePreparing"
            :locked="deliveryAttemptLocked"
            @quote="acceptDeliveryQuote"
            @address="deliveryResolution = $event"
            @ready="deliveryConfirmed = $event"
            @customer="selectDeliveryCustomer"
          />
          <PickupReadyTimeSelect
            v-if="canChooseReadyTime && dataCart"
            v-model="requestedReadyTime"
            :hours="$store.get('shop/shop_hours') || []"
            :disabled="loadingBtn || stripePreparing || deliveryAttemptLocked || qrOrderFormLocked"
            :label="isSiteCheckout ? 'Heure de retrait (facultatif)' : 'Prête à (facultatif)'"
          />
          <v-alert v-if="deliveryAttemptLocked" type="info" text>
            Cette tentative reste liee a son adresse et a son total initial.
            <p v-if="pendingDeliveryAddress">{{ pendingDeliveryAddress }}</p>
            <v-btn text :disabled="loadingBtn" :loading="loadingBtn" @click="retryDeliveryAttempt"><v-icon left>mdi-refresh</v-icon>Resoudre la tentative</v-btn>
            <v-btn v-if="$store.get('cart/clientOrderPayload').customerContextId" text :to="{ path: '/compte', query: { shopId: checkoutShopId } }"><v-icon left>mdi-account-outline</v-icon>Compte de cette commande</v-btn>
          </v-alert>
          <v-alert v-if="qrCheckoutAwaitingReceipt" type="info" text role="status">
            {{ qrRecoveryOnline
              ? 'Votre panier est conservé pendant la vérification de la commande.'
              : 'Connexion interrompue. SmartEat reprendra la vérification dès son retour.' }}
            <v-btn small text color="primary" class="d-block text-none mt-2"
              :loading="loadingBtn || stripePreparing" :disabled="loadingBtn || stripePreparing || !qrRecoveryOnline"
              @click="resumeTableCheckout">
              Vérifier la commande
            </v-btn>
          </v-alert>
          <v-card-actions v-if="!dataCart && !isOrderEditActive">
            <v-btn
              color="primary"
              width="100%"
              dark
              class="text-none"
              @click="showOrderEditMenu"
              >Retourner au menu
              <v-icon small right>mdi-arrow-left</v-icon></v-btn
            >
          </v-card-actions>
          <v-form
            v-else
            v-model="isValue"
            @submit.prevent="submitPrimaryAction"
          >
            <v-alert
              v-if="isKitchenClosed && !isOrderEditActive"
              dense
              text
              type="warning"
            >
              La cuisine est fermée. Aucune nouvelle commande possible.
            </v-alert>
            <v-alert v-if="orderEditAdditionsOnly" type="info" text dense>
              Articles à ajouter à la commande #{{ orderEditNumber }}.
            </v-alert>
            <v-alert v-else-if="isOrderEditActive" type="info" text dense>
              Commande #{{ orderEditNumber }} — seuls les produits et leurs
              suppléments seront modifiés.
            </v-alert>
            <template v-if="!isOrderEditActive">
              <v-text-field
                v-model="formuser.customer"
                :disabled="deliveryAttemptLocked || qrOrderFormLocked"
                type="text"
                prepend-inner-icon="mdi-account-outline"
                label="Nom du client"
                :rules="[(v) => !!v || 'Veuillez saisir le nom']"
                placeholder="Saisir le nom du client"
                required
              ></v-text-field>
              <v-text-field
                v-model="formuser.phone"
                :disabled="deliveryAttemptLocked || qrOrderFormLocked"
                type="tel"
                inputmode="tel"
                autocomplete="tel"
                prepend-inner-icon="mdi-phone"
                label="Numéro de téléphone"
                :rules="customerPhoneRules"
                placeholder="06 12 34 56 78"
                :hint="clientLookupEnabled ? 'Le numéro permet de retrouver la fiche client.' : ''"
                :persistent-hint="clientLookupEnabled"
                validate-on-blur
                class="mb-5"
                :required="customerPhoneRequired"
              ></v-text-field>
              <template v-if="siteCheckoutPhone && !deliveryAttemptLocked && !qrOrderFormLocked">
                <div v-if="siteCheckoutSession" class="d-flex flex-wrap align-center mb-3">
                  <span class="text-body-2" role="status"><v-icon small left color="success">mdi-check-circle-outline</v-icon>{{ siteVerifiedProfile ? 'Profil retrouvé' : 'Numéro vérifié' }}</span>
                  <v-btn text small class="text-none" :disabled="loadingBtn || stripePreparing" @click="siteGuestPhone = siteCheckoutPhone">Continuer en invité</v-btn>
                </div>
                <CustomerCodeLogin
                  v-else-if="siteCheckoutAccount && siteCheckoutPhone !== siteGuestPhone"
                  :key="`${checkoutShopId}:${siteCheckoutPhone}`"
                  :initial-phone="siteCheckoutPhone"
                  :disabled="loadingBtn || stripePreparing || siteProfileLoading"
                  class="mb-3"
                  phone-only
                  @authenticated="acceptSitePhoneVerification"
                />
              </template>
              <p v-if="!phoneLookupEnabled && clientPhoneResult && clientPhoneResult.status === 'resolved'" class="mt-n4 mb-4 text-body-2" role="status">
                <strong>{{ clientPhoneResult.created && !clientPhoneResult.knownFromHistory ? 'Nouvelle fiche client' : (clientPhoneResult.customer && clientPhoneResult.customer.name) || 'Client retrouvé' }}</strong>
                <template v-if="clientPhonePoints != null"> · {{ clientPhonePoints }} point{{ clientPhonePoints > 1 ? 's' : '' }} disponible{{ clientPhonePoints > 1 ? 's' : '' }}</template>
              </p>
              <p v-else-if="clientPhoneMessage" class="mt-n4 mb-4 text-body-2 text--secondary" role="status">{{ clientPhoneMessage }}</p>
              <LoyaltyCheckout
                v-if="phoneLookupEnabled && dataCart"
                ref="loyaltyCheckout"
                :shop-id="checkoutShopId"
                :phone="formuser.phone"
                :phone-result="clientPhoneResult"
                :disabled="loyaltyCheckoutLocked"
              />
              <p v-if="isSiteCheckout && checkoutRewardMember && !isDelivery" class="mb-2"><strong>{{ checkoutRewardMember.available }} points disponibles</strong></p>
              <LoyaltyGiftRequest
                v-if="canRequestLoyaltyGift"
                v-model="loyaltyGiftRewardId"
                :shop-id="checkoutShopId"
                :available-points="giftAvailablePoints"
                :disabled="loyaltyCheckoutLocked"
              />
              <v-checkbox
                v-if="!deliveryContext"
                v-model="formuser.isTakeaway"
                label="À emporter"
                color="primary"
                class="mt-0 mb-4"
                hide-details
              ></v-checkbox>
              <!-- <v-select
              v-model="formuser.payment"
              :items="items"
              label="Méthodes de paiement"
              :rules="[(v) => !!v || 'Méthodes de paiement requises']"
            ></v-select> -->
              <v-textarea
                v-model="formuser.notes"
                :disabled="loadingBtn || stripePreparing || deliveryAttemptLocked || qrOrderFormLocked"
                label="Note à la commande"
                :rows="2"
                filled
                prepend-inner-icon="mdi-comment"
                placeholder="Ajouter une note à la commande"
              ></v-textarea>
              <v-select v-if="isDelivery && isSiteCheckout" v-model="deliveryPayment" :items="deliveryPaymentOptions" label="Paiement" outlined :disabled="deliveryAttemptLocked || loadingBtn" />
              <template v-if="isDelivery && !isSiteCheckout">
                <v-select v-model="deliverySettlement" :items="[{ text: 'Paiement a la livraison', value: 'on_delivery' }, { text: 'Encaisser a la caisse', value: 'counter' }]" label="Reglement" outlined :disabled="deliveryAttemptLocked || loadingBtn" />
                <v-select v-if="deliverySettlement === 'counter'" v-model="formuser.payment" :items="counterPaymentMethods" item-text="text" item-value="value" label="Moyen de paiement" outlined :disabled="deliveryAttemptLocked || loadingBtn" />
              </template>
            </template>
            <v-checkbox
              v-if="isOrderEditActive && !orderEditDelivery && !orderEditAdditionsOnly && !orderEditPreparationDiscount"
              :input-value="orderEditTakeaway"
              label="À emporter"
              color="primary"
              class="mt-0 mb-4"
              hide-details
              @change="setOrderEditTakeaway"
            ></v-checkbox>
            <div v-if="showQrPaymentClock" class="d-flex align-center mb-3">
              <v-progress-circular indeterminate :size="18" :width="2" color="primary" class="mr-3" aria-hidden="true" />
              <span v-if="qrPaymentSeconds > 0" role="timer">Temps restant <strong>{{ qrPaymentTimeLeft }}</strong></span>
              <span v-else role="status">Vérification du paiement en cours…</span>
            </div>
            <div v-if="showMollieBankOptions" class="cart-payment-choices mb-4">
              <v-btn
                v-for="option in availableMollieBankOptions"
                :key="option.value"
                type="button"
                block
                outlined
                color="primary"
                class="cart-checkout-btn mb-2 text-none"
                :disabled="!isValue || loadingBtn || stripePreparing || hasReconfigurationRequired"
                @click="startMollieBankPayment(option.value)"
              >
                {{ option.text }}
              </v-btn>
            </div>
            <div
              v-show="showStripePaymentPanel"
              class="stripe-checkout-panel mb-4"
            >
              <div v-show="isMollieQr && !isMollieBankQr && !mollieWaiting">
                <div ref="mollieWallets"></div>
                <div ref="mollieCard"></div>
              </div>
              <v-btn
                v-if="isMollieBankQr && mollieBankCheckoutUrl"
                type="button"
                block
                color="primary"
                class="cart-checkout-btn mb-2 text-none"
                :disabled="stripeConfirmationDisabled"
                @click="resumeMollieBankPayment"
              >
                Continuer le paiement Mollie
              </v-btn>
              <v-alert
                v-if="showOrderWithoutPaymentButton && counterPaymentBlocked"
                type="info"
                text
                role="status"
              >
                <template v-if="isMollieBankQr && !mollieWaiting">
                  Le paiement est encore ouvert. Vous pouvez le reprendre ou l’annuler sur la page de paiement.
                </template>
                <template v-else>
                  Le paiement est en cours de vérification. Vous pourrez commander au comptoir si le paiement en ligne est annulé ou échoue.
                </template>
              </v-alert>
              <div v-show="!isMollieQr && !stripeCounterPending" ref="stripePaymentElement"></div>
              <v-btn
                v-if="!isMollieQr"
                :disabled="stripeConfirmationDisabled"
                :loading="loadingBtn && selectedCheckoutFlow !== 'counter'"
                block
                color="success"
                class="cart-checkout-btn mt-4 text-none font-weight-bold"
                @click="confirmStripePayment"
              >
                Confirmer le paiement
                <v-icon small right>mdi-credit-card-check</v-icon>
              </v-btn>
              <div
                v-if="showOrderWithoutPaymentButton"
                class="cart-payment-separator"
              >
                <span></span>
                <strong>OU</strong>
                <span></span>
              </div>
              <v-btn
                v-if="showOrderWithoutPaymentButton"
                :disabled="
                  !isValue || loadingBtn || stripePreparing || !checkoutPayloadMatchesBoundAttempt || counterPaymentBlocked
                "
                :loading="loadingBtn && selectedCheckoutFlow === 'counter'"
                block
                color="primary"
                class="cart-checkout-btn mt-2 text-none font-weight-bold"
                @click="orderWithoutPayment"
              >
                {{ phoneLookupEnabled ? 'Commander et payer au comptoir' : 'Commander' }}
                <v-icon small right>mdi-cash-register</v-icon>
              </v-btn>
            </div>
            <v-btn
              v-if="isStripeOrderEdit && orderEditPaymentRefresh === 'required'"
              :loading="loadingBtn"
              :disabled="loadingBtn"
              block
              color="warning"
              class="mb-4 text-none font-weight-bold"
              @click="retryEditedPayment"
            >
              Régénérer le paiement
              <v-icon small right>mdi-refresh</v-icon>
            </v-btn>
            <!-- struc -->
            <v-card-title>
              <h5>Total</h5>
              <v-spacer></v-spacer>
              <h5>{{ formatCurrency(isOrderEditActive ? orderEditDisplayTotal : payableCheckoutTotal) }}</h5>
            </v-card-title>
            <v-alert v-if="loyaltyOnlinePaymentUnavailable && isStripeCheckout" type="info" text dense>
              Le montant restant est trop faible pour le paiement en ligne.
              {{ isFlexibleQrCheckout ? 'Vous pouvez payer au comptoir.' : 'Retirez l’offre pour payer en ligne.' }}
            </v-alert>
            <v-card-text> </v-card-text>
            <v-card-actions
              class="cart-checkout-actions"
              :class="{
                'cart-checkout-actions--single': !showFooterCheckoutButton,
                'cart-checkout-actions--qr': phoneLookupEnabled,
                'cart-checkout-actions--embedded':
                  embeddedOrderEdit && isOrderEditActive,
              }"
            >
              <v-btn
                v-if="embeddedOrderEdit && isOrderEditActive"
                type="button"
                color="primary"
                class="cart-checkout-btn cart-checkout-btn--menu text-none"
                :disabled="orderEditDeliveryLocked"
                @click="showOrderEditMenu"
              >
                {{ orderEditPreparationDiscount ? 'Menu' : 'Retour au menu' }}
                <v-icon small right>mdi-arrow-left</v-icon>
              </v-btn>

              <v-btn
                v-if="loyaltyCoversTotal"
                type="button"
                color="success"
                class="cart-checkout-btn text-none font-weight-bold"
                :loading="loadingBtn"
                :disabled="primaryActionDisabled"
                @click="submitLoyaltyFreeOrder"
              >Commander avec mes points</v-btn>
              <v-btn
                v-else-if="showFooterCheckoutButton && (!phoneLookupEnabled || isStripeCheckout)"
                :disabled="primaryActionDisabled || (isStripeCheckout && loyaltyOnlinePaymentUnavailable)"
                :loading="loadingBtn && (selectedCheckoutFlow !== 'counter' || !showOrderWithoutPaymentButton)"
                :type="phoneLookupEnabled ? 'button' : 'submit'"
                color="success"
                class="
                  cart-checkout-btn cart-checkout-btn--submit
                  text-none
                  font-weight-bold
                "
                @click="phoneLookupEnabled && paymentBtn(true)"
                >{{ checkoutButtonLabel }}
                <v-icon small right>{{ checkoutButtonIcon }}</v-icon></v-btn
              >

              <v-btn
                v-if="showOrderWithoutPaymentButton && !showStripePaymentPanel"
                :disabled="primaryActionDisabled || stripePreparing || counterPaymentBlocked"
                :loading="loadingBtn && selectedCheckoutFlow === 'counter'"
                type="button"
                color="primary"
                class="cart-checkout-btn cart-checkout-btn--submit text-none font-weight-bold"
                @click="orderWithoutPayment"
              >
                {{ phoneLookupEnabled ? 'Commander et payer au comptoir' : 'Commander' }}
                <v-icon small right>mdi-silverware-fork-knife</v-icon>
              </v-btn>

              <v-btn
                color="red lighten-1"
                dark
                class="cart-checkout-btn cart-checkout-btn--cancel text-none"
                @click="cancelCart"
                >Annuler <v-icon small right>mdi-close-circle</v-icon></v-btn
              >
            </v-card-actions>
          </v-form>
        </v-card>
      </v-col>
    </v-row>
    <v-dialog
      v-model="customizationDialog"
      content-class="customization-dialog"
      max-width="920"
      persistent
    >
      <div v-if="editingProduct" class="customization-dialog__content">
        <v-alert
          v-if="customizationRecoveryMessage"
          type="warning"
          tile
          class="mb-0"
        >
          {{ customizationRecoveryMessage }}
        </v-alert>
        <ProductCustomizationWizard
          v-model="editingSelectedChoiceIds"
          :linked-choice-configurations.sync="editingLinkedChoiceConfigurations"
          :product="editingProduct"
          :initial-step-id="recoveryStepId"
          @confirm="confirmCartCustomization"
          @cancel="closeCartCustomization"
        />
      </div>
    </v-dialog>

    <v-dialog v-model="repriceDialog" max-width="520" persistent>
      <v-card>
        <v-card-title class="se-modal-title">Le prix de la commande a changé</v-card-title>
        <v-card-text>
          Le nouveau total est de
          <strong>{{ formatCurrency(isOrderEditActive ? orderEditDisplayTotal : total) }}</strong
          >. Voulez-vous continuer ?
        </v-card-text>
        <v-card-actions>
          <v-spacer></v-spacer>
          <v-btn text class="text-none" @click="cancelReprice"> Annuler </v-btn>
          <v-btn color="primary" class="text-none" @click="confirmReprice">
            Confirmer
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
    <v-dialog v-model="cancelDialog" max-width="350" persistent>
      <v-card>
        <v-card-title class="se-modal-title">Annulation</v-card-title>
        <v-card-text>Êtes-vous sûr de vouloir annuler ?</v-card-text>
        <v-card-actions>
          <v-spacer></v-spacer>
          <v-btn text class="text-none" @click="cancelDialog = false">
            Annuler
          </v-btn>
          <v-btn
            color="red"
            dark
            class="text-none"
            :loading="cancelLoading"
            @click="confirmCancelCart"
          >
            Confirmer
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
    <!-- {{ dataCart }}
    <pre>acces :{{ access }}</pre>
    <pre>current table : {{ selectedTable }}</pre> -->
    <v-snackbar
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
  </v-container>
</template>
<script>
import { loadStripe } from '@stripe/stripe-js'
import { qrProvider, qrPaymentEndpoint, loadMollie, mountMollieCheckout } from '@/helpers/mollieQr'
import Loading from '@/components/loading'
import ProductCustomizationWizard from '@/components/products/ProductCustomizationWizard'
import CustomizationSummary from '@/components/products/CustomizationSummary'
import PickupReadyTimeSelect from '@/components/orders/PickupReadyTimeSelect.vue'
import price from '@/helpers/price'
import { buildCheckoutIntentSignature as buildCheckoutPayloadSignature, buildCounterPayBeforePayment, getCounterPayBeforeMethod } from '@/helpers/counterCheckout'
import { getPaymentMethodOptions } from '@/helpers/paymentMethods'
import { deliveryOrderEditTotal } from '@/helpers/orderEdit'
import { calculateDiscount } from '@/helpers/discount'
import { validateCustomerPhone } from '@/helpers/customerPhone'
import terminalCheckout from '@/mixins/terminalCheckout'
import { completePhone, phoneLookupMixin, matchingFrozenPhoneSession } from '@/helpers/clientPhone'
import { canUseStaffLoyalty, staffLoyaltyMixin } from '@/helpers/staffLoyalty'
import {
  applyServerQuoteToCart,
  buildCartCustomizationProduct,
  cartLineBasePrice,
  findCartTargetForCheckoutError,
  getLinkedChoiceConfigurations,
  getSelectedChoiceIds,
  groupCustomizationSelections,
  replaceConfiguredCartLine,
} from '@/helpers/customizations'
const {
  isCounterPaymentAllowed,
  isQrClientAccess,
  isStripePaymentRequired,
} = require('@/helpers/checkoutAccess')
const { shouldAutoPrepareStripeCheckout } = require('@/helpers/stripeCheckout')
const { qrPaymentResponse, createQrAutoResume, isQrAutoRetryable } = require('@/helpers/qrCheckoutRecovery')
const { expressPrepaymentScope, isExpressPrepayment } = require('@/helpers/expressPrepayment')
export default {
  components: {
    Loading,
    ProductCustomizationWizard,
    CustomizationSummary,
    PickupReadyTimeSelect,
    DeliveryCheckout: () => import('@/components/delivery/DeliveryCheckout.vue'),
    CustomerCodeLogin: () => import('@/components/customer/CustomerCodeLogin.vue'),
    LoyaltyCheckout: () => import('@/components/loyalty/LoyaltyCheckout.vue'),
    LoyaltyGiftRequest: () => import('@/components/loyalty/LoyaltyGiftRequest.vue'),
  },
  mixins: [price, terminalCheckout, phoneLookupMixin, staffLoyaltyMixin],
  async beforeRouteLeave(to, from, next) {
    if (this.deliveryAttemptLocked && to.path === '/compte') { next(); return }
    if (this.$store.get('cart/clientOrderAuthRedirect')) {
      this.resetStripePaymentElement()
      next()
      return
    }

    if (
      this.isOrderEditActive &&
      (this.orderEditDirty || this.orderEditPaymentRefresh) &&
      !this.allowRouteLeave
    ) {
      if (!window.confirm('Quitter sans terminer la modification ?')) {
        next(false)
        return
      }
      this.resetStripePaymentElement()
      await this.$store.dispatch('orderEdit/cancel')
      next()
      return
    }

    if (this.checkoutFinalized || this.allowRouteLeave) {
      next()
      return
    }
    if (this.phoneLookupEnabled && (this.stripeOrderId || this.qrCheckoutAwaitingReceipt)) {
      next()
      return
    }

    const safeToLeave = await this.resetCheckoutAttempt()
    next(safeToLeave === true)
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
    ppn: 0,
    total: 0,
    loyaltyReward: null,
    loyaltyGiftRewardId: null,
    siteLoyaltyMember: null,
    siteLoyaltySequence: 0,
    fulfillmentType: localStorage.getItem('order_source') === 'web' ? 'takeaway' : 'dine_in',
    requestedReadyTime: '',
    deliveryQuote: null,
    deliveryResolution: null,
    deliveryConfirmed: false,
    deliveryPayment: 'online',
    deliverySettlement: 'on_delivery',
    deliveryTrackingUrl: null,
    deliveryTrackingRecovery: false,
    deliveryTrackingBusy: false,
    deliveryTrackingError: '',
    deliveryTrackingConfirmation: null,
    deliveryTrackingRequest: 0,
    deliveryTrackingPublication: 0,
    isValue: false,
    loadingBtn: false,
    loadPage: false,
    mollieWaiting: false,
    mollieCanPayAtCounter: false,
    mollieBankMethod: null,
    mollieBankCheckoutUrl: '',
    mollieCleanup: null,
    mollieRefreshTimer: null,
    stripe: null,
    stripeCounterPending: false,
    stripeQrRefreshTimer: null,
    qrPaymentDeadline: null,
    qrPaymentClockNow: 0,
    qrPaymentClock: null,
    stripeElements: null,
    stripePreparing: false,
    stripePaymentReady: false,
    stripePaymentIntentId: null,
    stripeOrderId: null,
    stripeCheckoutSignature: null,
    stripeAutoPrepareTimeout: null,
    stripePreparationPromise: null,
    stripeCancellationPromise: null,
    stripeCancellationOrderId: null,
    stripeReplacementPending: false,
    selectedCheckoutFlow: null,
    customizationDialog: false,
    editingCartIndex: null,
    editingProduct: null,
    editingSelectedChoiceIds: [],
    editingLinkedChoiceConfigurations: [],
    customizationCatalogRequest: null,
    recoveryStepId: null,
    customizationRecoveryMessage: '',
    checkoutErrorMessage: '',
    qrStripeResumeRequired: false,
    qrRecoveryOnline: true,
    qrRecoveryError: null,
    repriceDialog: false,
    cancelDialog: false,
    cancelLoading: false,
    pendingRepriceFlow: null,
    pendingRepricePaymentMethod: null,
    restoringCheckoutPayload: false,
    checkoutFinalized: false,
    allowRouteLeave: false,
    kitchenClosedSnackbar: false,
    kitchenClosedMessage:
      'La cuisine est fermée. Aucune nouvelle commande possible.',
    selectedTable: parseInt(localStorage.getItem('service_point_id')) || null,
    access: parseInt(localStorage.getItem('access')),
    formuser: {
      customer: '',
      phone: '',
      payment: 'Espèce',
      notes: '',
      isTakeaway: false,
    },
    verifiedProfileFields: {},
    siteProfile: null,
    siteProfileLoading: false,
    sitePhoneProof: null,
    siteGuestPhone: '',
    // Pour le moment on a que l'espece
    items: ['Carte Bleu ', 'Espèce', 'Ticket Restaurant'],
  }),
  computed: {
    phoneLookupInput() { return this.formuser.phone },
    phoneLookupName() { return this.formuser.customer },
    clientLookupEnabled() {
      const user = this.$store.state.users?.user || {}
      return this.phoneLookupEnabled || (user.session_subject === 'staff' && this.deliveryContext && !this.isOrderEditActive)
    },
    staffLoyaltyEnabled() {
      const user = this.$store.state.users?.user || {}
      return canUseStaffLoyalty(user) && this.clientLookupEnabled && !this.isDelivery && !this.isOrderEditActive
    },
    phoneLookupEnabled() {
      const user = this.$store.state.users && this.$store.state.users.user || {}
      return user.session_subject === 'service_point' && (user.source || user.order_source) === 'table_qr' && !this.isSiteCheckout && !this.isDelivery && !this.isOrderEditActive
    },
    checkoutShopId() { return Number(this.$store.state.users && this.$store.state.users.user.shopid || localStorage.getItem('shopid')) },
    deliveryTrackingScope() { return [this.$store.state.cart, this.$store.state.cart?.deliveryTrackingGeneration,
      this.checkoutShopId, this.fulfillmentType] },
    isSiteCheckout() { return (this.$store.state.users && this.$store.state.users.user.order_source || localStorage.getItem('order_source')) === 'web' },
    siteCheckoutShopId() { return this.isSiteCheckout && !this.isOrderEditActive ? this.checkoutShopId : null },
    siteCheckoutPhone() { return this.siteCheckoutShopId && completePhone(this.formuser.phone) || '' },
    siteCheckoutAccount() {
      const account = this.$store.state.customer
      return this.siteCheckoutShopId && account?.shopId === this.siteCheckoutShopId ? account : null
    },
    siteAccountSession() { return this.siteCheckoutAccount?.session || null },
    siteCheckoutSession() {
      const session = this.siteAccountSession
      const phone = this.siteCheckoutPhone
      if (!session || !phone || phone === this.siteGuestPhone) return null
      const savedPhone = this.siteProfile?.session === session && completePhone(this.siteProfile.profile.contactPhone)
      const proof = this.sitePhoneProof
      return savedPhone === phone || (proof?.session === session && proof.phone === phone) ? session : null
    },
    siteVerifiedProfile() {
      return this.siteCheckoutSession && this.siteProfile?.session === this.siteCheckoutSession ? this.siteProfile.profile : null
    },
    deliveryContext() {
      if ((this.dataCart || []).some(line => line.weight_grams)) return false
      return this.isSiteCheckout || [0, 1, 4, 5].includes(this.access)
    },
    isDelivery() { return this.fulfillmentType === 'delivery' },
    canChooseReadyTime() {
      return this.deliveryContext && !this.isOrderEditActive &&
        (!this.isSiteCheckout || this.fulfillmentType === 'takeaway')
    },
    deliveryDiscount() { return this.$store.state.delivery && this.$store.state.delivery.discount || { type: 'none', value: 0 } },
    deliverySession() {
      const user = this.$store.state.users && this.$store.state.users.user || {}
      if (user.session_subject === 'service_point' && (user.source || user.order_source) === 'table_qr' && !this.isDelivery) {
        const loyalty = this.$store.state.loyalty
        return loyalty && loyalty.member && loyalty.phoneSession && loyalty.phoneSession.shopId === this.checkoutShopId ? loyalty.phoneSession : null
      }
      const customer = this.$store.state.customer
      if (this.deliveryAttemptLocked && !this.$store.get('cart/clientOrderPayload').customerContextId) return null
      if (this.isSiteCheckout && !this.deliveryAttemptLocked) return this.siteCheckoutSession
      return (this.isSiteCheckout || [2, 3].includes(this.access)) && customer && customer.shopId === this.checkoutShopId ? customer.session : null
    },
    deliveryPaymentOptions() { return [
      ...(isStripePaymentRequired(this.qrPaymentMode) ? [{ text: 'Payer en ligne', value: 'online' }] : []),
      { text: 'Payer a la livraison', value: 'on_delivery' },
    ] },
    counterPaymentMethods() { return getPaymentMethodOptions(this.$store.get('shop/shop_payment_methods'), this.checkoutTerminalReader) },
    deliveryAttemptLocked() {
      return !this.isOrderEditActive &&
        this.$store.get('cart/clientOrderPayload')?.fulfillment_type === 'delivery' &&
        ['pending', 'uncertain', 'stripe_prepared'].includes(this.$store.get('cart/clientOrderStatus'))
    },
    qrCheckoutAwaitingReceipt() {
      return this.phoneLookupEnabled && !this.checkoutFinalized &&
        (this.qrStripeResumeRequired || ['pending', 'uncertain', 'accepted'].includes(this.$store.get('cart/clientOrderStatus')))
    },
    qrBoundOnlinePayment() {
      return this.phoneLookupEnabled && this.$store.get('cart/clientOrderStatus') === 'stripe_prepared' &&
        this.$store.get('cart/clientOrderPayload')?.stripe === true
    },
    qrOrderFormLocked() {
      return this.qrCheckoutAwaitingReceipt || this.qrBoundOnlinePayment
    },
    qrRecoveryBusy() {
      return this.loadingBtn || this.stripePreparing || this.loadPage
    },
    pendingDeliveryAddress() {
      const address = this.$store.get('cart/clientOrderPayload')?.deliveryAddressSnapshot
      return address ? [address.street, address.postalCode, address.city].filter(Boolean).join(', ') : ''
    },
    deliveryCanPay() { return !this.isDelivery || (!this.deliveryAttemptLocked && this.deliveryConfirmed && Boolean(this.deliveryQuote)) },
    staticURL() {
      return this.$store.get('staticURL').replace(/\/+$/, '')
    },
    dataCart() {
      return this.$store.get(this.isOrderEditActive ? 'orderEdit/draftCart' : 'cart/dataCart')
    },
    totalCart() {
      return this.$store.get(this.isOrderEditActive ? 'orderEdit/draftTotal' : 'cart/totalCart')
    },
    insertId() {
      return this.$store.get('cart/insertId')
    },
    message() {
      return this.$store.get('cart/message')
    },
    dataTables() {
      return this.$store.get('servicePoints/items') || []
    },
    isKitchenClosed() {
      return [true, 1, '1', 'true'].includes(
        this.$store.get('shop/kitchen_closed')
      )
    },
    qrPaymentMode() {
      return this.$store.get('shop/qr_payment_mode') || 'stripe_before_order'
    },
    isQrClient() {
      return isQrClientAccess(this.access)
    },
    checkoutRewardMember() {
      return this.isSiteCheckout ? this.siteLoyaltyMember : this.staffLoyaltyMember
    },
    canRequestLoyaltyGift() {
      return Boolean(this.dataCart && !this.isOrderEditActive && !this.isDelivery && completePhone(this.formuser.phone) &&
        (this.phoneLookupEnabled || this.isSiteCheckout || this.staffLoyaltyEnabled))
    },
    giftContactScope() {
      return this.canRequestLoyaltyGift ? JSON.stringify([this.checkoutShopId, completePhone(this.formuser.phone)]) : null
    },
    giftAvailablePoints() {
      const loyalty = this.$store.state.loyalty
      const member = this.phoneLookupEnabled && loyalty?.phoneSession?.shopId === this.checkoutShopId
        ? loyalty.member : this.checkoutRewardMember
      return member?.available ?? null
    },
    loyaltyCheckoutLocked() {
      return this.loadingBtn || this.stripePreparing || this.deliveryAttemptLocked ||
        this.qrOrderFormLocked || Boolean(this.stripeOrderId)
    },
    loyaltyQuoteContext() {
      const memberId = this.staffLoyaltyEnabled && this.staffLoyaltyMember?.id
      return {
        customer: this.formuser.customer,
        phone: this.formuser.phone,
        servicePointId: this.selectedTable,
        total: this.roundPrice(this.total),
        isTakeaway: this.formuser.isTakeaway,
        dataCart: this.dataCart,
        customerSession: this.deliverySession,
        ...(memberId && { loyaltyMemberId: memberId }),
      }
    },
    loyaltyQuoteSignature() {
      return buildCheckoutPayloadSignature(this.loyaltyQuoteContext)
    },
    activeLoyaltyReward() {
      if (this.isDelivery || this.isOrderEditActive) return null
      return (this.deliverySession || this.staffLoyaltyMember) ? this.loyaltyReward : null
    },
    loyaltyCoversTotal() {
      return this.activeLoyaltyReward?.totalCents === 0
    },
    loyaltyBelowOnlineMinimum() {
      const cents = this.activeLoyaltyReward?.totalCents
      return cents > 0 && cents < 50
    },
    payableCheckoutTotal() {
      const lockedAttempt = this.qrOrderFormLocked && this.$store.get('cart/clientOrderPayload')
      if (lockedAttempt?.loyalty_expected_discount_cents != null) {
        return Math.max(0, Math.round(lockedAttempt.expected_total * 100) - lockedAttempt.loyalty_expected_discount_cents) / 100
      }
      return this.activeLoyaltyReward ? this.activeLoyaltyReward.totalCents / 100 : this.total
    },
    customerPhoneRequired() {
      return this.isQrClient || this.isSiteCheckout
    },
    customerPhoneRules() {
      return this.customerPhoneRequired ? [validateCustomerPhone] : []
    },
    isFlexibleQrCheckout() {
      return this.isQrClient && isCounterPaymentAllowed(this.qrPaymentMode)
    },
    isMollieQr() {
      const configuredProvider = this.$store.get('shop/qr_payment_provider')
      return this.phoneLookupEnabled && qrProvider(this.$store.get('cart/clientOrderPayload'),
        configuredProvider || this.$store.get('shop/active_payment_provider'),
        configuredProvider ? [] : this.mollieBankMethods) === 'mollie'
    },
    mollieBankMethods() {
      const methods = this.$store.get('shop/mollie_qr_bank_methods')
      return Array.isArray(methods) ? methods : []
    },
    mollieBankOptions() {
      return [
        { text: 'Bancontact', value: 'bancontact' },
        { text: 'Pay by Bank', value: 'paybybank' },
      ].filter(option => this.mollieBankMethods.includes(option.value))
    },
    availableMollieBankOptions() {
      const cents = this.activeLoyaltyReward?.totalCents
      return this.mollieBankOptions.filter(option => cents == null || cents >= (option.value === 'bancontact' ? 2 : 1))
    },
    loyaltyOnlinePaymentUnavailable() {
      return this.isMollieBankQr ? Boolean(this.activeLoyaltyReward && !this.loyaltyCoversTotal &&
        !this.availableMollieBankOptions.length) : this.loyaltyBelowOnlineMinimum
    },
    isMollieBankQr() {
      if (!this.isMollieQr) return false
      const attempt = this.$store.get('cart/clientOrderPayload')
      return attempt?.stripe ? Boolean(attempt.mollie_bank_method) : this.mollieBankOptions.length > 0
    },
    showMollieBankOptions() {
      return this.isMollieBankQr && this.isStripeCheckout && !this.loyaltyCoversTotal && this.availableMollieBankOptions.length > 0 &&
        this.selectedCheckoutFlow === 'stripe' && !this.stripeOrderId
    },
    showQrPaymentClock() {
      return this.phoneLookupEnabled && !this.checkoutFinalized &&
        (this.stripePreparing || (Boolean(this.stripeOrderId) && this.stripePaymentReady))
    },
    qrPaymentSeconds() {
      return this.qrPaymentDeadline == null ? 0 : Math.max(0, Math.ceil((this.qrPaymentDeadline - this.qrPaymentClockNow) / 1000))
    },
    qrPaymentTimeLeft() {
      return `${Math.floor(this.qrPaymentSeconds / 60)}:${String(this.qrPaymentSeconds % 60).padStart(2, '0')}`
    },
    isQrStripeAvailable() {
      if (this.isMollieQr || this.qrBoundOnlinePayment) return true
      return [true, 1, '1', 'true'].includes(
        this.$store.get('shop/stripe_charges_enabled')
      )
    },
    isStripeCheckout() {
      if (this.isDelivery && this.isSiteCheckout) return this.deliveryPayment === 'online' && isStripePaymentRequired(this.qrPaymentMode)
      return (
        this.isQrClient &&
        this.isQrStripeAvailable === true &&
        !['counter', 'order'].includes(this.selectedCheckoutFlow)
      )
    },
    isOrderEditActive() {
      return this.$store.get('orderEdit/active') === true
    },
    orderEditId() {
      return this.$store.get('orderEdit/orderId')
    },
    orderEditNumber() {
      return String(this.$store.get('orderEdit/orderNumber') || '')
    },
    orderEditDirty() {
      return this.$store.get('orderEdit/dirty') === true
    },
    orderEditTakeaway() {
      return this.$store.get('orderEdit/takeaway') === true
    },
    orderEditDelivery() {
      return this.$store.get('orderEdit/delivery')
    },
    orderEditAdditionsOnly() {
      return this.$store.get('orderEdit/additionsOnly') === true
    },
    orderEditPreparationDiscount() {
      return this.$store.get('orderEdit/preparationDiscount')
    },
    orderEditDisplayTotal() {
      if (this.orderEditAdditionsOnly) return this.orderEditNewTotal
      if (this.orderEditDelivery) return this.orderEditDeliveryTotal
      if (this.orderEditPreparationDiscount) {
        return calculateDiscount({ subtotal: this.totalCart, ...this.orderEditPreparationDiscount }).total
      }
      return this.totalCart
    },
    orderEditNewTotal() {
      return this.roundPrice(Number(this.$store.get('orderEdit/originalOrderTotal')) + Number(this.totalCart))
    },
    orderEditDeliveryLocked() {
      return this.isOrderEditActive && Boolean(
        this.$store.get('orderEdit/loading') || this.$store.get('orderEdit/deliveryAttempt')
      )
    },
    orderEditDeliveryTotal() {
      return deliveryOrderEditTotal(this.totalCart, this.orderEditDelivery)
    },
    orderEditPaymentRefresh() {
      return this.$store.get('orderEdit/paymentRefresh')
    },
    isStripeOrderEdit() {
      return (
        this.isOrderEditActive &&
        String(this.$store.get('orderEdit/paymentProvider')).toLowerCase() ===
          'stripe'
      )
    },
    showStripePaymentPanel() {
      return (
        (this.isStripeCheckout || this.isStripeOrderEdit) &&
        this.stripePaymentReady
      )
    },
    hasReconfigurationRequired() {
      return (this.dataCart || []).some(
        (line) => line.requiresReconfiguration === true
      )
    },
    primaryActionDisabled() {
      if (this.isOrderEditActive) {
        return this.loadingBtn || this.hasReconfigurationRequired ||
          Boolean(this.orderEditPreparationDiscount && !this.orderEditDirty) ||
          Boolean((this.orderEditDelivery || this.orderEditAdditionsOnly || this.orderEditPreparationDiscount) && !this.dataCart?.length)
      }
      return !this.isValue || this.loadingBtn || this.qrCheckoutAwaitingReceipt || !this.checkoutPayloadCanStart || !this.deliveryCanPay
    },
    stripeConfirmationDisabled() {
      if (this.isOrderEditActive) {
        return (
          this.loadingBtn || this.orderEditDirty || !this.stripePaymentReady
        )
      }
      return (
        !this.isValue ||
        this.stripeCounterPending ||
        (!this.deliveryAttemptLocked && !this.deliveryCanPay) ||
        this.loadingBtn ||
        !this.checkoutPayloadMatchesBoundAttempt
      )
    },
    showOrderWithoutPaymentButton() {
      return (
        !this.isOrderEditActive &&
        !this.loyaltyCoversTotal &&
        this.isFlexibleQrCheckout &&
        (this.isStripeCheckout || (this.phoneLookupEnabled && !this.isQrStripeAvailable))
      )
    },
    counterPaymentBlocked() {
      return this.stripeCounterPending ||
        Boolean(this.isMollieBankQr && this.stripeOrderId && !this.mollieCanPayAtCounter)
    },
    showFooterCheckoutButton() {
      if (this.showMollieBankOptions) return false
      return !(
        (this.isStripeCheckout || this.isStripeOrderEdit) &&
        this.stripePaymentReady
      )
    },
    checkoutButtonLabel() {
      if (this.orderEditAdditionsOnly || this.orderEditPreparationDiscount) return 'Valider'
      if (this.isOrderEditActive) return this.orderEditDeliveryLocked ? 'Reprendre la modification' : 'Enregistrer les modifications'
      if (this.isStripeCheckout && this.stripePaymentReady) {
        return 'Confirmer le paiement'
      }
      if (this.isStripeCheckout) return 'Payer'
      return 'Commander'
    },
    checkoutButtonIcon() {
      if (this.isOrderEditActive) return 'mdi-content-save'
      if (this.isStripeCheckout) return 'mdi-credit-card-check'
      return 'mdi-silverware-fork-knife'
    },
    currentStripeCheckoutSignature() {
      const stripe = this.isStripeCheckout
      return buildCheckoutPayloadSignature(
        this.buildOrderPayload(
          stripe ? 'Stripe' : this.formuser.payment,
          stripe
        )
      )
    },
    checkoutPayloadMatchesBoundAttempt() {
      const boundSignature = this.$store.get('cart/clientOrderSignature')
      if (this.qrBoundOnlinePayment) return Boolean(boundSignature && this.stripeOrderId && this.stripeCheckoutSignature === boundSignature)
      return Boolean(
        boundSignature && this.currentStripeCheckoutSignature === boundSignature
      )
    },
    checkoutPayloadCanStart() {
      if (this.isDelivery && ['prewrite_rejected', 'reprice_required'].includes(this.$store.get('cart/clientOrderStatus'))) return this.deliveryCanPay
      const boundSignature = this.$store.get('cart/clientOrderSignature')
      return !boundSignature || this.checkoutPayloadMatchesBoundAttempt
    },
  },
  watch: {
    siteCheckoutShopId() {
      this.siteGuestPhone = ''
      this.sitePhoneProof = null
      this.loadSiteCheckoutSession()
    },
    siteAccountSession: {
      immediate: true,
      handler(session) { this.readSiteCheckoutProfile(session) },
    },
    siteCheckoutPhone(phone, previous) {
      if (this.siteGuestPhone === previous) this.siteGuestPhone = ''
    },
    siteVerifiedProfile(profile) { this.selectVerifiedProfile(profile) },
    siteCheckoutSession(session) {
      this.readSiteLoyaltyMember(session)
      this.handleStripeCheckoutChange()
    },
    loyaltyQuoteSignature: {
      sync: true,
      handler() { this.loyaltyReward = null },
    },
    giftContactScope: {
      sync: true,
      handler() { this.loyaltyGiftRewardId = null },
    },
    loyaltyGiftRewardId() { this.handleStripeCheckoutChange() },
    checkoutRewardMember: {
      sync: true,
      handler(member, previous) {
        if (member?.id !== previous?.id) this.loyaltyReward = null
      },
    },
    activeLoyaltyReward() { this.handleStripeCheckoutChange() },
    qrCheckoutAwaitingReceipt() {
      this.qrAutoResume?.schedule()
    },
    qrRecoveryBusy() {
      this.qrAutoResume?.schedule()
    },
    qrRecoveryError() {
      this.qrAutoResume?.schedule()
    },
    deliveryTrackingScope: {
      sync: true,
      handler() { this.invalidateDeliveryTracking() },
    },
    isValue() {
      this.handleStripeCheckoutChange()
    },
    dataCart: {
      deep: true,
      handler() {
        this.handleStripeCheckoutChange()
      },
    },
    totalCart(value) {
      if (!this.isDelivery) this.total = value
      this.handleStripeCheckoutChange()
    },
    selectedTable() {
      this.handleStripeCheckoutChange()
    },
    dataTables(points) {
      if (!this.selectedTable && Array.isArray(points)) {
        const counter = points.find((point) => point.system_key === 'counter')
        if (counter) this.selectedTable = counter.id
      }
    },
    'formuser.customer'() {
      this.handleStripeCheckoutChange()
    },
    'formuser.phone'() {
      this.handleStripeCheckoutChange()
    },
    'formuser.notes'() {
      this.handleStripeCheckoutChange()
    },
    'formuser.payment'() {
      this.handleStripeCheckoutChange()
    },
    'formuser.isTakeaway'() {
      this.handleStripeCheckoutChange()
    },
    fulfillmentType(value) {
      if (this.restoringCheckoutPayload) return
      this.formuser.isTakeaway = value !== 'dine_in'
      if (this.isSiteCheckout && value !== 'takeaway') this.requestedReadyTime = ''
      this.deliveryConfirmed = false
      if (value !== 'delivery') this.total = this.totalCart
      this.handleStripeCheckoutChange()
    },
    requestedReadyTime() {
      if (!this.restoringCheckoutPayload) this.handleStripeCheckoutChange()
    },
    deliveryPayment() { this.handleStripeCheckoutChange() },
    qrPaymentMode() {
      this.handleStripeCheckoutChange()
    },
    isKitchenClosed() {
      this.handleStripeCheckoutChange()
    },
  },
  async mounted() {
    this.loadPage = true
    if (this.isOrderEditActive) {
      this.total = this.totalCart
      await this.$store.dispatch('shop/getCurrentShopInfo')
      this.loadPage = false
      const payment = this.$store.get('orderEdit/payment')
      if (
        payment &&
        this.orderEditPaymentRefresh === 'succeeded' &&
        !this.orderEditDirty
      ) {
        try {
          await this.mountEditedPayment(payment)
        } catch (error) {
          this.checkoutErrorMessage =
            error?.message || 'Impossible d’initialiser le paiement Stripe.'
        }
      }
      return
    }
    const savedCheckout = this.$store.get('cart/clientOrderPayload')
    const expressIdentity = this.$store.get('authenticated') && expressPrepaymentScope(this.$store.get('users/user'))
    if (expressIdentity && savedCheckout?.expressPrepaymentScope === expressIdentity &&
      isExpressPrepayment(savedCheckout.payment_mode) &&
      ['pending', 'uncertain'].includes(this.$store.get('cart/clientOrderStatus'))) {
      this.allowRouteLeave = true
      await this.$router.replace('/menus')
      return
    }
    if (this.isQrClient) {
      this.formuser.isTakeaway = false
    }
    const restoredCheckout = await this.restoreCheckoutFromStore()
    if (!restoredCheckout && this.$store.state.delivery?.posDraft) {
      const draft = this.$store.state.delivery.posDraft
      Object.assign(this.formuser, { customer: draft.customer, phone: draft.phone, notes: draft.remark, isTakeaway: draft.isTakeaway })
      this.selectedTable = draft.servicePointId
      this.fulfillmentType = draft.isTakeaway ? 'takeaway' : 'dine_in'
      this.$store.commit('delivery/POS_DRAFT', null)
    }
    if (!restoredCheckout) this.total = this.totalCart
    await Promise.all([
      this.$store.dispatch('shop/getCurrentShopInfo'),
      this.$store.dispatch('servicePoints/getAll'),
    ])
    this.loadPage = false
    this.loadSiteCheckoutSession()
    if (this.phoneLookupEnabled && this.$route?.query?.payment_intent) {
      const query = { ...this.$route.query }
      delete query.payment_intent
      delete query.payment_intent_client_secret
      delete query.redirect_status
      await this.$router.replace({ query })
    }
    if (this.phoneLookupEnabled && !this._isDestroyed) this.startQrAutoResume()
    if (this.qrCheckoutAwaitingReceipt) {
      this.qrAutoResume?.schedule({ wake: true })
      return
    }
    if (this.isMollieQr && this.stripeOrderId) {
      await this.refreshMollieCheckout(this.stripeOrderId)
      return
    }
    if (this.phoneLookupEnabled && this.stripeOrderId) {
      await this.refreshStripeQrPayment(true)
      return
    }
    this.scheduleStripeAutoPrepare()
  },
  beforeDestroy() {
    this.stopQrAutoResume()
    this.teardownMollieCheckout()
    clearTimeout(this.stripeQrRefreshTimer)
    this.stopQrPaymentClock()
    this.invalidateDeliveryTracking()
    this.clearStripeAutoPrepareTimeout()
  },
  methods: {
    loadSiteCheckoutSession() {
      const shopId = this.siteCheckoutShopId
      if (!Number.isSafeInteger(shopId) || shopId <= 0 || this.deliveryAttemptLocked) return
      const account = this.$store.state.customer
      if (!account || account.shopId !== shopId) return this.$store.dispatch('customer/loadSession', { shopId })
      if (!account.channelsLoaded && !account.busy) return this.$store.dispatch('customer/loadChannels')
    },
    async readSiteCheckoutProfile(session) {
      this.siteProfile = null
      this.siteProfileLoading = Boolean(session) && !this.deliveryAttemptLocked
      if (!this.siteProfileLoading) return
      try {
        const profile = await this.$store.dispatch('customer/loadProfile')
        if (!this._isDestroyed && this.siteAccountSession === session && profile) this.siteProfile = { session, profile }
      } finally {
        if (!this._isDestroyed && this.siteAccountSession === session) this.siteProfileLoading = false
      }
    },
    async readSiteLoyaltyMember(session) {
      const sequence = ++this.siteLoyaltySequence
      this.siteLoyaltyMember = null
      if (!session) return
      const member = await this.$store.dispatch('loyalty/loadMember')
      if (!this._isDestroyed && sequence === this.siteLoyaltySequence && this.siteCheckoutSession === session) {
        this.siteLoyaltyMember = member?.id ? member : null
      }
    },
    acceptSitePhoneVerification(phone) {
      const session = this.siteAccountSession
      if (session && phone && phone === this.siteCheckoutPhone) this.sitePhoneProof = { session, phone }
    },
    startQrAutoResume() {
      this.qrRecoveryOnline = navigator.onLine !== false
      this.qrAutoResume = createQrAutoResume({
        read: () => {
          const retryable = isQrAutoRetryable(this.qrRecoveryError)
          return {
            token: this.$store.get('cart/clientOrderToken'),
            waiting: this.qrCheckoutAwaitingReceipt,
            busy: this.qrRecoveryBusy,
            online: this.qrRecoveryOnline,
            visible: !document.hidden,
            allowed: !this.qrRecoveryError || retryable,
            retryable: retryable || this.qrStripeResumeRequired,
          }
        },
        retry: async () => {
          try {
            await this.resumeTableCheckout()
          } catch (_) {
            if (!this._isDestroyed) {
              this.handleCheckoutError({ message: 'La vérification est indisponible. Votre panier est conservé.' })
            }
          }
        },
      })
      window.addEventListener('online', this.onQrRecoveryConnection)
      window.addEventListener('offline', this.onQrRecoveryConnection)
      window.addEventListener('pageshow', this.onQrRecoveryConnection)
      document.addEventListener('visibilitychange', this.onQrRecoveryConnection)
    },
    stopQrAutoResume() {
      if (!this.qrAutoResume) return
      this.qrAutoResume.dispose()
      window.removeEventListener('online', this.onQrRecoveryConnection)
      window.removeEventListener('offline', this.onQrRecoveryConnection)
      window.removeEventListener('pageshow', this.onQrRecoveryConnection)
      document.removeEventListener('visibilitychange', this.onQrRecoveryConnection)
    },
    onQrRecoveryConnection(event) {
      this.qrRecoveryOnline = navigator.onLine !== false
      this.qrAutoResume?.schedule({
        wake: this.qrRecoveryOnline && !document.hidden,
        reset: event.type === 'online',
      })
    },
    invalidatePhoneLoyalty() {
      const user = this.$store.state.users && this.$store.state.users.user || {}
      if (!this.phoneLookupEnabled && user.session_subject !== 'service_point') return
      // RESET advances loyalty's epoch, so an old enrollment cannot restore its proof.
      const loyalty = this.$store.state.loyalty
      if (this.restoringCheckoutPayload && matchingFrozenPhoneSession(this.$store.state, {
        phone: this.formuser.phone, shopId: this.checkoutShopId, session: loyalty && loyalty.phoneSession, member: loyalty && loyalty.member,
      })) return
      const program = loyalty && loyalty.program
      const canEnroll = loyalty && loyalty.canEnroll
      this.$store.dispatch('loyalty/reset')
      this.$store.commit('loyalty/MEMBER', { program, canEnroll })
      this.$store.commit('loyalty/PHONE_SHOP_ID', this.checkoutShopId)
      this.loyaltyReward = null
      this.$refs.loyaltyCheckout?.removeReward?.()
    },
    invalidateDeliveryTracking() {
      this.deliveryTrackingRequest++
      this.deliveryTrackingPublication++
      this.deliveryTrackingUrl = null
      this.deliveryTrackingConfirmation = null
      this.deliveryTrackingRecovery = false
      this.deliveryTrackingBusy = false
      this.deliveryTrackingError = ''
    },
    deliveryTrackingCurrent(request, scope, confirmation) {
      return !this._isDestroyed && !this._isBeingDestroyed && request === this.deliveryTrackingRequest &&
        scope.every((value, index) => value === this.deliveryTrackingScope[index]) &&
        confirmation === this.deliveryTrackingConfirmation
    },
    async publishDeliveryTracking(data) {
      const publication = ++this.deliveryTrackingPublication
      const request = this.deliveryTrackingRequest
      const scope = this.deliveryTrackingScope
      const confirmation = this.deliveryTrackingConfirmation
      const context = await this.$store.dispatch('cart/deliveryTrackingContext', data)
      if (!context || !context.isCurrent() || publication !== this.deliveryTrackingPublication || !this.deliveryTrackingCurrent(request, scope, confirmation) ||
        context.shopId !== this.checkoutShopId || context.generation !== scope[1]) return false
      this.deliveryTrackingRequest++
      this.deliveryTrackingConfirmation = context.confirmationId
      this.deliveryTrackingRecovery = Boolean(context.confirmationId)
      this.deliveryTrackingUrl = data && data.tracking_url || null
      this.deliveryTrackingError = ''
      this.deliveryTrackingBusy = false
      return true
    },
    async renewDeliveryTracking() {
      if (this.deliveryTrackingBusy || !this.deliveryTrackingConfirmation || this._isDestroyed || this._isBeingDestroyed) return
      const request = ++this.deliveryTrackingRequest
      const scope = this.deliveryTrackingScope
      const confirmation = this.deliveryTrackingConfirmation
      const current = () => this.deliveryTrackingCurrent(request, scope, confirmation)
      this.deliveryTrackingBusy = true
      try {
        const result = await this.$store.dispatch('cart/rotateDeliveryTracking', confirmation)
        if (!current()) return
        if (result.discarded || !result.isCurrent()) { this.invalidateDeliveryTracking(); return }
        this.deliveryTrackingUrl = result.trackingUrl
        this.deliveryTrackingError = result.trackingUrl ? '' : 'Ce renouvellement a deja ete traite. Demandez un nouveau lien.'
      } catch (error) {
        if (!current()) return
        if (!error.isCurrent || !error.isCurrent()) { this.invalidateDeliveryTracking(); return }
        this.deliveryTrackingError = 'Suivi indisponible. Reprenez le renouvellement pour verifier son resultat.'
      } finally { if (current()) this.deliveryTrackingBusy = false }
    },
    async copyDeliveryTracking() {
      if (!this.deliveryTrackingUrl) return
      const request = this.deliveryTrackingRequest
      const scope = this.deliveryTrackingScope
      const confirmation = this.deliveryTrackingConfirmation
      try { await navigator.clipboard.writeText(new URL(this.deliveryTrackingUrl, window.location.origin).href) }
      catch (_) {
        if (this.deliveryTrackingCurrent(request, scope, confirmation)) this.deliveryTrackingError = 'Le lien ne peut pas etre copie. Ouvrez le suivi pour le partager.'
      }
    },
    selectDeliveryCustomer(profile) {
      if (this.deliveryAttemptLocked || !profile) return
      this.formuser.customer = profile.name
      this.formuser.phone = profile.contactPhone || ''
    },
    selectVerifiedProfile(profile) {
      if (!this.isSiteCheckout || this.deliveryAttemptLocked) return
      for (const [key, value] of Object.entries(this.verifiedProfileFields)) {
        if (this.formuser[key] === value) this.formuser[key] = ''
      }
      this.verifiedProfileFields = {}
      if (!profile || Number(profile.shopId) !== this.checkoutShopId) return
      for (const [key, value] of [['customer', profile.name], ['phone', profile.contactPhone]]) {
        if (value && !String(this.formuser[key] || '').trim()) {
          this.formuser[key] = value
          this.verifiedProfileFields[key] = value
        }
      }
    },
    onClientPhoneResolved(result) {
      if (this.deliveryAttemptLocked || String(this.formuser.customer || '').trim() || result?.status !== 'resolved' || !result.customer?.name) return
      this.formuser.customer = result.customer.name
      this.clientPhoneSuggestedName = { phone: result.phone, name: result.customer.name, scope: this.phoneLookupScope }
    },
    clearClientPhoneName() {
      if (!this.deliveryAttemptLocked) this.formuser.customer = ''
    },
    acceptDeliveryQuote(quote) {
      this.deliveryConfirmed = false
      this.deliveryQuote = quote
      if (quote) this.total = quote.grandTotalCents / 100
    },
    guardDeliveryPayment() {
      if (!this.isDelivery) return true
      if (this.deliveryAttemptLocked) return false
      return this.deliveryCanPay && Boolean(this.$refs.deliveryCheckout && this.$refs.deliveryCheckout.ready)
    },
    async retryDeliveryAttempt() {
      this.loadingBtn = true
      try {
        const payload = this.$store.get('cart/clientOrderPayload')
        const result = await this.$store.dispatch('cart/retryCheckout')
        if (!result.ok) { this.handleCheckoutError(result.error, payload && payload.stripe ? 'stripe' : 'order', payload && payload.payment); return }
        if (payload && payload.stripe && !result.data.checkout_resolved) {
          await this.mountEditedPayment(result.data)
          this.stripeCheckoutSignature = this.$store.get('cart/clientOrderSignature')
        } else this.finishDeliveryCheckout(result.data)
      } finally { this.loadingBtn = false }
    },
    async resumeTableCheckout() {
      if (this.loadingBtn || this.stripePreparing || this.checkoutFinalized || !this.qrRecoveryOnline) return
      const attempt = this.$store.get('cart/clientOrderPayload')
      if (!attempt) return
      this.qrRecoveryError = null
      this.checkoutErrorMessage = ''
      if (attempt.stripe) {
        await this.prepareStripePaymentElement(true, false, true)
        return
      }
      this.loadingBtn = true
      try {
        const result = await this.$store.dispatch('cart/retryCheckout')
        if (result.ok) await this.applyTableCheckoutReceipt(result.data)
        else this.handleCheckoutError(result.error, 'order', attempt.payment)
      } finally {
        this.loadingBtn = false
      }
    },
    async applyTableCheckoutReceipt(data) {
      if (['accepted', 'paid', 'counter'].includes(data?.state)) {
        await this.finishQrCheckout(data.orderId, data.orderNumber)
        return true
      }
      if (data?.state === 'closed') {
        this.resetStripePaymentElement()
        await this.$store.dispatch('cart/completeCheckout')
        this.selectedCheckoutFlow = null
        this.mollieBankMethod = null
        this.checkoutErrorMessage = 'La tentative précédente est terminée. Vous pouvez choisir comment payer.'
        return true
      }
      return false
    },
    async finishDeliveryCheckout(data) {
      this.checkoutFinalized = true
      const currentTracking = await this.publishDeliveryTracking(data)
      this.$store.dispatch('cart/setTotal', 0)
      this.$store.dispatch('cart/setIndex', 0)
      this.$store.dispatch('cart/setTocart', null)
      this.$store.dispatch('delivery/resetForShop', this.checkoutShopId)
      if (currentTracking && !this.deliveryTrackingUrl && !this.deliveryTrackingRecovery) this.$router.push(this.isQrClient ? '/ordersStatuses' : '/caisse/menu')
    },
    customizationGroups(item) {
      const value = item || {}
      return groupCustomizationSelections(
        value.selections || value.customizationList
      )
    },
    productImageSrc(image) {
      const fileName = image || 'default.png'
      return `${this.staticURL}/api/v1/imgproducts/${fileName}`
    },
    syncCartState(cart) {
      const nextCart = Array.isArray(cart) && cart.length > 0 ? cart : null
      const total = this.roundPrice(
        (nextCart || []).reduce(
          (sum, line) => sum + this.parsePrice(line.subtotal),
          0
        )
      )
      const index = (nextCart || []).reduce(
        (sum, line) => sum + Number(line.qty || 0),
        0
      )
      this.total = total
      if (this.isOrderEditActive) {
        return this.$store.dispatch('orderEdit/setDraft', { cart: nextCart || [], total })
      }
      this.$store.dispatch('cart/setTocart', nextCart)
      this.$store.dispatch('cart/setTotal', total)
      this.$store.dispatch('cart/setIndex', index)
    },
    async changeQuantity(lineIndex, delta) {
      if (this.deliveryAttemptLocked || this.orderEditDeliveryLocked) return
      const cart = Array.isArray(this.dataCart) ? this.dataCart : []
      const line = cart[lineIndex]
      if (!line || (line.weight_grams && delta !== -1)) return

      const qty = Number(line.qty || 0) + Number(delta || 0)
      const nextCart = cart
        .filter((_, index) => index !== lineIndex || qty > 0)
        .map((cartLine, index) => {
          if (index !== lineIndex || qty <= 0) return { ...cartLine }
          const price = this.roundPrice(cartLine.price)
          return {
            ...cartLine,
            price,
            qty,
            subtotal: this.roundPrice(price * qty),
          }
        })
      if (!(await this.resetCheckoutAttempt())) return
      this.syncCartState(nextCart)
    },
    editCartLine(lineIndex, productStepId = null, message = '', refreshCatalog = false) {
      if (this.deliveryAttemptLocked || this.orderEditDeliveryLocked) return
      const line = Array.isArray(this.dataCart)
        ? this.dataCart[lineIndex]
        : null
      if (!line) return

      const request = {}
      this.customizationCatalogRequest = request
      const openEditor = () => {
        if (this._isDestroyed || this.customizationCatalogRequest !== request ||
          this.dataCart?.[lineIndex] !== line || this.deliveryAttemptLocked || this.orderEditDeliveryLocked) return
        this.customizationCatalogRequest = null
        const product = buildCartCustomizationProduct(line, this.$store?.get('products/dataProduct'))
        if (!product.customization_steps?.length && !line.customization_steps?.length) return

        this.editingCartIndex = lineIndex
        this.editingProduct = product
        this.editingSelectedChoiceIds = getSelectedChoiceIds(line)
        this.editingLinkedChoiceConfigurations = getLinkedChoiceConfigurations(line)
        this.recoveryStepId = productStepId
        this.customizationRecoveryMessage = message
        this.customizationDialog = true
      }
      if (refreshCatalog && !line.usesOrderCustomizationSteps) {
        return this.$store.dispatch('products/getProducts', { preserveOnError: true }).then(openEditor)
      }
      openEditor()
    },
    closeCartCustomization() {
      this.customizationDialog = false
      this.customizationCatalogRequest = null
      this.editingCartIndex = null
      this.editingProduct = null
      this.editingSelectedChoiceIds = []
      this.editingLinkedChoiceConfigurations = []
      this.recoveryStepId = null
      this.customizationRecoveryMessage = ''
    },
    async confirmCartCustomization(customization) {
      const cart = Array.isArray(this.dataCart) ? this.dataCart : []
      const sourceLine = cart[this.editingCartIndex]
      if (!sourceLine) return

      const price = this.roundPrice(customization.unitPrice)
      const selections = (customization.selections || []).map((selection) => ({
        ...selection,
      }))
      const editedLine = {
        ...sourceLine,
        basePrice: cartLineBasePrice(sourceLine),
        customization_steps: this.editingProduct?.customization_steps || sourceLine.customization_steps,
        selectedChoiceIds: [...(customization.selectedChoiceIds || [])],
        linkedChoiceConfigurations: getLinkedChoiceConfigurations(customization),
        selections,
        customizationList: selections.map((selection) => ({
          ...selection,
          name: selection.choice_name || selection.name,
          price: selection.extra_price,
        })),
        price,
        subtotal: this.roundPrice(price * Number(sourceLine.qty || 0)),
        requiresReconfiguration: false,
      }
      const nextCart = replaceConfiguredCartLine(
        cart,
        this.editingCartIndex,
        editedLine
      )
      if (!(await this.resetCheckoutAttempt())) return
      this.syncCartState(nextCart)
      this.closeCartCustomization()
    },
    restoreCheckoutAttemptPayload(payload) {
      if (!payload || typeof payload !== 'object') return

      this.restoringCheckoutPayload = true
      if (this.isQrClient && payload.fulfillment_type !== 'delivery') {
        this.selectedCheckoutFlow = payload.stripe === true ? 'stripe' : 'order'
        this.mollieBankMethod = payload.mollie_bank_method || null
      }
      if (payload.fulfillment_type === 'delivery') {
        this.$store.dispatch('delivery/setDiscount', { type: payload.discount_type || 'none', value: payload.discount_value || 0 })
        this.fulfillmentType = 'delivery'
        this.deliveryPayment = payload.stripe ? 'online' : 'on_delivery'
        this.deliveryResolution = { addressResolutionToken: payload.address_resolution_token, addressSnapshot: payload.deliveryAddressSnapshot, ...payload.delivery_address_details }
        this.deliveryQuote = { quoteToken: payload.delivery_quote_token, grandTotalCents: Math.round(payload.expected_total * 100) }
      }
      this.formuser.customer = payload.customer || ''
      this.formuser.phone = payload.phone || ''
      this.formuser.payment = payload.payment || this.formuser.payment
      if (payload.fulfillment_type === 'delivery') {
        const counterMethod = getCounterPayBeforeMethod(payload.payment)
        this.deliverySettlement = counterMethod ? 'counter' : 'on_delivery'
        if (counterMethod) this.formuser.payment = counterMethod
      }
      this.formuser.notes = payload.remark || ''
      this.formuser.isTakeaway = [true, 1, '1'].includes(payload.is_takeaway)
      this.requestedReadyTime = payload.requested_ready_time || ''
      if (this.requestedReadyTime && payload.fulfillment_type !== 'delivery') {
        this.fulfillmentType = this.isSiteCheckout || this.formuser.isTakeaway ? 'takeaway' : 'dine_in'
      }
      if (payload.service_point_id != null) {
        this.selectedTable = payload.service_point_id
      } else if (payload.customerID != null) {
        this.selectedTable = payload.customerID
      }

      if (Array.isArray(payload.dataCart)) {
        const restoredCart = JSON.parse(JSON.stringify(payload.dataCart))
        const restoredTotal = this.roundPrice(payload.expected_total)
        const restoredIndex = restoredCart.reduce(
          (sum, line) => sum + Number(line.qty || line.quantity || 0),
          0
        )
        this.total = restoredTotal
        this.$store.dispatch('cart/setTocart', restoredCart)
        this.$store.dispatch('cart/setTotal', payload.fulfillment_type === 'delivery' ? this.roundPrice(restoredCart.reduce((sum, line) => sum + Number(line.subtotal || 0), 0)) : restoredTotal)
        this.$store.dispatch('cart/setIndex', restoredIndex)
      }
      this.loyaltyGiftRewardId = payload.loyalty_gift_reward_id || null

      return this.$nextTick(() => {
        this.restoringCheckoutPayload = false
      })
    },
    async restoreCheckoutFromStore() {
      this.$store.dispatch('cart/markCheckoutAuthRedirect', false)
      const token = this.$store.get('cart/clientOrderToken')
      const payload = this.$store.get('cart/clientOrderPayload')
      if (!token || !payload) return false

      this.stripeOrderId = this.$store.get('cart/clientOrderOrderId') || null
      this.stripeCheckoutSignature =
        this.$store.get('cart/clientOrderSignature') || null
      await this.restoreCheckoutAttemptPayload(payload)
      return true
    },
    async cancelPreparedStripeAttempt(orderId = this.stripeOrderId, onlyUnprocessed = false) {
      if (!orderId) {
        return {
          ok: false,
          data: null,
          error: {
            code: 'STRIPE_ORDER_ID_REQUIRED',
            message: 'La commande Stripe à annuler est introuvable.',
          },
        }
      }

      if (this.stripeCancellationPromise) {
        const activeOrderId = this.stripeCancellationOrderId
        const activeResult = await this.stripeCancellationPromise
        if (!activeResult.ok || Number(activeOrderId) === Number(orderId)) {
          return activeResult
        }
        return this.cancelPreparedStripeAttempt(orderId, onlyUnprocessed)
      }

      this.stripeCancellationOrderId = orderId
      this.stripeCancellationPromise = (async () => {
        const result = await this.$store.dispatch(
          'cart/cancelStripeCheckout',
          onlyUnprocessed ? { orderId, onlyUnprocessed } : orderId
        )
        if (!result || !result.ok) {
          this.checkoutErrorMessage =
            result?.error?.message || 'Impossible d’annuler le paiement en ligne.'
          const boundPayload = this.$store.get('cart/clientOrderPayload')
          if (boundPayload) {
            await this.restoreCheckoutAttemptPayload(boundPayload)
          }
          return result || { ok: false, data: null, error: null }
        }

        const abandoned = await this.$store.dispatch('cart/abandonCheckout', {
          safe: true,
        })
        if (!abandoned || !abandoned.ok) return abandoned

        if (Number(this.stripeOrderId) === Number(orderId)) {
          this.resetStripePaymentElement()
        }
        return result
      })()

      try {
        return await this.stripeCancellationPromise
      } finally {
        this.stripeCancellationPromise = null
        this.stripeCancellationOrderId = null
      }
    },
    async resetCheckoutAttempt() {
      this.clearStripeAutoPrepareTimeout()
      if (this.deliveryAttemptLocked) {
        this.checkoutErrorMessage = 'Resolvez la tentative de livraison avant de modifier la commande.'
        return false
      }

      if (this.isOrderEditActive) {
        this.resetStripePaymentElement()
        return true
      }

      if (this.stripePreparationPromise) {
        this.stripeReplacementPending = true
        await this.stripePreparationPromise
      }

      const persistedOrderId =
        typeof this.$store.get === 'function'
          ? this.$store.get('cart/clientOrderOrderId')
          : null
      const orderId = this.stripeOrderId || persistedOrderId
      if (orderId) {
        const canceled = await this.cancelPreparedStripeAttempt(orderId)
        return Boolean(canceled && canceled.ok)
      }

      const abandoned = await this.$store.dispatch('cart/abandonCheckout')
      if (!abandoned || !abandoned.ok) {
        this.checkoutErrorMessage =
          abandoned?.error?.message ||
          'La tentative de commande précédente doit être résolue.'
        this.restoreCheckoutAttemptPayload(abandoned?.error?.attempt_payload)
        return false
      }
      return true
    },
    restoreBoundCheckoutPayload() {
      const payload = this.$store.get('cart/clientOrderPayload')
      if (!payload) return
      return this.restoreCheckoutAttemptPayload(payload)
    },
    guardCustomerPhone() {
      if (!this.customerPhoneRequired || this.isOrderEditActive) return true
      const result = validateCustomerPhone(this.formuser.phone)
      if (result === true) return true
      this.checkoutErrorMessage = result
      return false
    },
    guardCheckoutConfirmation() {
      if (this.isOrderEditActive) {
        if (this.orderEditDirty) {
          this.checkoutErrorMessage =
            'Enregistrez les modifications avant de confirmer le paiement.'
          return false
        }
        return (
          this.stripePaymentReady &&
          Number(this.stripeOrderId) === Number(this.orderEditId)
        )
      }
      if (this.customerPhoneRequired && !this.guardCustomerPhone()) return false
      if (this.checkoutPayloadMatchesBoundAttempt) return true

      this.checkoutErrorMessage =
        'Les informations affichées ne correspondent plus à la tentative préparée.'
      this.restoreBoundCheckoutPayload()
      return false
    },
    handleCheckoutError(error, flow, paymentMethod) {
      if (!error) return
      if (this.phoneLookupEnabled) this.qrRecoveryError = error
      this.checkoutErrorMessage = error.message || 'Commande impossible.'
      if (error.code === 'PAYMENT_PROVIDER_CHANGED') {
        if (this.phoneLookupEnabled && this.$store.get('cart/clientOrderStatus') !== 'prewrite_rejected') return
        this.resetStripePaymentElement()
        this.$store.dispatch('cart/completeCheckout')
        this.$store.dispatch('shop/getCurrentShopInfo')
        return
      }
      if (error.code === 'LOYALTY_GIFT_UNAVAILABLE') {
        this.loyaltyGiftRewardId = null
        this.checkoutErrorMessage = 'Ce produit offert n’est plus disponible. Vous pouvez choisir une autre offre ou poursuivre la commande.'
        return
      }
      if (this.loyaltyReward && ['LOYALTY_REQUOTE_REQUIRED', 'LOYALTY_REWARD_UNAVAILABLE', 'LOYALTY_INSUFFICIENT_POINTS', 'LOYALTY_REWARD_CONDITIONS', 'LOYALTY_NOT_STACKABLE', 'LOYALTY_DISABLED'].includes(error.code)) {
        this.loyaltyReward = null
        this.$refs.loyaltyCheckout?.removeReward?.()
        if (this.deliverySession?.subject === 'loyalty') this.$store.dispatch('loyalty/loadPhoneMember', { shopId: this.checkoutShopId })
        else if (this.isSiteCheckout) this.readSiteLoyaltyMember(this.siteCheckoutSession)
        else if (this.staffLoyaltyEnabled) this.refreshStaffLoyaltyMember()
        this.checkoutErrorMessage = 'Votre fidélité a changé. Choisissez et confirmez de nouveau votre récompense.'
        return
      }
      if (error.code === 'DELIVERY_QUOTE_CHANGED') {
        this.deliveryConfirmed = false
        this.resetStripePaymentElement()
        if (error.server_quote) this.$refs.deliveryCheckout?.acceptServerQuote(error.server_quote)
        else this.$refs.deliveryCheckout?.refreshQuote()
        return
      }

      if (error.code === 'ORDER_REPRICE_REQUIRED' && error.server_quote) {
        this.pendingRepriceFlow = flow
        this.pendingRepricePaymentMethod = paymentMethod || null
        this.repriceDialog = true
        const repricedCart = applyServerQuoteToCart(
          this.dataCart,
          error.server_quote
        )
        this.syncCartState(repricedCart)
        return
      }

      if (error.code === 'CHECKOUT_ATTEMPT_UNRESOLVED') {
        this.restoreCheckoutAttemptPayload(error.attempt_payload)
        return
      }

      const target = findCartTargetForCheckoutError(this.dataCart, error)
      if (target) {
        return this.editCartLine(
          target.lineIndex,
          target.productStepId,
          this.checkoutErrorMessage,
          Boolean(error.root_product_step_id)
        )
      }
      if (error.root_product_step_id) {
        return this.$store.dispatch('products/getProducts', { preserveOnError: true })
      }
    },
    async confirmReprice() {
      const flow = this.pendingRepriceFlow
      const paymentMethod = this.pendingRepricePaymentMethod
      this.repriceDialog = false
      this.pendingRepriceFlow = null
      this.pendingRepricePaymentMethod = null
      this.checkoutErrorMessage = ''

      if (flow === 'stripe') {
        await this.prepareStripePaymentElement(true, true)
      } else if (flow === 'order') {
        await this.submitOrderWithoutStripe(paymentMethod, true)
      } else if (flow === 'order-edit') {
        await this.saveOrderEdit()
      }
    },
    cancelReprice() {
      this.repriceDialog = false
      this.pendingRepriceFlow = null
      this.pendingRepricePaymentMethod = null
      if (!this.isOrderEditActive) {
        this.$store.dispatch('cart/abandonCheckout')
      }
    },
    clearStripeAutoPrepareTimeout() {
      if (!this.stripeAutoPrepareTimeout) return

      clearTimeout(this.stripeAutoPrepareTimeout)
      this.stripeAutoPrepareTimeout = null
    },
    shouldPrepareStripeCheckout() {
      if (this.isDelivery || this.isMollieBankQr || this.loyaltyCoversTotal || this.loyaltyBelowOnlineMinimum) return false
      if (this.isOrderEditActive) return false
      if (this.repriceDialog || this.customizationDialog) return false
      if (this.isFlexibleQrCheckout && this.selectedCheckoutFlow !== 'stripe') return false
      return shouldAutoPrepareStripeCheckout({
        isQrClient: this.isQrClient,
        isStripeCheckout: this.isStripeCheckout,
        isValue: this.isValue,
        dataCart: this.dataCart,
        isKitchenClosed: this.isKitchenClosed,
        stripePaymentReady: this.stripePaymentReady,
        stripePreparing: this.stripePreparing,
      })
    },
    scheduleStripeAutoPrepare() {
      this.clearStripeAutoPrepareTimeout()

      if (this.phoneLookupEnabled && this.$store.state?.loyalty?.program?.enabled !== false) return
      if (!this.shouldPrepareStripeCheckout()) return

      this.selectedCheckoutFlow = 'stripe'
      this.stripeAutoPrepareTimeout = setTimeout(() => {
        this.prepareStripePaymentElement()
      }, 600)
    },
    resetStripePaymentElement() {
      if (this.mollieRefreshTimer || this.mollieCleanup || this.mollieWaiting || this.mollieBankCheckoutUrl) this.teardownMollieCheckout()
      this.clearStripeAutoPrepareTimeout()
      clearTimeout(this.stripeQrRefreshTimer)
      this.stripeQrRefreshTimer = null
      this.stopQrPaymentClock()
      this.stripeCounterPending = false
      this.stripe = null
      this.stripeElements = null
      this.stripePreparing = false
      this.stripePaymentReady = false
      this.stripePaymentIntentId = null
      this.stripeOrderId = null
      this.stripeCheckoutSignature = null
      this.qrStripeResumeRequired = false
    },
    async handleStripeCheckoutChange() {
      if (this.isOrderEditActive) return
      if (this.isDelivery || this.deliveryAttemptLocked || this.qrOrderFormLocked) {
        this.clearStripeAutoPrepareTimeout()
        return
      }
      if (
        this.restoringCheckoutPayload ||
        this.checkoutFinalized ||
        this.repriceDialog
      ) {
        return
      }

      if (this.stripePreparationPromise || this.stripePreparing) {
        this.stripeReplacementPending = true
        return
      }

      const boundSignature =
        typeof this.$store.get === 'function'
          ? this.$store.get('cart/clientOrderSignature')
          : null
      const preparedPayloadChanged =
        this.stripeCheckoutSignature &&
        this.currentStripeCheckoutSignature !== this.stripeCheckoutSignature
      const boundPayloadChanged =
        boundSignature && this.currentStripeCheckoutSignature !== boundSignature

      if (preparedPayloadChanged || boundPayloadChanged) {
        const safeToReplace = await this.resetCheckoutAttempt()
        if (!safeToReplace) return
      }

      if (this.isQrClient) this.scheduleStripeAutoPrepare()
    },
    async submitPrimaryAction() {
      if (this.isOrderEditActive) {
        await this.saveOrderEdit()
        return
      }
      if (this.loyaltyCoversTotal) {
        await this.submitLoyaltyFreeOrder()
        return
      }
      if (this.phoneLookupEnabled) {
        if (this.isQrStripeAvailable) await this.paymentBtn(true)
        return
      }
      await this.paymentBtn()
    },
    setOrderEditTakeaway(value) {
      this.$store.dispatch('orderEdit/setTakeaway', value === true)
    },
    showOrderEditMenu() {
      if (this.embeddedOrderEdit && this.isOrderEditActive) {
        this.$emit('show-menu')
        return
      }
      this.allowRouteLeave = true
      this.$router.push('/menus')
    },
    finishOrderEdit(orderId) {
      if (this.embeddedOrderEdit) {
        this.$emit('edit-complete', orderId)
        return
      }
      this.$router.push(`/orders/detail/${orderId}`)
    },
    async saveOrderEdit() {
      const orderId = this.orderEditId
      if ((this.orderEditAdditionsOnly || this.orderEditPreparationDiscount) && !this.dataCart?.length) {
        this.checkoutErrorMessage = 'La commande en préparation doit contenir au moins un article.'
        return
      }
      if (this.orderEditDelivery && !this.dataCart?.length) {
        this.checkoutErrorMessage = 'La commande en livraison doit contenir au moins un article.'
        return
      }
      if (
        (!Array.isArray(this.dataCart) || this.dataCart.length === 0) &&
        !window.confirm(
          'Le panier est vide. Enregistrer annulera cette commande. Continuer ?'
        )
      ) {
        return
      }

      this.loadingBtn = true
      this.checkoutErrorMessage = ''
      let result
      try {
        result = await this.$store.dispatch('orderEdit/save')
      } finally {
        this.loadingBtn = false
      }

      if (result?.cancelled) return
      if (!result || !result.ok) {
        const error = result && result.error
        this.checkoutErrorMessage =
          error && error.message
            ? error.message
            : 'Impossible de modifier la commande.'

        if (
          error &&
          error.code === 'ORDER_REPRICE_REQUIRED' &&
          error.server_quote
        ) {
          this.pendingRepriceFlow = 'order-edit'
          this.syncCartState(
            applyServerQuoteToCart(this.dataCart || [], error.server_quote)
          )
          this.repriceDialog = true
          return
        }

        if (
          error &&
          ['ORDER_NOT_EDITABLE', 'ORDER_EDIT_CONFLICT', 'DELIVERY_VERSION_CONFLICT', 'DELIVERY_EDIT_NOT_ALLOWED'].includes(error.code)
        ) {
          this.$store.dispatch(
            'notifications/error',
            this.checkoutErrorMessage
          )
          this.allowRouteLeave = true
          await this.$store.dispatch('orderEdit/cancel')
          this.finishOrderEdit(orderId)
          return
        }

        const target = findCartTargetForCheckoutError(
          this.dataCart || [],
          error
        )
        if (target) {
          this.editCartLine(
            target.lineIndex,
            target.productStepId,
            this.checkoutErrorMessage,
            Boolean(error?.root_product_step_id)
          )
        } else if (error?.root_product_step_id) {
          await this.$store.dispatch('products/getProducts', { preserveOnError: true })
        }
        return
      }

      if (result.data && result.data.payment_refresh === 'succeeded') {
        try {
          await this.mountEditedPayment(result.data.payment)
        } catch (error) {
          this.checkoutErrorMessage =
            error?.message || 'Impossible d’initialiser le paiement Stripe.'
        }
        return
      }

      if (result.data && result.data.payment_refresh === 'required') {
        this.checkoutErrorMessage =
          result.data.payment_refresh_message ||
          'Le paiement Stripe doit être régénéré.'
        return
      }

      this.allowRouteLeave = true
      this.$store.dispatch(
        'notifications/success',
        result.data && result.data.canceled
          ? 'Commande annulée avec succès.'
          : 'Commande modifiée avec succès.'
      )
      this.finishOrderEdit(orderId)
    },
    async retryEditedPayment() {
      if (this.orderEditDirty) {
        this.checkoutErrorMessage =
          'Enregistrez les modifications avant de relancer le paiement.'
        return
      }
      this.loadingBtn = true
      this.checkoutErrorMessage = ''
      let result
      try {
        result = await this.$store.dispatch('orderEdit/retryPayment')
      } finally {
        this.loadingBtn = false
      }

      if (!result || !result.ok) {
        this.checkoutErrorMessage =
          result && result.error
            ? result.error.message
            : 'Impossible de régénérer le paiement.'
        return
      }

      try {
        await this.mountEditedPayment(result.data)
      } catch (error) {
        this.checkoutErrorMessage =
          error?.message || 'Impossible d’initialiser le paiement Stripe.'
      }
    },
    async startMollieBankPayment(method) {
      if (!this.showMollieBankOptions || !this.availableMollieBankOptions.some(option => option.value === method) ||
          this.stripePreparing || this.loadingBtn || !this.isValue || this.hasReconfigurationRequired) return
      if (this.isKitchenClosed) {
        this.kitchenClosedSnackbar = true
        return
      }
      if (!this.guardCustomerPhone()) return
      this.mollieBankMethod = method
      this.selectedCheckoutFlow = 'stripe'
      if (!this.checkoutPayloadCanStart) {
        this.guardCheckoutConfirmation()
        return
      }
      await this.prepareStripePaymentElement(true)
      if (this.mollieBankCheckoutUrl) this.resumeMollieBankPayment()
    },
    resumeMollieBankPayment() {
      if (this.isMollieBankQr && this.mollieBankCheckoutUrl && this.guardCheckoutConfirmation()) {
        window.location.assign(this.mollieBankCheckoutUrl)
      }
    },
    async paymentBtn(onlineOnly = false) {
      if (this.qrCheckoutAwaitingReceipt) return
      if (this.loyaltyCoversTotal) return this.submitLoyaltyFreeOrder()
      if (!this.guardDeliveryPayment()) return
      if (this.isKitchenClosed && !this.isOrderEditActive) {
        this.kitchenClosedSnackbar = true
        return
      }

      if (onlineOnly && !this.isQrStripeAvailable) {
        this.checkoutErrorMessage = 'Le paiement en ligne est indisponible. Actualisez le panier pour réessayer.'
        return
      }
      const flow = onlineOnly || this.isStripeCheckout ? 'stripe' : 'order'
      if (flow === 'stripe' && this.loyaltyOnlinePaymentUnavailable) return

      this.selectedCheckoutFlow = flow

      if (flow === 'stripe') {
        if (this.isMollieBankQr) return
        if (!this.stripePaymentReady) {
          if (!this.checkoutPayloadCanStart) {
            this.guardCheckoutConfirmation()
            return
          }
          await this.prepareStripePaymentElement()
          return
        }

        if (!this.guardCheckoutConfirmation()) return
        await this.confirmStripePayment()
        return
      }

      if (!this.checkoutPayloadCanStart) {
        this.guardCheckoutConfirmation()
        return
      }
      await this.submitOrderWithoutStripe(this.formuser.payment)
    },
    async orderWithoutPayment() {
      if (this.loadingBtn || this.stripePreparing || this.counterPaymentBlocked || this.qrCheckoutAwaitingReceipt) return
      if (this.isDelivery) {
        if (this.guardDeliveryPayment()) await this.submitOrderWithoutStripe('Paiement a la livraison')
        return
      }
      if (!this.stripeOrderId) {
        this.clearStripeAutoPrepareTimeout()
        if (!this.checkoutPayloadCanStart) {
          this.guardCheckoutConfirmation()
          return
        }
        this.selectedCheckoutFlow = 'counter'
        this.formuser.payment = 'Paiement au comptoir'
        await this.submitOrderWithoutStripe('Paiement au comptoir')
        return
      }

      if (!this.guardCheckoutConfirmation()) return
      const orderId = this.stripeOrderId
      this.selectedCheckoutFlow = 'counter'
      this.loadingBtn = true
      const res = await this.$store.dispatch(
        'cart/markStripeOrderPayAtCounter',
        orderId
      )
      this.loadingBtn = false
      if (this._isDestroyed || this.checkoutFinalized || this.stripeOrderId !== orderId) return

      if (this.phoneLookupEnabled && res?.state === 'counter') {
        await this.finishQrCheckout(res.orderId, res.orderNumber)
        return
      }
      if (!res || res.error || res.state) {
        this.selectedCheckoutFlow = 'stripe'
        if (res?.state === 'canceled') {
          if (this.isMollieBankQr) {
            await this.applyMollieCheckout(res)
          } else {
            this.resetStripePaymentElement()
            await this.$store.dispatch('cart/completeCheckout')
          }
          this.checkoutErrorMessage = ''
          this.selectedCheckoutFlow = 'counter'
          this.formuser.payment = 'Paiement au comptoir'
          await this.submitOrderWithoutStripe(this.formuser.payment)
        } else if (res?.state && this.isMollieBankQr) {
          await this.applyMollieCheckout({ ...res, checkoutUrl: res.checkoutUrl || this.mollieBankCheckoutUrl })
        } else if (res?.state === 'paid' && this.phoneLookupEnabled) {
          await this.refreshStripeQrPayment()
        } else if (res?.state === 'paid') {
          await this.finishQrCheckout(res.orderId)
        } else if (res?.state === 'awaiting_payment') {
          this.stripeCounterPending = true
          this.scheduleStripeQrRefresh()
        } else if (res?.error) {
          this.checkoutErrorMessage = res.error
          if (this.phoneLookupEnabled && !this.isMollieQr) this.scheduleStripeQrRefresh(0)
        }
        return
      }

      this.checkoutFinalized = true
      this.$store.set('stateDialog', false)
      this.$store.dispatch('cart/setTotal', 0)
      this.$store.dispatch('cart/setIndex', 0)
      this.$store.dispatch('cart/setTocart', null)
      this.$store.dispatch('cart/completeCheckout')
      this.$router.push('/ordersStatuses')
    },
    async submitLoyaltyFreeOrder() {
      if (!this.loyaltyCoversTotal || this.primaryActionDisabled || this.isKitchenClosed) return
      this.selectedCheckoutFlow = 'order'
      await this.submitOrderWithoutStripe('loyalty_zero_total')
    },
    async submitOrderWithoutStripe(paymentMethod, repriceConfirmation = false) {
      if (this.customerPhoneRequired && !this.guardCustomerPhone()) return
      const terminal = this.isCheckoutTerminalMethod(paymentMethod)
      if (terminal && this.loyaltyBelowOnlineMinimum) {
        this.checkoutErrorMessage = 'Le paiement par carte nécessite un solde d’au moins 0,50 €. Choisissez un autre moyen de paiement.'
        return
      }
      this.loadingBtn = true
      try {
        const payload = this.buildOrderPayload(paymentMethod, false, repriceConfirmation)
        if (terminal) payload.payment = this.isDelivery ? 'Paiement a la livraison' : 'Paiement au comptoir'
        const result = await this.$store.dispatch(
          'cart/checkoutOrder',
          payload
        )
        if (result.ok) {
          if (this.phoneLookupEnabled) {
            await this.applyTableCheckoutReceipt(result.data)
            return
          }
          if (terminal) {
            if (this.isDelivery) await this.publishDeliveryTracking(result.data)
            this.checkoutFinalized = true
            this.$store.set('stateDialog', false)
            this.$store.dispatch('cart/setTotal', 0)
            this.$store.dispatch('cart/setIndex', 0)
            this.$store.dispatch('cart/setTocart', null)
            if (this.isDelivery) this.$store.dispatch('delivery/resetForShop', this.checkoutShopId)
            await this.$router.push(this.terminalCheckoutLocation(result.data.orderId, false))
            return
          }
          if (this.isDelivery) { this.finishDeliveryCheckout(result.data); return }
          this.checkoutFinalized = true
          this.$store.set('stateDialog', false)
          this.$store.dispatch('cart/setTotal', 0)
          this.$store.dispatch('cart/setIndex', 0)
          this.$store.dispatch('cart/setTocart', null)
          this.$router.push(this.isQrClient ? '/ordersStatuses' : '/menus')
        } else {
          this.handleCheckoutError(result.error, 'order', paymentMethod)
        }
      } finally {
        this.loadingBtn = false
      }
    },
    buildOrderPayload(
      paymentMethod = 'Stripe',
      stripe = true,
      repriceConfirmation = false
    ) {
      const reward = this.activeLoyaltyReward
      return {
        ...(this.canRequestLoyaltyGift && this.loyaltyGiftRewardId && { loyaltyGiftRewardId: this.loyaltyGiftRewardId }),
        ...(this.phoneLookupEnabled ? { tableCheckout: true } : {}),
        ...(this.deliveryContext ? { fulfillmentType: this.fulfillmentType } : {}),
        ...(this.canChooseReadyTime && this.requestedReadyTime && { requestedReadyTime: this.requestedReadyTime }),
        ...(this.isSiteCheckout || [2, 3].includes(this.access) ? { customerSession: this.deliverySession } : {}),
        ...(reward ? {
          loyaltyRewardId: reward.rewardId,
          loyaltyConfirmed: true,
          loyaltyExpectedDiscountCents: reward.discountCents,
          loyaltyExpectedPointsCost: reward.pointsCost,
          loyaltyProgramVersion: reward.programVersion,
          ...(this.staffLoyaltyEnabled && this.staffLoyaltyMember ? { loyaltyMemberId: this.staffLoyaltyMember.id } : {}),
        } : {}),
        ...(this.isDelivery ? {
          deliveryQuoteToken: this.deliveryQuote && this.deliveryQuote.quoteToken,
          addressResolutionToken: this.deliveryResolution && this.deliveryResolution.addressResolutionToken,
          deliveryDetails: { complement: this.deliveryResolution && this.deliveryResolution.complement || '', instructions: this.deliveryResolution && this.deliveryResolution.instructions || '' },
          deliveryAddressSnapshot: this.deliveryResolution && this.deliveryResolution.addressSnapshot,
          discountType: this.deliveryDiscount.type,
          discountValue: this.deliveryDiscount.value,
        } : {}),
        customer: this.formuser.customer,
        servicePointId: this.selectedTable,
        total: this.roundPrice(this.total),
        payment: this.isDelivery && !stripe
          ? !this.isSiteCheckout && this.deliverySettlement === 'counter' ? buildCounterPayBeforePayment(paymentMethod) : 'Paiement a la livraison'
          : stripe && this.isMollieQr ? 'Mollie' : reward?.totalCents === 0 && !stripe ? 'loyalty_zero_total' : paymentMethod,
        remark: this.formuser.notes,
        phone: this.formuser.phone,
        isTakeaway: this.isDelivery ? true : this.isOrderEditActive
          ? this.orderEditTakeaway
          : (this.isSiteCheckout && this.canChooseReadyTime && Boolean(this.requestedReadyTime)) || this.formuser.isTakeaway,
        dataCart: this.dataCart,
        stripe,
        ...(stripe && this.isMollieQr ? { qrPaymentProvider: 'mollie' } : {}),
        ...(stripe && this.isMollieBankQr && this.mollieBankMethod ? { mollieBankMethod: this.mollieBankMethod } : {}),
        repriceConfirmation: repriceConfirmation || (this.isDelivery && this.$store.get('cart/clientOrderStatus') === 'reprice_required' && this.deliveryConfirmed),
      }
    },
    async mountEditedPayment(payment) {
      if (!payment || !payment.clientSecret || !payment.publishableKey) {
        throw new Error('Données du nouveau paiement Stripe incomplètes.')
      }
      this.resetStripePaymentElement()
      await this.$nextTick()
      this.stripe = await loadStripe(payment.publishableKey)
      if (!this.stripe) throw new Error('Stripe est indisponible.')
      this.stripeElements = this.stripe.elements({
        clientSecret: payment.clientSecret,
      })
      const paymentElement = this.stripeElements.create('payment')
      paymentElement.mount(this.$refs.stripePaymentElement)
      this.stripePaymentReady = true
      this.stripePaymentIntentId = payment.paymentIntentId
      this.stripeOrderId = payment.orderId || this.orderEditId
    },
    async prepareStripePaymentElement(
      force = false,
      repriceConfirmation = false,
      resume = false
    ) {
      if (this.customerPhoneRequired && !this.guardCustomerPhone()) return
      if (!resume && (this.loyaltyCoversTotal || this.loyaltyOnlinePaymentUnavailable)) return
      if (this.stripePreparationPromise) {
        return this.stripePreparationPromise
      }
      if (this.isDelivery ? !this.guardDeliveryPayment() : !force && !this.shouldPrepareStripeCheckout()) return

      this.clearStripeAutoPrepareTimeout()
      this.stripePreparing = true
      await this.$nextTick()
      const checkoutSignature = resume ? this.$store.get('cart/clientOrderSignature') : this.currentStripeCheckoutSignature
      let canPrepareReplacement = false

      this.stripePreparationPromise = (async () => {
        const checkoutResult = resume
          ? await this.$store.dispatch('cart/retryCheckout')
          : await this.$store.dispatch('cart/checkoutOrder', this.buildOrderPayload('Stripe', true, repriceConfirmation))
        if (!checkoutResult.ok) {
          this.handleCheckoutError(checkoutResult.error, 'stripe', 'Stripe')
          return false
        }
        const payment = checkoutResult.data
        if (this._isDestroyed) return false
        if (this.phoneLookupEnabled && await this.applyTableCheckoutReceipt(payment)) return false
        if (this.isDelivery && payment && payment.checkout_resolved) { this.finishDeliveryCheckout(payment); return false }
        if (this.isDelivery) await this.publishDeliveryTracking(payment)
        const cancelReturnedPayment = async () => {
          const canceled = await this.cancelPreparedStripeAttempt(
            payment.orderId
          )
          if (!canceled || !canceled.ok) {
            this.stripeOrderId = payment.orderId
            this.stripePaymentIntentId = payment.paymentIntentId || null
            this.stripeCheckoutSignature = checkoutSignature
          }
          return Boolean(canceled && canceled.ok)
        }

        if (payment && payment.provider === 'mollie') {
          this.stripeOrderId = payment.orderId
          this.stripeCheckoutSignature = checkoutSignature
          await this.applyMollieCheckout(payment)
          return false
        }

        const qrCheckoutToken = this.phoneLookupEnabled && this.$store.get('cart/clientOrderToken')
        if (qrCheckoutToken && payment?.orderId) {
          this.stripeOrderId = payment.orderId
          this.stripePaymentIntentId = payment.paymentIntentId || null
          this.stripeCheckoutSignature = checkoutSignature
          if (this.currentStripeCheckoutSignature !== checkoutSignature) await this.restoreBoundCheckoutPayload()
        }
        if (!payment || !payment.clientSecret || !payment.publishableKey) {
          if (qrCheckoutToken) {
            this.qrStripeResumeRequired = true
            return false
          }
          if (payment && payment.orderId) {
            return cancelReturnedPayment()
          }
          return false
        }

        if (!qrCheckoutToken && this.currentStripeCheckoutSignature !== checkoutSignature) {
          this.stripeReplacementPending = true
          return cancelReturnedPayment()
        }

        try {
          const stripe = await loadStripe(payment.publishableKey)
          if (this._isDestroyed || (qrCheckoutToken && qrCheckoutToken !== this.$store.get('cart/clientOrderToken'))) return false
          if (!stripe) throw new Error('Stripe est indisponible.')

          if (!qrCheckoutToken && this.currentStripeCheckoutSignature !== checkoutSignature) {
            this.stripeReplacementPending = true
            return cancelReturnedPayment()
          }

          this.stripe = stripe
          this.stripeElements = this.stripe.elements({
            clientSecret: payment.clientSecret,
          })
          const paymentElement = this.stripeElements.create('payment')
          paymentElement.mount(this.$refs.stripePaymentElement)
          this.stripePaymentReady = true
          this.stripePaymentIntentId = payment.paymentIntentId
          this.stripeOrderId = payment.orderId
          this.stripeCheckoutSignature = checkoutSignature
          this.qrStripeResumeRequired = false
          if (this.phoneLookupEnabled) this.scheduleStripeQrRefresh(0)
          return false
        } catch (error) {
          this.checkoutErrorMessage =
            error?.message || 'Impossible d’initialiser le paiement Stripe.'
          if (qrCheckoutToken) {
            this.stripe = null
            this.stripeElements = null
            this.stripePaymentReady = false
            this.qrStripeResumeRequired = true
            this.scheduleStripeQrRefresh(0)
            return false
          }
          return cancelReturnedPayment()
        }
      })()

      try {
        canPrepareReplacement = await this.stripePreparationPromise
        return canPrepareReplacement
      } finally {
        this.stripePreparing = false
        this.stripePreparationPromise = null
        const shouldReplace = this.stripeReplacementPending
        this.stripeReplacementPending = false
        if (shouldReplace && canPrepareReplacement) {
          this.scheduleStripeAutoPrepare()
        }
      }
    },
    teardownMollieCheckout() {
      clearTimeout(this.mollieRefreshTimer)
      this.mollieRefreshTimer = null
      if (this.mollieCleanup) this.mollieCleanup()
      this.mollieCleanup = null
      this.mollieWaiting = false
      this.mollieCanPayAtCounter = false
      this.mollieBankCheckoutUrl = ''
    },
    updateQrPaymentClock(deadline) {
      this.qrPaymentDeadline = Number.isFinite(deadline) ? deadline : null
      this.qrPaymentClockNow = Date.now()
      if (this.qrPaymentDeadline !== null && !this.qrPaymentClock && this.qrPaymentDeadline > this.qrPaymentClockNow) {
        this.qrPaymentClock = setInterval(() => {
          this.qrPaymentClockNow = Date.now()
          if (this.qrPaymentClockNow >= this.qrPaymentDeadline) {
            clearInterval(this.qrPaymentClock)
            this.qrPaymentClock = null
          }
        }, 1000)
      }
    },
    stopQrPaymentClock() {
      clearInterval(this.qrPaymentClock)
      this.qrPaymentClock = null
      this.qrPaymentDeadline = null
    },
    scheduleMollieRefresh(orderId) {
      clearTimeout(this.mollieRefreshTimer)
      if (this._isDestroyed || !orderId || this.checkoutFinalized) return
      this.mollieRefreshTimer = setTimeout(() => this.refreshMollieCheckout(orderId), 5000)
    },
    async refreshMollieCheckout(orderId) {
      const token = this.$store.get('cart/clientOrderToken')
      if (!token || !orderId || !this.isMollieQr) return
      if (this.loadingBtn && this.selectedCheckoutFlow === 'counter') {
        this.scheduleMollieRefresh(orderId)
        return
      }
      try {
        const result = await this.$store.dispatch('cart/qrPaymentRequest', { path: `${qrPaymentEndpoint('mollie')}/${orderId}` })
        if (this._isDestroyed || token !== this.$store.get('cart/clientOrderToken') || this.checkoutFinalized) return
        if (this.loadingBtn && this.selectedCheckoutFlow === 'counter') {
          this.scheduleMollieRefresh(orderId)
          return
        }
        await this.applyMollieCheckout(qrPaymentResponse(result, orderId,
          ['open', 'creating', 'awaiting_payment', 'paid', 'counter', 'canceled'], 'mollie'))
      } catch (error) {
        if (this._isDestroyed || token !== this.$store.get('cart/clientOrderToken')) return
        this.checkoutErrorMessage = error.response?.data?.message || error.message || 'Impossible de vérifier le paiement Mollie.'
        this.scheduleMollieRefresh(orderId)
      }
    },
    async applyMollieCheckout(payment) {
      if (this._isDestroyed || this.checkoutFinalized) return
      const { orderId, state } = payment
      if (this.stripeOrderId && Number(orderId) !== Number(this.stripeOrderId)) return
      if (state === 'paid' || state === 'counter') {
        await this.finishQrCheckout(orderId, payment.orderNumber)
        return
      }
      if (state === 'canceled') {
        const wasBankPayment = this.isMollieBankQr
        this.resetStripePaymentElement()
        await this.$store.dispatch('cart/completeCheckout')
        this.selectedCheckoutFlow = null
        this.mollieBankMethod = null
        this.checkoutErrorMessage = wasBankPayment
          ? 'Le paiement Mollie n’a pas abouti. Vous pouvez réessayer.'
          : 'La tentative de paiement a expiré. Vous pouvez réessayer.'
        return
      }
      this.mollieWaiting = state !== 'open'
      this.updateQrPaymentClock(payment.deadline)
      this.mollieCanPayAtCounter = payment.canPayAtCounter === true
      this.mollieBankCheckoutUrl = this.isMollieBankQr && state === 'open' ? payment.checkoutUrl || '' : ''
      this.stripePaymentReady = true
      if (state === 'open' && payment.clientAccessToken && !this.mollieCleanup) {
        try {
          await this.$nextTick()
          const sdk = await loadMollie()
          if (this._isDestroyed || this.stripeOrderId !== orderId) return
          const cleanup = await mountMollieCheckout(sdk, payment.clientAccessToken, this.$refs.mollieWallets, this.$refs.mollieCard,
            () => !this.stripeConfirmationDisabled && this.currentStripeCheckoutSignature === this.stripeCheckoutSignature)
          if (this._isDestroyed || this.stripeOrderId !== orderId) { cleanup(); return }
          this.mollieCleanup = cleanup
        } catch (error) {
          this.checkoutErrorMessage = error.message || 'Impossible de charger le formulaire Mollie.'
        }
      }
      this.scheduleMollieRefresh(orderId)
    },
    async finishQrCheckout(orderId, orderNumber) {
      if (this._isDestroyed || this.checkoutFinalized) return
      const token = this.$store.get('cart/clientOrderToken')
      this.checkoutFinalized = true
      const finalized = await this.$store.dispatch('cart/finalizeTableCheckout', { orderId, orderNumber, token })
      if (!finalized) {
        this.checkoutFinalized = false
        return
      }
      if (this._isDestroyed) return
      this.teardownMollieCheckout()
      clearTimeout(this.stripeQrRefreshTimer)
      this.stopQrPaymentClock()
      this.$store.set('stateDialog', false)
      this.$router.push('/ordersStatuses')
    },
    scheduleStripeQrRefresh(delay = 5000) {
      clearTimeout(this.stripeQrRefreshTimer)
      if (this._isDestroyed || this.checkoutFinalized || !this.phoneLookupEnabled || !this.stripeOrderId) return
      this.stripeQrRefreshTimer = setTimeout(() => this.refreshStripeQrPayment(), delay)
    },
    async refreshStripeQrPayment(restore = false) {
      const orderId = this.stripeOrderId
      const token = this.$store.get('cart/clientOrderToken')
      if (!token || !orderId || this.checkoutFinalized) return
      if (this.loadingBtn || this.stripeCancellationPromise) {
        this.scheduleStripeQrRefresh()
        return
      }
      try {
        const result = await this.$store.dispatch('cart/qrPaymentRequest', { path: `${qrPaymentEndpoint('stripe')}/${orderId}` })
        if (this._isDestroyed || this.checkoutFinalized || orderId !== this.stripeOrderId ||
            token !== this.$store.get('cart/clientOrderToken')) return
        if (this.loadingBtn || this.stripeCancellationPromise) {
          this.scheduleStripeQrRefresh()
          return
        }
        const payment = qrPaymentResponse(result, orderId, ['paid', 'counter', 'open', 'awaiting_payment', 'canceled'])
        if (payment.state === 'paid' || payment.state === 'counter') {
          await this.finishQrCheckout(orderId, payment.orderNumber)
          return
        }
        this.updateQrPaymentClock(payment.deadline)
        if (payment.canRestart) {
          const canceled = await this.cancelPreparedStripeAttempt(orderId, true)
          if (this._isDestroyed || this.checkoutFinalized) return
          if (canceled?.ok) {
            this.selectedCheckoutFlow = null
            this.checkoutErrorMessage = 'Le paiement en ligne n’a pas abouti. Choisissez comment payer.'
            return
          }
          if (canceled?.error?.code === 'STRIPE_PAYMENT_ALREADY_SUCCEEDED') {
            this.scheduleStripeQrRefresh(0)
            return
          }
        }
        this.stripeCounterPending = payment.state === 'awaiting_payment' || payment.canRestart === true
        if (this.stripeCounterPending) this.stripePaymentReady = true
        if (restore && !this.stripeCounterPending && !this.stripe) {
          await this.prepareStripePaymentElement(true, false, true)
        }
      } catch (error) {
        if (orderId === this.stripeOrderId && !this.checkoutFinalized) {
          if (error.response?.status === 404) {
            try {
              const result = await this.$store.dispatch('cart/qrPaymentRequest', { path: '/baseurl/api/v1/orders/checkout/qr-table' })
              if (token !== this.$store.get('cart/clientOrderToken') || this._isDestroyed) return
              const receipt = qrPaymentResponse(result, orderId, ['accepted', 'closed', 'payment_pending'])
              if (await this.applyTableCheckoutReceipt(receipt)) return
              if (restore && receipt.state === 'payment_pending') {
                await this.prepareStripePaymentElement(true, false, true)
                return
              }
            } catch (_) {
              // The saved attempt is still authoritative while its status is unavailable.
            }
          }
          this.stripeCounterPending = true
          this.stripePaymentReady = true
        }
      }
      this.scheduleStripeQrRefresh()
    },
    async confirmStripePayment() {
      if (!this.guardCheckoutConfirmation()) return

      this.loadingBtn = true

      let result
      try {
        result = await this.stripe.confirmPayment({
          elements: this.stripeElements,
          redirect: 'if_required',
          confirmParams: {
            return_url: this.isOrderEditActive
              ? `${window.location.origin}/orders/detail/${this.orderEditId}`
              : `${window.location.origin}${this.phoneLookupEnabled ? '/cart/' : '/ordersStatuses'}`,
          },
        })
      } catch (_) {
        if (this.phoneLookupEnabled) {
          this.stripeCounterPending = true
          this.scheduleStripeQrRefresh(0)
          return
        }
        this.$store.dispatch('notifications/error', 'Impossible de vérifier le paiement. Réessayez.')
        return
      } finally {
        this.loadingBtn = false
      }

      if (result.error) {
        if (this.phoneLookupEnabled && result.error.type !== 'validation_error') {
          await this.refreshStripeQrPayment()
          return
        }
        this.$store.dispatch(
          'notifications/error',
          result.error.message || 'Le paiement a échoué.'
        )
        return
      }

      if (this.phoneLookupEnabled) {
        this.stripeCounterPending = true
        this.scheduleStripeQrRefresh(0)
        return
      }

      this.$store.dispatch(
        'notifications/success',
        'Paiement envoyé. La commande sera confirmée par Stripe.'
      )
      if (this.isOrderEditActive) {
        const orderId = this.orderEditId
        this.checkoutFinalized = true
        this.allowRouteLeave = true
        await this.$store.dispatch('orderEdit/complete')
        this.finishOrderEdit(orderId)
        return
      }
      this.checkoutFinalized = true
      this.$store.set('stateDialog', false)
      this.$store.dispatch('cart/setTotal', 0)
      this.$store.dispatch('cart/setIndex', 0)
      this.$store.dispatch('cart/setTocart', null)
      this.$store.dispatch('cart/completeCheckout')
      if (this.isDelivery && this.deliveryTrackingUrl) return
      this.$router.push('/ordersStatuses')
    },
    cancelCart() {
      if (this.isOrderEditActive) {
        if (this.embeddedOrderEdit) {
          this.$emit('request-close')
          return
        }
      }
      this.cancelDialog = true
    },
    async confirmCancelCart() {
      this.cancelLoading = true
      if (this.isOrderEditActive) {
        const orderId = this.orderEditId
        this.allowRouteLeave = true
        this.resetStripePaymentElement()
        await this.$store.dispatch('orderEdit/cancel')
        this.cancelLoading = false
        this.cancelDialog = false
        this.finishOrderEdit(orderId)
        return
      }
      if (!(await this.resetCheckoutAttempt())) {
        this.cancelLoading = false
        return
      }

      this.allowRouteLeave = true
      this.$store.set('stateDialog', false)
      this.$store.dispatch('cart/setTotal', 0)
      this.$store.dispatch('cart/setIndex', 0)
      this.$store.dispatch('cart/setTocart', null)
      this.cancelLoading = false
      this.cancelDialog = false
      this.$router.push('/menus')
    },
  },
}
</script>
<style scoped>
.cart-item-image ::v-deep .v-image__image {
  background-position: center;
  background-size: cover;
}

.cart-summary-row {
  min-width: 0;
}

.cart-summary-main,
.cart-summary-text {
  min-width: 0;
}

.cart-summary-avatar,
.cart-summary-qty-col {
  flex: 0 0 auto;
}

.cart-summary-text {
  flex: 1 1 auto;
}

.cart-summary-name {
  max-width: 100%;
}

.cart-summary-customizations {
  display: flex;
  flex-wrap: wrap;
  min-width: 0;
}

.cart-checkout-actions {
  display: flex;
  gap: 8px;
  padding-left: 8px;
  padding-right: 8px;
}

.cart-checkout-btn {
  min-width: 0 !important;
}

.cart-checkout-btn--submit {
  flex: 1.35 1 0;
}

.cart-checkout-btn--cancel {
  flex: 1 1 0;
}

.cart-checkout-actions--single .cart-checkout-btn--cancel {
  flex: 1 1 100%;
}

.cart-checkout-actions--embedded {
  display: grid;
  gap: 12px;
  grid-template-areas: 'save save' 'menu cancel';
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
}

.cart-checkout-actions--embedded .cart-checkout-btn {
  margin: 0 !important;
  max-width: none;
  width: 100%;
}

.cart-checkout-actions--embedded .cart-checkout-btn--menu {
  grid-area: menu;
}

.cart-checkout-actions--embedded .cart-checkout-btn--submit {
  grid-area: save;
}

.cart-checkout-actions--embedded .cart-checkout-btn--cancel {
  grid-area: cancel;
}

.cart-checkout-btn ::v-deep .v-btn__content {
  min-width: 0;
  white-space: nowrap;
}

.cart-checkout-actions--qr {
  flex-direction: column;
  align-items: stretch;
}

.cart-checkout-actions--qr .cart-checkout-btn {
  flex: 0 0 auto;
  height: auto;
  min-height: 44px;
  margin: 0 !important;
}

.cart-checkout-actions--qr .cart-checkout-btn ::v-deep .v-btn__content {
  white-space: normal;
}

.stripe-checkout-panel {
  padding: 12px;
  border: 1px solid #e0e0e0;
  border-radius: 8px;
  background: #fff;
}

.cart-payment-separator {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 10px 0 2px;
  color: #777;
  font-size: 0.78rem;
  font-weight: 700;
}

.cart-payment-separator span {
  flex: 1 1 0;
  border-top: 1px solid #dedede;
}

@media (min-width: 601px) and (max-width: 1263px) {
  .cart-checkout-actions {
    padding-left: 4px;
    padding-right: 4px;
  }

  .cart-checkout-actions .cart-checkout-btn {
    font-size: 0.78rem !important;
    padding-left: 8px !important;
    padding-right: 8px !important;
  }
}

@media (max-width: 600px) {
  .cart-checkout-actions {
    flex-direction: column;
    align-items: stretch;
  }

  .cart-checkout-btn.v-btn {
    min-height: 44px;
    width: 100%;
    font-size: 1rem;
  }

  .cart-checkout-actions .cart-checkout-btn {
    flex: 0 0 auto;
    margin: 0 !important;
  }

  .cart-checkout-actions--embedded {
    grid-template-areas: 'save' 'menu' 'cancel';
    grid-template-columns: 1fr;
  }
}

@media (max-width: 420px) {
  .cart-summary-row {
    margin-left: 4px !important;
    margin-right: 4px !important;
  }

  .cart-summary-avatar {
    height: 60px !important;
    min-width: 60px !important;
    width: 60px !important;
  }

  .cart-summary-name {
    font-size: 0.95rem !important;
  }

  .cart-summary-qty {
    height: 34px !important;
    min-width: 34px !important;
    width: 34px !important;
  }

}
</style>
